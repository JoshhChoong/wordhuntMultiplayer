import type { DealtBoard } from './board'
import {
  createPlayer,
  pickEliminationVictim,
  shouldRefreshBoard,
} from './elimination'
import { buildRoundRecap, pushRoundRecap } from './roundHistory'
import { scoreWord } from './scoring'
import { validatePath } from './solver'
import {
  COUNTDOWN_MS,
  MAX_PLAYERS,
  WAVE_DURATION_MS,
  type PlayerState,
  type RoomState,
  type TileCoord,
} from './types'
import { normalizeWord, sortLongestFirst } from './words'

const MAX_NAME_LENGTH = 16

export type SubmitResult =
  | { ok: true; word: string; points: number }
  | { ok: false; word: string; reason: string }

/** A room with nobody in it and no match under way. */
export function emptyRoom(code: string): RoomState {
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
    winnerId: null,
    missedWordsRecap: [],
    roundHistory: [],
    chat: [],
  }
}

/**
 * The rules of a room: who may join, how a match starts, scores, eliminates
 * and ends. It owns no timers or sockets, so the game server drives it and the
 * unit tests run it directly. Methods that can be refused return the reason,
 * or null on success.
 */
export class MatchEngine {
  state: RoomState
  /** Words each player has found on the current board */
  private foundOnBoard = new Map<string, Set<string>>()
  private dictHas: (word: string) => boolean

  constructor(code: string, dictHas: (word: string) => boolean = () => true) {
    this.dictHas = dictHas
    this.state = emptyRoom(code)
  }

  activePlayers(): PlayerState[] {
    return this.state.players.filter((p) => p.status === 'active')
  }

  private player(id: string): PlayerState | undefined {
    return this.state.players.find((p) => p.id === id)
  }

  /** Back to an empty lobby under the same room code. */
  reset() {
    this.state = emptyRoom(this.state.code)
    this.foundOnBoard.clear()
  }

  /** Seat a player (the first becomes host), or rename one who is already seated. */
  join(id: string, name: string): string | null {
    const trimmed = name.trim().slice(0, MAX_NAME_LENGTH)
    if (!trimmed) return 'Name required'
    const existing = this.player(id)
    if (existing) {
      existing.name = trimmed
      return null
    }
    if (this.state.players.length >= MAX_PLAYERS) {
      return `Lobby is full (${MAX_PLAYERS} players max)`
    }
    // Lobby and countdown: a full player. Mid or post match: a spectator seat.
    const { phase } = this.state
    const playing = phase === 'lobby' || phase === 'countdown'
    this.state.players.push(
      createPlayer({
        id,
        name: trimmed,
        status: playing ? 'active' : 'eliminated',
        eliminatedAtWave: playing ? undefined : this.state.wave,
      }),
    )
    if (!this.state.hostId) this.state.hostId = id
    return null
  }

  /** Host starts a match: everyone gets a clean slate and the countdown runs. */
  beginCountdown(hostId: string): string | null {
    if (hostId !== this.state.hostId) return 'Only host can start'
    if (this.state.phase !== 'lobby') return 'Not in lobby'
    if (this.state.players.length < 2) return 'Need at least 2 players'

    for (const p of this.state.players) {
      Object.assign(
        p,
        createPlayer({ id: p.id, name: p.name, eliminatedAtWave: undefined }),
      )
    }
    this.state.phase = 'countdown'
    this.state.countdownEndsAt = Date.now() + COUNTDOWN_MS
    this.state.wave = 0
    this.state.winnerId = null
    this.state.missedWordsRecap = []
    this.state.roundHistory = []
    return null
  }

  /** The countdown is over: wave 1 begins on `dealt`. */
  beginMatch(dealt: DealtBoard) {
    this.applyBoard(dealt)
    this.state.phase = 'playing'
    this.state.wave = 1
    this.state.waveEndsAt = Date.now() + WAVE_DURATION_MS
  }

  /** Start straight into wave 1, skipping the countdown wait. */
  start(hostId: string, board: string[][], words: string[] = []): string | null {
    const error = this.beginCountdown(hostId)
    if (!error) this.beginMatch({ board, words })
    return error
  }

