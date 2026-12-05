/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers'
import { Server, routePartykitRequest, type Connection } from 'partyserver'
import {
  pickEliminationVictim,
  shouldRefreshBoard,
} from '../src/shared/elimination'
import { buildRoundRecap, pushRoundRecap } from '../src/shared/roundHistory'
import {
  generateValidBoard,
  getDictionaryTrie,
  scoreWord,
  validatePath,
} from '../src/shared/trie'
import type {
  ClientMessage,
  PlayerState,
  RoomState,
  ServerMessage,
  TileCoord,
} from '../src/shared/types'
import { shouldCloseIdleLobby } from '../src/shared/idleLobby'
import {
  pruneOpenLobbies,
  removeOpenLobby,
  upsertOpenLobby,
  type OpenLobbyInfo,
} from '../src/shared/lobbyDirectory'
import {
  COUNTDOWN_MS,
  LOBBY_IDLE_MS,
  MAX_PLAYERS,
  WAVE_DURATION_MS,
} from '../src/shared/types'

export type Env = {
  Main: DurableObjectNamespace<WordHuntRoom>
  LobbyDirectory: DurableObjectNamespace<LobbyDirectory>
}

const LOBBY_CORS: HeadersInit = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

/** Global registry of joinable rooms (any phase, has players, not private). */
export class LobbyDirectory extends DurableObject<Env> {
  private async read(): Promise<OpenLobbyInfo[]> {
    return (await this.ctx.storage.get<OpenLobbyInfo[]>('lobbies')) ?? []
  }

  private async write(list: OpenLobbyInfo[]) {
    await this.ctx.storage.put('lobbies', list)
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: LOBBY_CORS })
    }

    if (request.method === 'GET') {
      const list = pruneOpenLobbies(await this.read())
      await this.write(list)
      return Response.json(
        { lobbies: list },
        { headers: { ...LOBBY_CORS, 'Content-Type': 'application/json' } },
      )
    }

    if (request.method === 'POST') {
      let body: {
        action?: string
        code?: string
        hostName?: string
        playerCount?: number
        phase?: OpenLobbyInfo['phase']
      }
      try {
        body = (await request.json()) as typeof body
      } catch {
        return Response.json(
          { error: 'Invalid JSON' },
          { status: 400, headers: LOBBY_CORS },
        )
      }
      const code = String(body.code ?? '')
        .toUpperCase()
        .replace(/[^A-Z]/g, '')
        .slice(0, 4)
      if (code.length !== 4) {
        return Response.json(
          { error: 'Bad code' },
          { status: 400, headers: LOBBY_CORS },
        )
      }
      let list = pruneOpenLobbies(await this.read())
      if (body.action === 'remove') {
        list = removeOpenLobby(list, code)
      } else {
        const phase = body.phase
        list = upsertOpenLobby(list, {
          code,
          hostName: String(body.hostName ?? 'Host').slice(0, 16),
          playerCount: Math.max(0, Math.floor(Number(body.playerCount) || 0)),
          updatedAt: Date.now(),
          ...(phase === 'lobby' ||
          phase === 'countdown' ||
          phase === 'playing' ||
          phase === 'finished'
            ? { phase }
            : {}),
        })
      }
      await this.write(list)
      return Response.json(
        { ok: true },
        { headers: { ...LOBBY_CORS, 'Content-Type': 'application/json' } },
      )
    }

    return new Response('Method not allowed', {
      status: 405,
      headers: LOBBY_CORS,
    })
  }
}

export class WordHuntRoom extends Server<Env> {
  private state: RoomState = this.emptyLobby('WAIT')
  private waveTimer: ReturnType<typeof setTimeout> | null = null
  private countdownTimer: ReturnType<typeof setTimeout> | null = null
  private idleTimer: ReturnType<typeof setTimeout> | null = null
  private lastActivityAt = Date.now()
  private currentBoardFound = new Map<string, Set<string>>()
  private booted = false
  /** Temporarily reject re-JOIN from kicked PartySocket ids (same `_pk`). */
  private kickedUntil = new Map<string, number>()

