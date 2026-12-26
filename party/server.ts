/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers'
import {
  Server,
  routePartykitRequest,
  type Connection,
  type WSMessage,
} from 'partyserver'
import { generateValidBoard, type DealtBoard } from '../src/shared/board'
import { appendChat, chatMessage, cleanChatText } from '../src/shared/chat'
import { shouldCloseIdleLobby } from '../src/shared/idleLobby'
import {
  pruneLobbies,
  removeLobby,
  upsertLobby,
  type LobbyInfo,
} from '../src/shared/lobbyDirectory'
import {
  averageScore,
  betterThanPercent,
  bucketsFromCounts,
  highScoreOf,
  meanPositive,
  medianScore,
  dailyDateKey,
  dailyStatsStorageKey,
  rankForScore,
  scoreBucketMin,
  topLeaderboardEntries,
} from '../src/shared/dailyChallenge'
import { MatchEngine } from '../src/shared/matchEngine'
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../src/shared/roomCode'
import { getDictionaryTrie } from '../src/shared/trie'
import {
  COUNTDOWN_MS,
  LOBBY_IDLE_MS,
  WAVE_DURATION_MS,
  type ChatMessage,
  type ClientMessage,
  type RoomState,
  type ServerMessage,
  type TileCoord,
} from '../src/shared/types'

export type Env = {
  Main: DurableObjectNamespace<WordHuntRoom>
  LobbyDirectory: DurableObjectNamespace<LobbyDirectory>
  DailyChallenge: DurableObjectNamespace<DailyChallenge>
}

const CORS_HEADERS: HeadersInit = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

const DAILY_HEADERS: HeadersInit = {
  ...CORS_HEADERS,
  // Frequency chart must never serve a cached previous day / stale totals
  'Cache-Control': 'no-store',
}
const PHASES: unknown[] = ['lobby', 'countdown', 'playing', 'finished']

const KICK_BAN_MS = 60_000
const KICKED_REASON = 'You were removed from the lobby by the host'
const NO_ROOM_REASON =
  'No lobby found with that code. Check the code or create a new lobby.'

function json(
  body: unknown,
  status = 200,
  headers: HeadersInit = CORS_HEADERS,
): Response {
  return Response.json(body, { status, headers })
}

function dailyJson(body: unknown, status = 200): Response {
  return json(body, status, DAILY_HEADERS)
}

/** The one directory instance that every room reports to. */
function lobbyDirectory(env: Env) {
  return env.LobbyDirectory.get(env.LobbyDirectory.idFromName('global'))
}

/** One global daily-challenge stats store. */
function dailyChallenge(env: Env) {
  return env.DailyChallenge.get(env.DailyChallenge.idFromName('global'))
}

interface DayStatsRecord {
  counts: Record<string, number>
  total: number
  /** clientId → score already recorded for this day */
  submissions: Record<string, number>
  /** clientId → display name for Hall of Fame */
  names?: Record<string, string>
  /** clientId → player's average word length (> 0) for this day */
  avgWordLengths?: Record<string, number>
  /** clientId → player's total words found (>= 0) for this day */
  wordCounts?: Record<string, number>
}

/** For sockets that may already be gone: a failed send or close is not an error. */
function quietly(action: () => void) {
  try {
    action()
  } catch {
    /* socket already gone */
  }
}

/** A fresh board that differs from the one just played. */
function dealBoardUnlike(previous: string[][] | null): DealtBoard {
  let dealt = generateValidBoard()
  for (let i = 0; i < 8 && String(dealt.board) === String(previous); i++) {
    dealt = generateValidBoard()
  }
  return dealt
}