  /** Judge a swiped word and, if it counts, score it. */
  submit(playerId: string, word: string, path: TileCoord[]): SubmitResult {
    if (this.state.phase !== 'playing' || !this.state.board) {
      return { ok: false, word, reason: 'Not playing' }
    }
    const player = this.player(playerId)
    if (!player || player.status !== 'active') {
      return { ok: false, word, reason: 'Spectator' }
    }

    const normalized = normalizeWord(word)
    const reject = (reason: string): SubmitResult => ({
      ok: false,
      word: normalized,
      reason,
    })
    if (normalized.length < 3) return reject('Too short')
    if (!validatePath(this.state.board, normalized, path)) {
      return reject('Invalid path')
    }
    if (!this.dictHas(normalized)) return reject('Not a word')

    let found = this.foundOnBoard.get(playerId)
    if (!found) {
      found = new Set()
      this.foundOnBoard.set(playerId, found)
    }
    if (found.has(normalized) || player.wordsFound.includes(normalized)) {
      return reject('Already found')
    }

    const points = scoreWord(normalized)
    found.add(normalized)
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

  /**
   * End of a wave: the lowest-ranked active player is out. That ends the match
   * if one player is left; otherwise the caller continues with `nextWave`.
   */
  eliminateLowest(): PlayerState | null {
    if (this.state.phase !== 'playing') return null
    const active = this.activePlayers()
    if (active.length <= 1) {
      this.finish(active[0]?.id ?? null)
      return null
    }

    const victim = pickEliminationVictim(this.state.players)
    if (!victim) return null
    this.eliminatePlayer(victim)

    const remaining = this.activePlayers()
    if (remaining.length <= 1) this.finish(remaining[0]?.id ?? null, victim.id)
    else this.archiveRound(victim.id)
    return victim
  }

  /** Move on to the next wave. Without `dealt` the current board is replayed. */
  nextWave(dealt?: DealtBoard) {
    this.state.wave += 1
    if (shouldRefreshBoard(this.state.wave, false)) {
      this.applyBoard(
        dealt ?? {
          board: this.state.board!,
          words: this.state.allPossibleWords,
        },
      )
    }
    this.state.waveEndsAt = Date.now() + WAVE_DURATION_MS
  }

  /** One whole elimination step: knock a player out, then start the next wave. */
  eliminate(nextBoard?: DealtBoard): PlayerState | null {
    const victim = this.eliminateLowest()
    if (victim && this.state.phase === 'playing') this.nextWave(nextBoard)
    return victim
  }

  /** Host removes a member from the lobby. */
  kick(hostId: string, targetId: string): string | null {
    if (hostId !== this.state.hostId) return 'Only host can kick'
    if (this.state.phase !== 'lobby') return 'Can only kick in lobby'
    if (!targetId || targetId === hostId) return 'Cannot kick yourself'
    if (!this.player(targetId)) return 'Player not found'
    this.state.players = this.state.players.filter((p) => p.id !== targetId)
    return null
  }

  /**
   * A player leaves. In the lobby they are removed; during a match they are
   * eliminated, which ends it if one player is left; on the results screen they
   * stay listed. A departing host hands over to someone `isConnected`.
   * Returns false if they were not in the room.
   */
  disconnect(
    playerId: string,
    isConnected: (id: string) => boolean = () => true,
  ): boolean {
    const player = this.player(playerId)
    if (!player) return false
    const { phase } = this.state
    const midMatch = phase === 'playing' || phase === 'countdown'

    if (phase === 'lobby') {
      this.state.players = this.state.players.filter((p) => p !== player)
    } else if (midMatch && player.status === 'active') {
      this.eliminatePlayer(player)
    }
    this.handOverHost(playerId, isConnected)

    if (midMatch) {
      const active = this.activePlayers()
      if (active.length <= 1) this.finish(active[0]?.id ?? null)
    }
    return true
  }

  /** Host sends everyone still connected back to the lobby with a clean slate. */
  playAgain(
    hostId: string,
    isConnected: (id: string) => boolean = () => true,
  ): string | null {
    if (hostId !== this.state.hostId) return 'Only host can restart'
    const { chat } = this.state
    const players = this.state.players
      .filter((p) => isConnected(p.id))
      .map((p) => createPlayer({ id: p.id, name: p.name }))
    this.reset()
    this.state.hostId = isConnected(hostId) ? hostId : (players[0]?.id ?? '')
    this.state.players = players
    this.state.chat = chat
    return null
  }

  private eliminatePlayer(player: PlayerState) {
    player.status = 'eliminated'
    player.eliminatedAtWave = this.state.wave
  }

  private handOverHost(departedId: string, isConnected: (id: string) => boolean) {
    if (this.state.hostId !== departedId) return
    const others = this.state.players.filter((p) => p.id !== departedId)
    // Prefer a connected player still in the match, then anyone connected, then roster order
    const next =
      others.find((p) => p.status === 'active' && isConnected(p.id)) ??
      others.find((p) => isConnected(p.id)) ??
      others[0]
    this.state.hostId = next?.id ?? ''
  }

  private applyBoard({ board, words }: DealtBoard) {
    this.recordMissedWords()
    this.state.board = board
    this.state.allPossibleWords = words
    this.state.boardWordsFound = []
    this.foundOnBoard = new Map(
      this.state.players.map((p) => [p.id, new Set<string>()]),
    )
  }

  /** Add the words nobody found on the current board to the match-long missed list. */
  private recordMissedWords() {
    const seen = new Set([
      ...this.state.players.flatMap((p) => p.wordsFound),
      ...this.state.missedWordsRecap,
    ])
    for (const word of this.state.allPossibleWords) {
      if (seen.has(word)) continue
      seen.add(word)
      this.state.missedWordsRecap.push(word)
    }
  }

  private archiveRound(eliminatedPlayerId: string | null) {
    if (!this.state.board) return
    const recap = buildRoundRecap({
      wave: this.state.wave,
      board: this.state.board,
      allPossibleWords: this.state.allPossibleWords,
      players: this.state.players,
      wordsByPlayerId: this.foundOnBoard,
      eliminatedPlayerId,
    })
    this.state.roundHistory = pushRoundRecap(this.state.roundHistory, recap)
  }

  private finish(winnerId: string | null, eliminatedPlayerId: string | null = null) {
    this.archiveRound(eliminatedPlayerId)
    this.state.phase = 'finished'
    this.state.winnerId = winnerId
    this.recordMissedWords()
    this.state.missedWordsRecap = sortLongestFirst(this.state.missedWordsRecap)
  }
}