  // Keep the DO awake while a lobby/match is live. Hibernation wiped in-memory
  // players/timers so a second joiner could reset the room to "only me".
  static options = { hibernate: false }

  private ensureBooted() {
    if (this.booted) return
    this.booted = true
    const code = String(this.name ?? 'ROOM').toUpperCase()
    // Never clobber an already-populated in-memory lobby on re-entry
    if (this.state.players.length > 0 || this.state.phase !== 'lobby') {
      this.state.code = code
      if (!Array.isArray(this.state.chat)) this.state.chat = []
      if (!Array.isArray(this.state.roundHistory)) this.state.roundHistory = []
      if (typeof this.state.isPrivate !== 'boolean') this.state.isPrivate = false
      return
    }
    this.state = this.emptyLobby(code)
  }

  private emptyLobby(code: string): RoomState {
    return {
      code,
      hostId: '',
      phase: 'lobby',
      players: [],
      board: null,
      wave: 0,
      waveEndsAt: 0,
      countdownEndsAt: 0,
      boardWordsFound: [],
      allPossibleWords: [],
      isPrivate: false,
      winnerId: null,
      missedWordsRecap: [],
      roundHistory: [],
      chat: [],
    }
  }

  private archiveCurrentRound(eliminatedPlayerId: string | null = null) {
    if (!this.state.board) return
    if (!Array.isArray(this.state.roundHistory)) this.state.roundHistory = []
    const recap = buildRoundRecap({
      wave: this.state.wave,
      board: this.state.board,
      allPossibleWords: this.state.allPossibleWords,
      players: this.state.players,
      wordsByPlayerId: this.currentBoardFound,
      eliminatedPlayerId,
    })
    this.state.roundHistory = pushRoundRecap(this.state.roundHistory, recap)
  }

  private transferHostIfNeeded(departedId: string) {
    if (this.state.hostId !== departedId) return
    const live = new Set([...this.getConnections()].map((c) => c.id))
    const remaining = this.state.players.filter((p) => p.id !== departedId)
    // Prefer a still-connected active player, then any live seat, then roster order
    const next =
      remaining.find((p) => p.status === 'active' && live.has(p.id)) ??
      remaining.find((p) => live.has(p.id)) ??
      remaining[0]
    this.state.hostId = next?.id ?? ''
  }

  /** Drop a player from the room (lobby splice / mid-match eliminate) and reassign host. */
  private removePlayer(playerId: string): boolean {
    const idx = this.state.players.findIndex((p) => p.id === playerId)
    if (idx === -1) return false

    if (this.state.phase === 'lobby') {
      this.state.players.splice(idx, 1)
      this.transferHostIfNeeded(playerId)
      this.broadcastState()
      this.touchActivity()
      void this.syncLobbyDirectory()
      return true
    }

    if (this.state.phase === 'finished') {
      // Keep them on the results board, but hand off host if they left
      this.transferHostIfNeeded(playerId)
      this.broadcastState()
      this.touchActivity()
      return true
    }

    const player = this.state.players[idx]
    if (player.status === 'active') {
      player.status = 'eliminated'
      player.eliminatedAtWave = this.state.wave
    }
    this.transferHostIfNeeded(playerId)
    this.checkVictoryOrContinue()
    return true
  }

  /** Lobby / finished rooms die after LOBBY_IDLE_MS with no player activity. */
  private touchActivity() {
    this.lastActivityAt = Date.now()
    this.scheduleIdleCheck()
  }