/** Global registry of the rooms that have players in them. */
export class LobbyDirectory extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    switch (request.method) {
      case 'OPTIONS':
        return new Response(null, { status: 204, headers: CORS_HEADERS })
      case 'GET': {
        const lobbies = await this.lobbies()
        await this.save(lobbies)
        return json({ lobbies })
      }
      case 'POST':
        return this.update(request)
      default:
        return new Response('Method not allowed', {
          status: 405,
          headers: CORS_HEADERS,
        })
    }
  }

  /** The stored list, minus rooms that stopped reporting. */
  private async lobbies(): Promise<LobbyInfo[]> {
    return pruneLobbies(
      (await this.ctx.storage.get<LobbyInfo[]>('lobbies')) ?? [],
    )
  }

  private async save(lobbies: LobbyInfo[]) {
    await this.ctx.storage.put('lobbies', lobbies)
  }

  /** A room reports its current listing, or asks to be taken off the list. */
  private async update(request: Request): Promise<Response> {
    let report: Partial<LobbyInfo> & { action?: string }
    try {
      report = (await request.json()) as typeof report
    } catch {
      return json({ error: 'Invalid JSON' }, 400)
    }
    const code = normalizeRoomCode(String(report.code ?? ''))
    if (code.length !== ROOM_CODE_LENGTH) return json({ error: 'Bad code' }, 400)

    const lobbies = await this.lobbies()
    await this.save(
      report.action === 'remove'
        ? removeLobby(lobbies, code)
        : upsertLobby(lobbies, {
            code,
            hostName: String(report.hostName ?? 'Host').slice(0, 16),
            playerCount: Math.max(0, Math.floor(Number(report.playerCount) || 0)),
            updatedAt: Date.now(),
            ...(PHASES.includes(report.phase) ? { phase: report.phase } : {}),
          }),
    )
    return json({ ok: true })
  }
}

