/** Tile coordinate on the 4x4 board */
export type TileCoord = [row: number, col: number]

export type PlayerStatus = 'active' | 'eliminated'

export type MatchPhase = 'lobby' | 'countdown' | 'playing' | 'finished'

export interface PlayerState {
  id: string
  name: string
  score: number
  wordsFound: string[]
  longestWord: string
  lastScoreAt: number
  status: PlayerStatus
  eliminatedAtWave?: number
}

export interface ChatMessage {
  id: string
  playerId: string
  name: string
  text: string
  at: number
}

/** Per-player words found on a single board/wave */
export interface RoundPlayerWords {
  playerId: string
  name: string
  words: string[]
}

/** Snapshot of one elimination wave for post-game round preview */
export interface RoundRecap {
  wave: number
  board: string[][]
  playerWords: RoundPlayerWords[]
  missedWords: string[]
  eliminatedPlayerId: string | null
}

export interface RoomState {
  code: string
  hostId: string
  phase: MatchPhase
  players: PlayerState[]
  board: string[][] | null
  wave: number
  waveEndsAt: number
  countdownEndsAt: number
  /** Words found by anyone on the current board (for duplicate prevention per-player still applies) */
  boardWordsFound: string[]
  /** All valid words on the current board (sent at end for solver recap) */
  allPossibleWords: string[]
  winnerId: string | null
  /** Accumulated missed words across boards for final recap */
  missedWordsRecap: string[]
  /** Per-wave board + word summaries (revealed when finished) */
  roundHistory: RoundRecap[]
  /** Recent lobby chat (also kept during match for continuity) */
  chat: ChatMessage[]
  /**
   * Players who voted ready to start (lobby) or play again (results).
   * Match starts when every connected player is listed.
   */
  readyPlayerIds: string[]
  /**
   * Players who left the results screen for the lobby while others may still
   * be viewing the end screen (`phase` stays `finished` until everyone returns
   * or a rematch starts).
   */
  lobbyPlayerIds: string[]
}

/** Max players that can join a single room */
export const MAX_PLAYERS = 5

/** Client → Server */
export type ClientMessage =
  | {
      type: 'JOIN'
      name: string
      /** create = allow empty room; join = require an existing lobby/match */
      intent?: 'create' | 'join'
    }
  | { type: 'START_MATCH' }
  /** Lobby ready vote — when every connected player is ready, the match starts */
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'SUBMIT_WORD'; word: string; path: TileCoord[] }
  /** Results: return to lobby and vote to play again */
  | { type: 'PLAY_AGAIN' }
  /** Results: return to lobby without voting to play again */
  | { type: 'RETURN_TO_LOBBY' }
  | { type: 'CHAT'; text: string }
  | { type: 'KICK'; playerId: string }
  /** Explicit leave — don't rely only on websocket close (tab close / Leave button) */
  | { type: 'LEAVE' }

/** Server → Client */
export type ServerMessage =
  | {
      type: 'STATE_UPDATE'
      state: RoomState
      yourId: string
      /** Server Date.now() at send — clients sync wave timer against this */
      serverNow: number
    }
  | {
      type: 'WORD_RESULT'
      ok: boolean
      word: string
      points?: number
      reason?: string
    }
  | {
      type: 'SCORE_POP'
      playerId: string
      /** Omitted live so opponents don't see the word mid-match */
      word?: string
      points: number
      wordLen: number
    }
  | { type: 'CHAT'; message: ChatMessage }
  | { type: 'ROOM_CLOSED'; reason: string }
  | { type: 'KICKED'; reason: string }
  | { type: 'ERROR'; message: string }

/** Close idle lobbies / post-match rooms after this much inactivity */
export const LOBBY_IDLE_MS = 5 * 60_000

export interface ScorePop {
  id: string
  playerId: string
  word?: string
  points: number
  wordLen: number
  at: number
}

/** Battle royale wave length */
export const WAVE_DURATION_MS = 60_000
/** Solo daily challenge board length */
export const DAILY_WAVE_DURATION_MS = 60_000
export const COUNTDOWN_MS = 3_000
export const MIN_BOARD_WORDS = 40
/** Every board holds at least this many dark green (6-letter) words */
export const MIN_SIX_LETTER_WORDS = 5
/** Every board holds at least this many cyan (7+-letter) words */
export const MIN_SEVEN_LETTER_WORDS = 3
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ' // excludes I, O, L
