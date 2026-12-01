import {
  createPlayer,
  pickEliminationVictim,
  shouldRefreshBoard,
} from './elimination'
import { buildRoundRecap, pushRoundRecap } from './roundHistory'
import { scoreWord, validatePath } from './trie'
import {
  MAX_PLAYERS,
  WAVE_DURATION_MS,
  type PlayerState,
  type RoomState,
  type TileCoord,
} from './types'

export type SubmitResult =
  | { ok: true; word: string; points: number }
  | { ok: false; word: string; reason: string }

/**
 * Pure match engine used by tests (and mirrors PartyKit server rules).
 * Callers inject boards / dictionary checks so unit tests stay fast.
 */
export class MatchEngine {
  state: RoomState
  private currentBoardFound = new Map<string, Set<string>>()
  private dictHas: (word: string) => boolean

  constructor(
    code: string,
    dictHas: (word: string) => boolean = () => true,
  ) {
    this.dictHas = dictHas
    this.state = {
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

  join(id: string, name: string): string | null {
    const trimmed = name.trim().slice(0, 16)
    if (!trimmed) return 'Name required'
    const existing = this.state.players.find((p) => p.id === id)
    if (existing) {
      existing.name = trimmed
      return null
    }
    if (this.state.players.length >= MAX_PLAYERS) {
      return `Lobby is full (${MAX_PLAYERS} players max)`
    }
    const joinsAsActive =
      this.state.phase === 'lobby' || this.state.phase === 'countdown'
    this.state.players.push(
      createPlayer({
        id,
        name: trimmed,
        status: joinsAsActive ? 'active' : 'eliminated',
        eliminatedAtWave: joinsAsActive ? undefined : this.state.wave,
      }),
    )
    if (!this.state.hostId) this.state.hostId = id
    return null
  }

  /** Start match immediately into playing (skips countdown for tests) */
  start(
    hostId: string,
    board: string[][],
    allPossibleWords: string[] = [],
  ): string | null {
    if (hostId !== this.state.hostId) return 'Only host can start'
    if (this.state.phase !== 'lobby') return 'Not in lobby'
    if (this.state.players.length < 2) return 'Need at least 2 players'

    for (const p of this.state.players) {
      p.score = 0
      p.wordsFound = []
      p.longestWord = ''
      p.lastScoreAt = 0
      p.status = 'active'
      p.eliminatedAtWave = undefined
    }
    this.state.winnerId = null
    this.state.missedWordsRecap = []
    this.state.roundHistory = []
    this.applyBoard(board, allPossibleWords)
    this.state.phase = 'playing'
    this.state.wave = 1
    this.state.waveEndsAt = Date.now() + WAVE_DURATION_MS
    return null
  }

  private applyBoard(board: string[][], words: string[]) {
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

  submit(playerId: string, word: string, path: TileCoord[]): SubmitResult {
    if (this.state.phase !== 'playing' || !this.state.board) {
      return { ok: false, word, reason: 'Not playing' }
    }
    const player = this.state.players.find((p) => p.id === playerId)
    if (!player || player.status !== 'active') {
      return { ok: false, word, reason: 'Spectator' }
    }

    const normalized = word.toLowerCase().replace(/[^a-z]/g, '')
    if (normalized.length < 3) {
      return { ok: false, word: normalized, reason: 'Too short' }
    }
    if (!validatePath(this.state.board, normalized, path)) {
      return { ok: false, word: normalized, reason: 'Invalid path' }
    }
    if (!this.dictHas(normalized)) {
      return { ok: false, word: normalized, reason: 'Not a word' }
    }

    let foundSet = this.currentBoardFound.get(playerId)
    if (!foundSet) {
      foundSet = new Set()
      this.currentBoardFound.set(playerId, foundSet)
    }
    if (foundSet.has(normalized) || player.wordsFound.includes(normalized)) {
      return { ok: false, word: normalized, reason: 'Already found' }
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
    return { ok: true, word: normalized, points }
  }

  /** Run one elimination tick; optionally supply next board on refresh */
  eliminate(nextBoard?: { board: string[][]; words: string[] }): PlayerState | null {
    if (this.state.phase !== 'playing') return null

    const active = this.state.players.filter((p) => p.status === 'active')
    if (active.length <= 1) {
      this.finish(active[0]?.id ?? null)
      return null
    }

    const victim = pickEliminationVictim(this.state.players)
    if (!victim) return null
    victim.status = 'eliminated'
    victim.eliminatedAtWave = this.state.wave

    const remaining = this.state.players.filter((p) => p.status === 'active')
    if (remaining.length <= 1) {
      this.finish(remaining[0]?.id ?? null, victim.id)
      return victim
    }

    this.archiveCurrentRound(victim.id)
    const nextWave = this.state.wave + 1
    const refresh = shouldRefreshBoard(nextWave, false)
    this.state.wave = nextWave
    if (refresh) {
      const dealt = nextBoard ?? { board: this.state.board!, words: this.state.allPossibleWords }
      this.applyBoard(dealt.board, dealt.words)
    }
    this.state.waveEndsAt = Date.now() + WAVE_DURATION_MS
    return victim
  }

  /**
   * Host removes a member from the lobby.
   * Returns an error string, or null on success.
   */
  kick(hostId: string, targetId: string): string | null {
    if (hostId !== this.state.hostId) return 'Only host can kick'
    if (this.state.phase !== 'lobby') return 'Can only kick in lobby'
    if (hostId === targetId) return 'Cannot kick yourself'
    const idx = this.state.players.findIndex((p) => p.id === targetId)
    if (idx === -1) return 'Player not found'
    this.state.players.splice(idx, 1)
    return null
  }

  /** Mid-match disconnect */
  disconnect(playerId: string) {
    const player = this.state.players.find((p) => p.id === playerId)
    if (!player) return
    if (this.state.phase === 'lobby') {
      this.state.players = this.state.players.filter((p) => p.id !== playerId)
      if (this.state.hostId === playerId) {
        this.state.hostId = this.state.players[0]?.id ?? ''
      }
      return
    }
    if (this.state.hostId === playerId) {
      this.state.hostId =
        this.state.players.find(
          (p) => p.id !== playerId && p.status === 'active',
        )?.id ??
        this.state.players.find((p) => p.id !== playerId)?.id ??
        ''
    }
    if (player.status === 'active') {
      player.status = 'eliminated'
      player.eliminatedAtWave = this.state.wave
      const active = this.state.players.filter((p) => p.status === 'active')
      if (active.length <= 1) this.finish(active[0]?.id ?? null)
    }
  }

  playAgain(hostId: string): string | null {
    if (hostId !== this.state.hostId) return 'Only host can restart'
    const players = this.state.players.map((p) =>
      createPlayer({ id: p.id, name: p.name }),
    )
    const isPrivate = this.state.isPrivate ?? false
    const code = this.state.code
    const chat = this.state.chat ?? []
    this.state = {
      code,
      hostId,
      phase: 'lobby',
      players,
      board: null,
      wave: 0,
      waveEndsAt: 0,
      countdownEndsAt: 0,
      boardWordsFound: [],
      allPossibleWords: [],
      isPrivate,
      winnerId: null,
      missedWordsRecap: [],
      roundHistory: [],
      chat,
    }
    this.currentBoardFound.clear()
    return null
  }

  private finish(
    winnerId: string | null,
    eliminatedPlayerId: string | null = null,
  ) {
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
  }

  activePlayers() {
    return this.state.players.filter((p) => p.status === 'active')
  }
}