/** Aggregates daily-challenge scores for the frequency chart. */
export class DailyChallenge extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    switch (request.method) {
      case 'OPTIONS':
        return new Response(null, { status: 204, headers: CORS_HEADERS })
      case 'GET':
        return this.stats(request)
      case 'POST':
        return this.submit(request)
      default:
        return new Response('Method not allowed', {
          status: 405,
          headers: CORS_HEADERS,
        })
    }
  }

  private async record(date: string): Promise<DayStatsRecord> {
    const key = dailyStatsStorageKey(date)
    return (
      (await this.ctx.storage.get<DayStatsRecord>(key)) ?? {
        counts: {},
        total: 0,
        submissions: {},
      }
    )
  }

  private async saveRecord(date: string, record: DayStatsRecord) {
    await this.ctx.storage.put(dailyStatsStorageKey(date), record)
  }

  private payload(
    date: string,
    record: DayStatsRecord,
    score?: number,
    clientId?: string,
    playerName?: string,
    playerAvgWordLength?: number,
    playerWordCount?: number,
  ) {
    const submissions = { ...record.submissions }
    const names = { ...(record.names ?? {}) }
    const avgWordLengths = { ...(record.avgWordLengths ?? {}) }
    const wordCounts = { ...(record.wordCounts ?? {}) }
    const counts = { ...record.counts }
    let total = record.total
    let viewerId = clientId

    // If this client finished but isn't in storage yet (race / failed POST),
    // fold their score into the response so rank + frequency chart match.
    if (
      score != null &&
      clientId &&
      submissions[clientId] == null
    ) {
      submissions[clientId] = score
      if (playerName) names[clientId] = playerName
      if (playerAvgWordLength != null) {
        avgWordLengths[clientId] = playerAvgWordLength
      }
      if (playerWordCount != null) {
        wordCounts[clientId] = playerWordCount
      }
      const bucket = String(scoreBucketMin(score))
      counts[bucket] = (counts[bucket] ?? 0) + 1
      total += 1
    } else if (score != null) {
      if (clientId && playerName && !names[clientId]) {
        names[clientId] = playerName
      }
      if (clientId && playerAvgWordLength != null && avgWordLengths[clientId] == null) {
        avgWordLengths[clientId] = playerAvgWordLength
      }
      if (clientId && playerWordCount != null && wordCounts[clientId] == null) {
        wordCounts[clientId] = playerWordCount
      }
      const scores = Object.values(submissions)
      if (scores.length === 0 || rankForScore(scores, score) > total) {
        const bucket = String(scoreBucketMin(score))
        counts[bucket] = (counts[bucket] ?? 0) + 1
        total += 1
        const pendingId = `__pending:${score}`
        submissions[pendingId] = score
        if (playerName) names[pendingId] = playerName
        if (playerAvgWordLength != null) {
          avgWordLengths[pendingId] = playerAvgWordLength
        }
        if (playerWordCount != null) {
          wordCounts[pendingId] = playerWordCount
        }
        viewerId = pendingId
      }
    }

    const scores = Object.values(submissions)
    const leaderboardEntries = Object.entries(submissions).map(([id, s]) => ({
      id,
      name: names[id] ?? 'Anonymous',
      score: s,
    }))
    const validWordLengths = Object.values(avgWordLengths).filter(
      (n) => Number.isFinite(n) && n > 0,
    )
    const validWordCounts = Object.values(wordCounts).filter(
      (n) => Number.isFinite(n) && n >= 0,
    )
    return {
      date,
      total,
      counts,
      buckets: bucketsFromCounts(counts),
      rank: score == null || total === 0 ? null : rankForScore(scores, score),
      average: averageScore(scores),
      median: medianScore(scores),
      highScore: highScoreOf(scores),
      betterThanPercent:
        score == null || total === 0 ? null : betterThanPercent(scores, score),
      leaderboard: topLeaderboardEntries(leaderboardEntries, viewerId, 5),
      averageWordLength: meanPositive(validWordLengths),
      wordLengthPlayerCount: validWordLengths.length,
      averageWordCount: averageScore(validWordCounts),
      wordCountPlayerCount: validWordCounts.length,
    }
  }

  private async stats(request: Request): Promise<Response> {
    const url = new URL(request.url)
    const date = normalizeDailyDate(url.searchParams.get('date'))
    const scoreParam = url.searchParams.get('score')
    const score =
      scoreParam == null || scoreParam === ''
        ? undefined
        : Math.max(0, Math.floor(Number(scoreParam) || 0))
    const clientId = String(url.searchParams.get('clientId') ?? '').slice(0, 80)
    const name = String(url.searchParams.get('name') ?? '').trim().slice(0, 24)
    const avgWordLength = normalizeAvgWordLength(
      url.searchParams.get('avgWordLength'),
    )
    const wordCount = normalizeWordCount(url.searchParams.get('wordCount'))
    const record = await this.record(date)
    // Backfill word stats for a player who already submitted today before these fields existed
    let dirty = false
    if (
      clientId &&
      avgWordLength != null &&
      record.submissions[clientId] != null &&
      record.avgWordLengths?.[clientId] == null
    ) {
      record.avgWordLengths = record.avgWordLengths ?? {}
      record.avgWordLengths[clientId] = avgWordLength
      dirty = true
    }
    if (
      clientId &&
      wordCount != null &&
      record.submissions[clientId] != null &&
      record.wordCounts?.[clientId] == null
    ) {
      record.wordCounts = record.wordCounts ?? {}
      record.wordCounts[clientId] = wordCount
      dirty = true
    }
    if (dirty) {
      await this.saveRecord(date, record)
    }
    return dailyJson(
      this.payload(
        date,
        record,
        score,
        clientId || undefined,
        name || undefined,
        avgWordLength,
        wordCount,
      ),
    )
  }

  private async submit(request: Request): Promise<Response> {
    let body: {
      date?: string
      score?: number
      clientId?: string
      name?: string
      avgWordLength?: number
      wordCount?: number
    }
    try {
      body = (await request.json()) as typeof body
    } catch {
      return dailyJson({ error: 'Invalid JSON' }, 400)
    }

    const date = normalizeDailyDate(body.date)
    const score = Math.max(0, Math.floor(Number(body.score) || 0))
    const clientId = String(body.clientId ?? '').slice(0, 80)
    const name = String(body.name ?? '').trim().slice(0, 24)
    const avgWordLength = normalizeAvgWordLength(body.avgWordLength)
    const wordCount = normalizeWordCount(body.wordCount)
    if (!clientId) return dailyJson({ error: 'clientId required' }, 400)

    const record = await this.record(date)
    let dirty = false
    if (record.submissions[clientId] == null) {
      const bucket = String(scoreBucketMin(score))
      record.counts[bucket] = (record.counts[bucket] ?? 0) + 1
      record.total += 1
      record.submissions[clientId] = score
      dirty = true
    }
    if (name) {
      record.names = record.names ?? {}
      if (record.names[clientId] !== name) {
        record.names[clientId] = name
        dirty = true
      }
    }
    if (avgWordLength != null) {
      record.avgWordLengths = record.avgWordLengths ?? {}
      if (record.avgWordLengths[clientId] == null) {
        record.avgWordLengths[clientId] = avgWordLength
        dirty = true
      }
    }
    if (wordCount != null) {
      record.wordCounts = record.wordCounts ?? {}
      if (record.wordCounts[clientId] == null) {
        record.wordCounts[clientId] = wordCount
        dirty = true
      }
    }
    if (dirty) {
      await this.saveRecord(date, record)
    }
    return dailyJson(
      this.payload(
        date,
        record,
        score,
        clientId,
        name || undefined,
        avgWordLength,
        wordCount,
      ),
    )
  }
}

