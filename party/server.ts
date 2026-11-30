/// <reference types="@cloudflare/workers-types" />
import { Server, routePartykitRequest, type Connection } from 'partyserver'
import {
  pickEliminationVictim,
  shouldRefreshBoard,
} from '../src/shared/elimination'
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
import { COUNTDOWN_MS, WAVE_DURATION_MS } from '../src/shared/types'

export type Env = {
  Main: DurableObjectNamespace<WordHuntRoom>
}

export class WordHuntRoom extends Server<Env> {
  private state: RoomState = this.emptyLobby('WAIT')
  private waveTimer: ReturnType<typeof setTimeout> | null = null
  private countdownTimer: ReturnType<typeof setTimeout> | null = null
  private currentBoardFound = new Map<string, Set<string>>()
  private booted = false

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
      boardRefreshEvery: 2,
      winnerId: null,
      missedWordsRecap: [],
    }
  }

  onConnect(conn: Connection) {
    this.ensureBooted()
    this.send(conn, {
      type: 'STATE_UPDATE',
      state: this.publicState(),
      yourId: conn.id,
    })
  }

  onClose(conn: Connection) {
    this.ensureBooted()
    const id = conn.id
    const idx = this.state.players.findIndex((p) => p.id === id)
    if (idx === -1) return

    if (this.state.phase === 'lobby') {
      this.state.players.splice(idx, 1)
      if (this.state.hostId === id) {
        this.state.hostId = this.state.players[0]?.id ?? ''
      }
      this.broadcastState()
      return
    }

    const player = this.state.players[idx]
    if (player.status === 'active') {
      player.status = 'eliminated'
      player.eliminatedAtWave = this.state.wave
      this.checkVictoryOrContinue()
    }
  }

  // PartyServer swaps arg order vs PartyKit: (connection, message)
  async onMessage(sender: Connection, message: string | ArrayBuffer) {
    this.ensureBooted()
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message)
    let msg: ClientMessage
    try {
      msg = JSON.parse(text) as ClientMessage
    } catch {
      this.send(sender, { type: 'ERROR', message: 'Invalid message' })
      return
    }

    switch (msg.type) {
      case 'JOIN':
        this.handleJoin(sender, msg.name)
        break
      case 'START_MATCH':
        this.handleStart(sender)
        break
      case 'SUBMIT_WORD':
        this.handleSubmit(sender, msg.word, msg.path)
        break
      case 'PLAY_AGAIN':
        this.handlePlayAgain(sender)
        break
      case 'SET_BOARD_REFRESH':
        this.handleSetRefresh(sender, msg.every)
        break
    }
  }

  private handleJoin(conn: Connection, name: string) {
    const trimmed = name.trim().slice(0, 16)
    if (!trimmed) {
      this.send(conn, { type: 'ERROR', message: 'Name required' })
      return
    }

    const existing = this.state.players.find((p) => p.id === conn.id)
    if (existing) {
      existing.name = trimmed
      this.broadcastState()
      return
    }

    const inLobby = this.state.phase === 'lobby'
    const player: PlayerState = {
      id: conn.id,
      name: trimmed,
      score: 0,
      wordsFound: [],
      longestWord: '',
      lastScoreAt: 0,
      status: inLobby ? 'active' : 'eliminated',
      eliminatedAtWave: inLobby ? undefined : this.state.wave,
    }
    this.state.players.push(player)
    if (!this.state.hostId) this.state.hostId = conn.id
    this.broadcastState()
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

    this.clearTimers()
    this.state.phase = 'countdown'
    this.state.countdownEndsAt = Date.now() + COUNTDOWN_MS
    this.state.wave = 0
    this.state.winnerId = null
    this.state.missedWordsRecap = []
    for (const p of this.state.players) {
      p.score = 0
      p.wordsFound = []
      p.longestWord = ''
      p.lastScoreAt = 0
      p.status = 'active'
      p.eliminatedAtWave = undefined
    }
    this.broadcastState()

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
      shouldRefreshBoard(wave, this.state.boardRefreshEvery, freshBoard) ||
      !this.state.board

    if (shouldRefresh) {
      const { board, words } = generateValidBoard()
      this.applyFreshBoard(board, words)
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
      this.finishMatch(remaining[0]?.id ?? null)
      return
    }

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

  private finishMatch(winnerId: string | null) {
    this.clearTimers()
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
      word: normalized,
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
    const players = this.state.players.map((p) => ({
      ...p,
      score: 0,
      wordsFound: [] as string[],
      longestWord: '',
      lastScoreAt: 0,
      status: 'active' as const,
      eliminatedAtWave: undefined,
    }))
    const refresh = this.state.boardRefreshEvery
    this.state = this.emptyLobby(this.state.code)
    this.state.hostId = conn.id
    this.state.players = players
    this.state.boardRefreshEvery = refresh
    this.currentBoardFound.clear()
    this.broadcastState()
  }

  private handleSetRefresh(conn: Connection, every: number) {
    if (conn.id !== this.state.hostId) return
    if (this.state.phase !== 'lobby') return
    this.state.boardRefreshEvery = Math.max(0, Math.min(10, Math.floor(every)))
    this.broadcastState()
  }

  private publicState(): RoomState {
    if (this.state.phase === 'playing' || this.state.phase === 'countdown') {
      return { ...this.state, allPossibleWords: [], missedWordsRecap: [] }
    }
    return this.state
  }

  private broadcastState() {
    const state = this.publicState()
    // Snapshot connections — DO iterators can be sensitive during join/leave
    const conns = [...this.getConnections()]
    for (const conn of conns) {
      this.send(conn, {
        type: 'STATE_UPDATE',
        state,
        yourId: conn.id,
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
    return (
      (await routePartykitRequest(request, env)) ||
      new Response('Word Hunt PartyServer', { status: 200 })
    )
  },
} satisfies ExportedHandler<Env>