  private clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer)
      this.idleTimer = null
    }
  }

  private scheduleIdleCheck() {
    this.clearIdleTimer()
    if (
      this.state.phase === 'playing' ||
      this.state.phase === 'countdown'
    ) {
      return
    }
    this.idleTimer = setTimeout(() => {
      this.idleTimer = null
      this.closeForInactivity()
    }, LOBBY_IDLE_MS)
  }

  private closeForInactivity() {
    if (
      this.state.phase === 'playing' ||
      this.state.phase === 'countdown'
    ) {
      return
    }
    if (
      !shouldCloseIdleLobby(
        this.state.phase,
        this.lastActivityAt,
        Date.now(),
      )
    ) {
      this.scheduleIdleCheck()
      return
    }

    const reason = 'Lobby timed out'
    const payload = JSON.stringify({
      type: 'ROOM_CLOSED',
      reason,
    } satisfies ServerMessage)
    for (const c of [...this.getConnections()]) {
      try {
        c.send(payload)
      } catch {
        /* ignore */
      }
      try {
        c.close(1000, 'idle')
      } catch {
        /* ignore */
      }
    }
    this.clearTimers()
    this.clearIdleTimer()
    this.currentBoardFound.clear()
    this.state = this.emptyLobby(this.state.code)
    void this.syncLobbyDirectory()
  }

  /** Publish joinable rooms to the global directory (any phase, if not private). */
  private async syncLobbyDirectory() {
    try {
      const stub = this.env.LobbyDirectory.get(
        this.env.LobbyDirectory.idFromName('global'),
      )
      const joinable =
        this.state.players.length > 0 && !this.state.isPrivate
      const host =
        this.state.players.find((p) => p.id === this.state.hostId)?.name ??
        this.state.players[0]?.name ??
        'Host'
      await stub.fetch(
        new Request('https://lobby-directory/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            joinable
              ? {
                  action: 'upsert',
                  code: this.state.code,
                  hostName: host,
                  playerCount: this.state.players.length,
                  phase: this.state.phase,
                }
              : { action: 'remove', code: this.state.code },
          ),
        }),
      )
    } catch {
      /* directory is non-critical */
    }
  }

  private pushSystemChat(text: string) {
    if (!Array.isArray(this.state.chat)) this.state.chat = []
    const message = {
      id: `system-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId: 'system',
      name: 'System',
      text,
      at: Date.now(),
    }
    this.state.chat = [...this.state.chat, message].slice(-80)
    this.broadcast(
      JSON.stringify({ type: 'CHAT', message } satisfies ServerMessage),
    )
  }

  onConnect(conn: Connection) {
    this.ensureBooted()
    this.send(conn, {
      type: 'STATE_UPDATE',
      state: this.publicState(conn.id),
      yourId: conn.id,
      serverNow: Date.now(),
    })
  }

  onClose(conn: Connection) {
    this.ensureBooted()
    // LEAVE / KICK may have already removed them — removePlayer is idempotent
    this.removePlayer(conn.id)
  }

  // PartyServer swaps arg order vs PartyKit: (connection, message)
  async onMessage(sender: Connection, message: string | ArrayBuffer) {
    this.ensureBooted()
    // PartyServer may pass (connection, data) — tolerate swapped args
    let conn = sender
    let raw: string | ArrayBuffer = message
    if (typeof sender === 'string' || sender instanceof ArrayBuffer) {
      raw = sender as string | ArrayBuffer
      conn = message as unknown as Connection
    }
    const text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw)
    let msg: ClientMessage
    try {
      msg = JSON.parse(text) as ClientMessage
    } catch {
      this.send(conn, { type: 'ERROR', message: 'Invalid message' })
      return
    }

    try {
      switch (msg.type) {
        case 'JOIN':
          this.handleJoin(conn, msg.name, msg.intent ?? 'join')
          break
        case 'START_MATCH':
          this.handleStart(conn)
          break
        case 'SUBMIT_WORD':
          this.handleSubmit(conn, msg.word, msg.path)
          break
        case 'PLAY_AGAIN':
          this.handlePlayAgain(conn)
          break
        case 'SET_PRIVATE':
          this.handleSetPrivate(conn, msg.isPrivate)
          break
        case 'KICK':
          this.handleKick(conn, msg.playerId)
          break
        case 'LEAVE':
          this.handleLeave(conn)
          break
        case 'CHAT':
          this.handleChat(conn, msg.text)
          break
      }
    } catch (err) {
      const detail = err instanceof Error ? err.message : 'Handler failed'
      this.send(conn, { type: 'ERROR', message: detail })
    }
  }

  private handleChat(conn: Connection, text: string) {
    if (!Array.isArray(this.state.chat)) this.state.chat = []
    const player = this.state.players.find((p) => p.id === conn.id)
    if (!player) {
      this.send(conn, {
        type: 'ERROR',
        message: 'Join the lobby before chatting',
      })
      return
    }
    const cleaned = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 160)
    if (!cleaned) return

    const message = {
      id: `${conn.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId: conn.id,
      name: player.name,
      text: cleaned,
      at: Date.now(),
    }
    this.state.chat = [...this.state.chat, message].slice(-80)
    this.touchActivity()
    // Use PartyServer broadcast so every open socket gets the chat
    this.broadcast(
      JSON.stringify({ type: 'CHAT', message } satisfies ServerMessage),
    )
  }

  private handleJoin(
    conn: Connection,
    name: string,
    intent: 'create' | 'join' = 'join',
  ) {
    const trimmed = name.trim().slice(0, 16)
    if (!trimmed) {
      this.send(conn, { type: 'ERROR', message: 'Name required' })
      return
    }

    const bannedUntil = this.kickedUntil.get(conn.id) ?? 0
    if (bannedUntil > Date.now()) {
      this.send(conn, {
        type: 'KICKED',
        reason: 'You were removed from the lobby by the host',
      })
      try {
        conn.close(1000, 'kicked')
      } catch {
        /* ignore */
      }
      return
    }
    this.kickedUntil.delete(conn.id)

    const existing = this.state.players.find((p) => p.id === conn.id)
    if (existing) {
      existing.name = trimmed
      this.touchActivity()
      this.broadcastState()
      void this.syncLobbyDirectory()
      return
    }

    // Joiners must land in a real lobby/match — don't spawn empty rooms from typos
    if (intent === 'join' && this.state.players.length === 0) {
      this.send(conn, {
        type: 'ERROR',
        message: 'No lobby found with that code. Check the code or create a new lobby.',
      })
      try {
        conn.close(1000, 'no-room')
      } catch {
        /* ignore */
      }
      return
    }

    if (this.state.players.length >= MAX_PLAYERS) {
      this.send(conn, {
        type: 'ERROR',
        message: `Lobby is full (${MAX_PLAYERS} players max)`,
      })
      try {
        conn.close(1000, 'full')
      } catch {
        /* ignore */
      }
      return
    }

    // Lobby + countdown: join as a full player. Mid/post match: spectator seat.
    const joinsAsActive =
      this.state.phase === 'lobby' || this.state.phase === 'countdown'
    const player: PlayerState = {
      id: conn.id,
      name: trimmed,
      score: 0,
      wordsFound: [],
      longestWord: '',
      lastScoreAt: 0,
      status: joinsAsActive ? 'active' : 'eliminated',
      eliminatedAtWave: joinsAsActive ? undefined : this.state.wave,
    }
    this.state.players.push(player)
    if (!this.state.hostId) this.state.hostId = conn.id
    this.touchActivity()
    this.broadcastState()
    void this.syncLobbyDirectory()
  }

  private handleStart(conn: Connection) {
    if (conn.id !== this.state.hostId) {
      this.send(conn, { type: 'ERROR', message: 'Only host can start' })
      return
    }
    if (this.state.phase !== 'lobby') return
    if (this.state.players.length < 2) {
      this.send(conn, { type: 'ERROR', message: 'Need at least 2 players' })
      return
    }

    this.touchActivity()
    this.clearIdleTimer()
    this.clearTimers()
    this.state.phase = 'countdown'
    this.state.countdownEndsAt = Date.now() + COUNTDOWN_MS
    this.state.wave = 0
    this.state.winnerId = null
    this.state.missedWordsRecap = []
    this.state.roundHistory = []
    for (const p of this.state.players) {
      p.score = 0
      p.wordsFound = []
      p.longestWord = ''
      p.lastScoreAt = 0
      p.status = 'active'
      p.eliminatedAtWave = undefined
    }
    this.pushSystemChat('Match starting!')
    this.broadcastState()
    void this.syncLobbyDirectory()

    const prepared = Promise.resolve().then(() => {
      getDictionaryTrie()
      return generateValidBoard()
    })

    this.countdownTimer = setTimeout(() => {
      void prepared.then(({ board, words }) => {
        this.applyFreshBoard(board, words)
        this.beginWave(1, false)
      })
    }, COUNTDOWN_MS)
  }

  private applyFreshBoard(board: string[][], words: string[]) {
    if (this.state.board && this.state.allPossibleWords.length) {
      const found = new Set(
        this.state.players.flatMap((p) =>
          p.wordsFound.map((w) => w.toLowerCase()),
        ),
      )
      for (const w of this.state.allPossibleWords) {
        if (!found.has(w) && !this.state.missedWordsRecap.includes(w)) {
          this.state.missedWordsRecap.push(w)
        }
      }
    }
    this.state.board = board
    this.state.allPossibleWords = words
    this.state.boardWordsFound = []
    this.currentBoardFound.clear()
    for (const p of this.state.players) {
      this.currentBoardFound.set(p.id, new Set())
    }
  }

  private beginWave(wave: number, freshBoard: boolean) {
    this.clearTimers()
    this.state.phase = 'playing'
    this.state.wave = wave

    const shouldRefresh =
      shouldRefreshBoard(wave, freshBoard) || !this.state.board

    if (shouldRefresh) {
      const previous = this.state.board
      let dealt = generateValidBoard()
      // Avoid dealing an identical grid when refreshing mid-match
      if (previous) {
        const same = (a: string[][], b: string[][]) =>
          a.every((row, r) => row.every((cell, c) => cell === b[r]?.[c]))
        for (let attempt = 0; attempt < 8 && same(previous, dealt.board); attempt++) {
          dealt = generateValidBoard()
        }
      }
      this.applyFreshBoard(dealt.board, dealt.words)
    }

    this.state.waveEndsAt = Date.now() + WAVE_DURATION_MS
    this.broadcastState()

    this.waveTimer = setTimeout(() => {
      this.runElimination()
    }, WAVE_DURATION_MS)
  }

  private runElimination() {
    if (this.state.phase !== 'playing') return

    const active = this.state.players.filter((p) => p.status === 'active')
    if (active.length <= 1) {
      this.finishMatch(active[0]?.id ?? null)
      return
    }

    const victim = pickEliminationVictim(this.state.players)
    if (!victim) {
      this.finishMatch(null)
      return
    }
    victim.status = 'eliminated'
    victim.eliminatedAtWave = this.state.wave

    const remaining = this.state.players.filter((p) => p.status === 'active')
    if (remaining.length <= 1) {
      this.finishMatch(remaining[0]?.id ?? null, victim.id)
      return
    }

    this.archiveCurrentRound(victim.id)
    this.broadcastState()
    this.beginWave(this.state.wave + 1, false)
  }

  private checkVictoryOrContinue() {
    const active = this.state.players.filter((p) => p.status === 'active')
    if (active.length <= 1) {
      this.finishMatch(active[0]?.id ?? null)
    } else {
      this.broadcastState()
    }
  }

  private finishMatch(
    winnerId: string | null,
    eliminatedPlayerId: string | null = null,
  ) {
    this.clearTimers()
    this.archiveCurrentRound(eliminatedPlayerId)
    this.state.phase = 'finished'
    this.state.winnerId = winnerId

    if (this.state.allPossibleWords.length) {
      const found = new Set(
        this.state.players.flatMap((p) =>
          p.wordsFound.map((w) => w.toLowerCase()),
        ),
      )
      for (const w of this.state.allPossibleWords) {
        if (!found.has(w) && !this.state.missedWordsRecap.includes(w)) {
          this.state.missedWordsRecap.push(w)
        }
      }
    }
    this.state.missedWordsRecap.sort(
      (a, b) => b.length - a.length || a.localeCompare(b),
    )
    const winnerName =
      this.state.players.find((p) => p.id === winnerId)?.name ?? null
    this.pushSystemChat(
      winnerName ? `${winnerName} wins the match!` : 'Match over — no survivors.',
    )
    this.touchActivity()
    this.broadcastState()
  }

  private handleSubmit(conn: Connection, word: string, path: TileCoord[]) {
    if (this.state.phase !== 'playing' || !this.state.board) {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word,
        reason: 'Not playing',
      })
      return
    }

    const player = this.state.players.find((p) => p.id === conn.id)
    if (!player || player.status !== 'active') {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word,
        reason: 'Spectator',
      })
      return
    }

    const normalized = word.toLowerCase().replace(/[^a-z]/g, '')
    if (normalized.length < 3) {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word: normalized,
        reason: 'Too short',
      })
      return
    }

    if (!validatePath(this.state.board, normalized, path)) {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word: normalized,
        reason: 'Invalid path',
      })
      return
    }

    const trie = getDictionaryTrie()
    if (!trie.has(normalized)) {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word: normalized,
        reason: 'Not a word',
      })
      return
    }

    let foundSet = this.currentBoardFound.get(player.id)
    if (!foundSet) {
      foundSet = new Set()
      this.currentBoardFound.set(player.id, foundSet)
    }
    if (foundSet.has(normalized) || player.wordsFound.includes(normalized)) {
      this.send(conn, {
        type: 'WORD_RESULT',
        ok: false,
        word: normalized,
        reason: 'Already found',
      })
      return
    }

    const points = scoreWord(normalized)
    foundSet.add(normalized)
    player.wordsFound.push(normalized)
    player.score += points
    player.lastScoreAt = Date.now()
    if (normalized.length > player.longestWord.length) {
      player.longestWord = normalized
    }
    if (!this.state.boardWordsFound.includes(normalized)) {
      this.state.boardWordsFound.push(normalized)
    }

    this.send(conn, {
      type: 'WORD_RESULT',
      ok: true,
      word: normalized,
      points,
    })
    const pop = JSON.stringify({
      type: 'SCORE_POP',
      playerId: player.id,
      points,
      wordLen: normalized.length,
    } satisfies ServerMessage)
    for (const c of this.getConnections()) {
      c.send(pop)
    }
    this.broadcastState()
  }

  private handlePlayAgain(conn: Connection) {
    if (conn.id !== this.state.hostId) {
      this.send(conn, { type: 'ERROR', message: 'Only host can restart' })
      return
    }
    this.clearTimers()
    // Drop seats whose sockets are already gone (left / closed tab mid-results)
    const live = new Set([...this.getConnections()].map((c) => c.id))
    const players = this.state.players
      .filter((p) => live.has(p.id))
      .map((p) => ({
        ...p,
        score: 0,
        wordsFound: [] as string[],
        longestWord: '',
        lastScoreAt: 0,
        status: 'active' as const,
        eliminatedAtWave: undefined,
      }))
    const isPrivate = this.state.isPrivate ?? false
    const chat = this.state.chat ?? []
    this.state = this.emptyLobby(this.state.code)
    this.state.hostId = live.has(conn.id) ? conn.id : (players[0]?.id ?? '')
    this.state.players = players
    this.state.isPrivate = isPrivate
    this.state.chat = chat
    this.currentBoardFound.clear()
    this.touchActivity()
    this.broadcastState()
    void this.syncLobbyDirectory()
  }

  private handleSetPrivate(conn: Connection, isPrivate: boolean) {
    if (conn.id !== this.state.hostId) return
    if (this.state.phase !== 'lobby') return
    this.state.isPrivate = Boolean(isPrivate)
    this.touchActivity()
    this.broadcastState()
    void this.syncLobbyDirectory()
  }

  /** Player voluntarily leaves (Leave button / tab close best-effort). */
  private handleLeave(conn: Connection) {
    this.removePlayer(conn.id)
  }

  /** Host removes a lobby member and closes their connection. */
  private handleKick(conn: Connection, targetId: string) {
    if (conn.id !== this.state.hostId) {
      this.send(conn, { type: 'ERROR', message: 'Only host can kick' })
      return
    }
    if (this.state.phase !== 'lobby') {
      this.send(conn, { type: 'ERROR', message: 'Can only kick in lobby' })
      return
    }
    if (!targetId || targetId === conn.id) {
      this.send(conn, { type: 'ERROR', message: 'Cannot kick yourself' })
      return
    }
    const idx = this.state.players.findIndex((p) => p.id === targetId)
    if (idx === -1) {
      this.send(conn, { type: 'ERROR', message: 'Player not found' })
      return
    }

    // Block PartySocket auto-reconnect from re-JOINing with the same `_pk`
    this.kickedUntil.set(targetId, Date.now() + 60_000)
    this.state.players.splice(idx, 1)
    this.transferHostIfNeeded(targetId)

    const targetConn =
      this.getConnection(targetId) ??
      [...this.getConnections()].find((c) => c.id === targetId)
    if (targetConn) {
      // Deliver KICKED first so the client can close permanently (server-initiated
      // close alone makes PartySocket auto-reconnect and re-JOIN the lobby).
      try {
        this.send(targetConn, {
          type: 'KICKED',
          reason: 'You were removed from the lobby by the host',
        })
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        try {
          targetConn.close(1000, 'kicked')
        } catch {
          /* ignore */
        }
      }, 50)
    }

    this.touchActivity()
    this.broadcastState()
    void this.syncLobbyDirectory()
  }

  /** Hide opponents' words mid-match; full lists only at finished / lobby. */
  private publicState(viewerId?: string): RoomState {
    const chat = this.state.chat ?? []
    if (this.state.phase === 'playing' || this.state.phase === 'countdown') {
      return {
        ...this.state,
        allPossibleWords: [],
        missedWordsRecap: [],
        roundHistory: [],
        chat,
        players: this.state.players.map((p) => {
          // Own words stay visible to you; opponents only keep counts (no text)
          if (viewerId && p.id === viewerId) return p
          return {
            ...p,
            wordsFound: p.wordsFound.map(() => ''),
            longestWord: p.longestWord
              ? '·'.repeat(p.longestWord.length)
              : '',
          }
        }),
      }
    }
    return { ...this.state, chat }
  }

  private broadcastState() {
    // Snapshot connections — DO iterators can be sensitive during join/leave
    const conns = [...this.getConnections()]
    const serverNow = Date.now()
    for (const conn of conns) {
      this.send(conn, {
        type: 'STATE_UPDATE',
        state: this.publicState(conn.id),
        yourId: conn.id,
        serverNow,
      })
    }
  }

  private send(conn: Connection, msg: ServerMessage) {
    conn.send(JSON.stringify(msg))
  }

  private clearTimers() {
    if (this.waveTimer) {
      clearTimeout(this.waveTimer)
      this.waveTimer = null
    }
    if (this.countdownTimer) {
      clearTimeout(this.countdownTimer)
      this.countdownTimer = null
    }
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/lobbies' || url.pathname === '/api/lobbies') {
      const stub = env.LobbyDirectory.get(
        env.LobbyDirectory.idFromName('global'),
      )
      return stub.fetch(request)
    }
    return (
      (await routePartykitRequest(request, env)) ||
      new Response('Word Hunt PartyServer', { status: 200 })
    )
  },
} satisfies ExportedHandler<Env>