function normalizeAvgWordLength(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0 || n > 30) return undefined
  return Math.round(n * 1000) / 1000
}

function normalizeWordCount(raw: unknown): number | undefined {
  if (raw == null || raw === '') return undefined
  const n = Number(raw)
  if (!Number.isFinite(n) || n < 0 || n > 500) return undefined
  return Math.floor(n)
}

function normalizeDailyDate(raw: string | null | undefined): string {
  const value = String(raw ?? '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : dailyDateKey()
}

/**
 * One game room. The rules live in MatchEngine; this class connects it to the
 * players' sockets, runs the countdown and wave clock, and handles chat, kick
 * bans, idle shutdown and the public lobby listing.
 */
export class WordHuntRoom extends Server<Env> {
  // Keep the DO awake while a lobby/match is live. Hibernation wiped in-memory
  // players/timers so a second joiner could reset the room to "only me".
  static options = { hibernate: false }

  private engine = new MatchEngine('WAIT', (word) =>
    getDictionaryTrie().has(word),
  )
  /** Ends the countdown, then each wave */
  private matchTimer?: ReturnType<typeof setTimeout>
  private idleTimer?: ReturnType<typeof setTimeout>
  private lastActivityAt = Date.now()
  /** Kicked connection ids and when each may join again */
  private kickedUntil = new Map<string, number>()

  private get state(): RoomState {
    return this.engine.state
  }

  private isConnected = (id: string) => this.getConnection(id) !== undefined

  onStart() {
    this.state.code = this.name.toUpperCase()
  }

  onConnect(conn: Connection) {
    this.sendState(conn)
  }

  onClose(conn: Connection) {
    // Usually nothing to do: LEAVE or KICK has already removed them
    this.removePlayer(conn.id)
  }

  onMessage(conn: Connection, raw: WSMessage) {
    let msg: ClientMessage
    try {
      msg = JSON.parse(
        typeof raw === 'string' ? raw : new TextDecoder().decode(raw),
      )
    } catch {
      return this.sendError(conn, 'Invalid message')
    }

    try {
      switch (msg.type) {
        case 'JOIN':
          return this.handleJoin(conn, msg.name, msg.intent ?? 'join')
        case 'START_MATCH':
          // Alias for ready=true so older clients / tests still work
          return this.handleSetReady(conn, true)
        case 'SET_READY':
          return this.handleSetReady(conn, Boolean(msg.ready))
        case 'SUBMIT_WORD':
          return this.handleSubmit(conn, msg.word, msg.path)
        case 'PLAY_AGAIN':
          return this.handlePlayAgain(conn)
        case 'RETURN_TO_LOBBY':
          return this.handleReturnToLobby(conn)
        case 'KICK':
          return this.handleKick(conn, msg.playerId)
        case 'LEAVE':
          return this.removePlayer(conn.id)
        case 'CHAT':
          return this.handleChat(conn, msg.text)
      }
    } catch (err) {
      this.sendError(conn, err instanceof Error ? err.message : 'Handler failed')
    }
  }

  // ---- Joining and leaving ----

  private handleJoin(conn: Connection, name: string, intent: 'create' | 'join') {
    if (!name.trim()) return this.sendError(conn, 'Name required')

    // A kicked client reconnects on its own, so its id stays barred for a while
    if ((this.kickedUntil.get(conn.id) ?? 0) > Date.now()) {
      return this.refuse(conn, { type: 'KICKED', reason: KICKED_REASON }, 'kicked')
    }
    this.kickedUntil.delete(conn.id)

    // Joining needs a room with someone in it, so a mistyped code can't open a new one
    if (intent === 'join' && this.state.players.length === 0) {
      return this.refuse(conn, { type: 'ERROR', message: NO_ROOM_REASON }, 'no-room')
    }
    const full = this.engine.join(conn.id, name)
    if (full) return this.refuse(conn, { type: 'ERROR', message: full }, 'full')
    this.roomChanged()
  }

  /** A player left, by the Leave button or by their socket closing. */
  private removePlayer(playerId: string) {
    const phaseBefore = this.state.phase
    if (!this.engine.disconnect(playerId, this.isConnected)) return

    const endedMatch = phaseBefore !== 'finished' && this.state.phase === 'finished'
    if (endedMatch) return this.matchEnded()

    // Last holdout left while everyone else was already ready → countdown began
    if (
      (phaseBefore === 'lobby' || phaseBefore === 'finished') &&
      this.state.phase === 'countdown'
    ) {
      return this.afterCountdownStarted()
    }

    this.broadcastState()
    this.touchActivity()
    // Only a lobby loses the seat, so only then does the listing change
    if (phaseBefore === 'lobby' || this.state.phase === 'lobby') {
      void this.syncLobbyDirectory()
    }
  }

  /** Host removes a lobby member and closes their connection. */
  private handleKick(conn: Connection, targetId: string) {
    const error = this.engine.kick(conn.id, targetId)
    if (error) return this.sendError(conn, error)
    this.kickedUntil.set(targetId, Date.now() + KICK_BAN_MS)

    const target = this.getConnection(targetId)
    if (target) {
      // KICKED has to arrive before the close: a client that only sees its
      // socket close reconnects and rejoins
      quietly(() => this.send(target, { type: 'KICKED', reason: KICKED_REASON }))
      setTimeout(() => quietly(() => target.close(1000, 'kicked')), 50)
    }
    this.roomChanged()
  }

  // ---- Match flow ----

  private handleSetReady(conn: Connection, ready: boolean) {
    const phase = this.state.phase
    if (phase !== 'lobby' && phase !== 'finished') return
    const result = this.engine.setReady(conn.id, ready, this.isConnected)
    if (result === 'start') return this.afterCountdownStarted()
    if (result) return this.sendError(conn, result)
    this.roomChanged()
  }

  /** Countdown is running: announce it, deal the board, and open wave 1 when it ends. */
  private afterCountdownStarted() {
    clearTimeout(this.matchTimer)
    this.postChat(chatMessage('system', 'System', 'Match starting!'))
    this.roomChanged()

    // Dealt during the countdown so the board is ready the moment it ends
    const dealt = Promise.resolve().then(() => generateValidBoard())
    this.matchTimer = setTimeout(async () => {
      this.engine.beginMatch(await dealt)
      this.runWave()
    }, COUNTDOWN_MS)
  }

  /** Show everyone the wave that has just begun, and end it when time is up. */
  private runWave() {
    this.broadcastState()
    this.matchTimer = setTimeout(() => this.endWave(), WAVE_DURATION_MS)
  }

  private endWave() {
    const previousBoard = this.state.board
    const victim = this.engine.eliminateLowest()
    if (this.state.phase === 'finished') return this.matchEnded()
    if (!victim) return

    // Show who went out on the old board before the next one drops
    this.broadcastState()
    this.engine.nextWave(dealBoardUnlike(previousBoard))
    this.runWave()
  }

  /** The engine has just finished the match: stop the clock and announce the result. */
  private matchEnded() {
    clearTimeout(this.matchTimer)
    const winner = this.state.players.find((p) => p.id === this.state.winnerId)
    this.postChat(
      chatMessage(
        'system',
        'System',
        winner ? `${winner.name} wins the match!` : 'Match over — no survivors.',
      ),
    )
    this.touchActivity()
    this.broadcastState()
  }

  private handleSubmit(conn: Connection, word: string, path: TileCoord[]) {
    const result = this.engine.submit(conn.id, word, path)
    this.send(conn, { type: 'WORD_RESULT', ...result })
    if (!result.ok) return

    // Opponents see the points and the word's length, never the word
    this.broadcastMessage({
      type: 'SCORE_POP',
      playerId: conn.id,
      points: result.points,
      wordLen: result.word.length,
    })
    this.broadcastState()
  }

  private handlePlayAgain(conn: Connection) {
    const result = this.engine.playAgain(conn.id, this.isConnected)
    if (result === 'start') return this.afterCountdownStarted()
    if (result) return this.sendError(conn, result)
    clearTimeout(this.matchTimer)
    this.roomChanged()
  }

  private handleReturnToLobby(conn: Connection) {
    const error = this.engine.returnToLobby(conn.id, this.isConnected)
    if (error) return this.sendError(conn, error)
    clearTimeout(this.matchTimer)
    this.roomChanged()
  }

  // ---- Chat ----

  private handleChat(conn: Connection, text: string) {
    const player = this.state.players.find((p) => p.id === conn.id)
    if (!player) return this.sendError(conn, 'Join the lobby before chatting')
    const cleaned = cleanChatText(String(text ?? ''))
    if (!cleaned) return
    this.postChat(chatMessage(conn.id, player.name, cleaned))
    this.touchActivity()
  }

  private postChat(message: ChatMessage) {
    this.state.chat = appendChat(this.state.chat, message)
    this.broadcastMessage({ type: 'CHAT', message })
  }

  // ---- Idle shutdown and the lobby listing ----

  /** Lobby and results rooms close after LOBBY_IDLE_MS without activity. A match never does. */
  private touchActivity() {
    this.lastActivityAt = Date.now()
    this.scheduleIdleCheck()
  }

  private scheduleIdleCheck() {
    clearTimeout(this.idleTimer)
    const { phase } = this.state
    if (phase === 'playing' || phase === 'countdown') return
    this.idleTimer = setTimeout(() => this.closeIfIdle(), LOBBY_IDLE_MS)
  }

  private closeIfIdle() {
    if (!shouldCloseIdleLobby(this.state.phase, this.lastActivityAt, Date.now())) {
      return this.scheduleIdleCheck()
    }
    for (const conn of [...this.getConnections()]) {
      quietly(() => this.send(conn, { type: 'ROOM_CLOSED', reason: 'Lobby timed out' }))
      quietly(() => conn.close(1000, 'idle'))
    }
    this.engine.reset()
    void this.syncLobbyDirectory()
  }

  /** List this room in the public directory, or take it off once it is empty. */
  private async syncLobbyDirectory() {
    const { code, players, hostId, phase } = this.state
    const host = players.find((p) => p.id === hostId) ?? players[0]
    const report = host
      ? { action: 'upsert', code, hostName: host.name, playerCount: players.length, phase }
      : { action: 'remove', code }
    try {
      await lobbyDirectory(this.env).fetch('https://lobby-directory/', {
        method: 'POST',
        body: JSON.stringify(report),
      })
    } catch {
      /* the listing is a convenience: the room works without it */
    }
  }

  // ---- Sending ----

  /** Membership or phase changed: tell the players and update the listing. */
  private roomChanged() {
    this.touchActivity()
    this.broadcastState()
    void this.syncLobbyDirectory()
  }

  /** What one player may see: mid-match, opponents' words are masked and recaps withheld. */
  private stateFor(viewerId: string): RoomState {
    const { state } = this
    if (state.phase !== 'playing' && state.phase !== 'countdown') return state
    return {
      ...state,
      allPossibleWords: [],
      missedWordsRecap: [],
      roundHistory: [],
      players: state.players.map((p) =>
        p.id === viewerId
          ? p
          : {
              ...p,
              // Counts and lengths stay visible, the letters do not
              wordsFound: p.wordsFound.map(() => ''),
              longestWord: '·'.repeat(p.longestWord.length),
            },
      ),
    }
  }

  private sendState(conn: Connection, serverNow = Date.now()) {
    this.send(conn, {
      type: 'STATE_UPDATE',
      state: this.stateFor(conn.id),
      yourId: conn.id,
      serverNow,
    })
  }

  private broadcastState() {
    const serverNow = Date.now()
    for (const conn of [...this.getConnections()]) this.sendState(conn, serverNow)
  }

  private broadcastMessage(msg: ServerMessage) {
    this.broadcast(JSON.stringify(msg))
  }

  private send(conn: Connection, msg: ServerMessage) {
    conn.send(JSON.stringify(msg))
  }

  private sendError(conn: Connection, message: string) {
    this.send(conn, { type: 'ERROR', message })
  }

  /** Turn a connection away: tell it why, then close it. */
  private refuse(conn: Connection, msg: ServerMessage, closeReason: string) {
    this.send(conn, msg)
    quietly(() => conn.close(1000, closeReason))
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname === '/lobbies' || pathname === '/api/lobbies') {
      return lobbyDirectory(env).fetch(request)
    }
    if (
      pathname === '/daily/stats' ||
      pathname === '/daily/score' ||
      pathname === '/api/daily/stats' ||
      pathname === '/api/daily/score'
    ) {
      return dailyChallenge(env).fetch(request)
    }
    return (
      (await routePartykitRequest(request, env)) ||
      new Response('Word Hunters PartyServer', { status: 200 })
    )
  },
} satisfies ExportedHandler<Env>
