import type { DealtBoard } from '../shared/board'
import {
  DAILY_PLAYER_ID,
  dailyDateKey,
  generateDailyBoard,
} from '../shared/dailyChallenge'
import { createPlayer } from '../shared/elimination'
import { copyBoard } from '../shared/grid'
import { emptyRoom } from '../shared/matchEngine'
import { buildRoundRecap } from '../shared/roundHistory'
import { scoreWord } from '../shared/scoring'
import { validatePath } from '../shared/solver'
import {
  COUNTDOWN_MS,
  DAILY_WAVE_DURATION_MS,
  type RoomState,
  type TileCoord,
} from '../shared/types'
import { normalizeWord, sortLongestFirst } from '../shared/words'
import type { BoardSnapshot } from '../lib/matchRecap'
import type { StoredDailyResult } from '../lib/dailyStorage'

export type DailyScreen = 'dailyLobby' | 'match' | 'dailyStats'

/** Lobby shell for today's board (no other players). */
export function dailyLobbyState(name: string): RoomState {
  const player = createPlayer({ id: DAILY_PLAYER_ID, name })
  return {
    ...emptyRoom('DAILY'),
    hostId: DAILY_PLAYER_ID,
    phase: 'lobby',
    players: [player],
  }
}

export function restoreDailyFinishedState(
  result: StoredDailyResult,
): { state: RoomState; boardSnapshots: BoardSnapshot[] } {
  const player = createPlayer({
    id: DAILY_PLAYER_ID,
    name: result.name,
    score: result.score,
    wordsFound: result.wordsFound,
    longestWord: result.longestWord,
    status: 'active',
  })
  const recap = buildRoundRecap({
    wave: 1,
    board: result.board,
    allPossibleWords: result.allPossibleWords,
    players: [player],
    wordsByPlayerId: new Map([[DAILY_PLAYER_ID, result.wordsFound]]),
    eliminatedPlayerId: null,
  })
  const state: RoomState = {
    ...emptyRoom('DAILY'),
    hostId: DAILY_PLAYER_ID,
    phase: 'finished',
    players: [player],
    board: copyBoard(result.board),
    wave: 1,
    winnerId: DAILY_PLAYER_ID,
    allPossibleWords: result.allPossibleWords,
    missedWordsRecap: result.missedWords,
    boardWordsFound: result.wordsFound,
    roundHistory: [recap],
  }
  return {
    state,
    boardSnapshots: [{ wave: 1, board: copyBoard(result.board) }],
  }
}

export function beginDailyCountdown(
  state: RoomState,
  dealt: DealtBoard,
): RoomState {
  const players = state.players.map((p) =>
    createPlayer({ id: p.id, name: p.name }),
  )
  return {
    ...state,
    phase: 'countdown',
    players,
    countdownEndsAt: Date.now() + COUNTDOWN_MS,
    wave: 0,
    waveEndsAt: 0,
    winnerId: null,
    board: null,
    boardWordsFound: [],
    allPossibleWords: dealt.words,
    missedWordsRecap: [],
    roundHistory: [],
  }
}

export function beginDailyPlaying(state: RoomState, dealt: DealtBoard): RoomState {
  return {
    ...state,
    phase: 'playing',
    board: copyBoard(dealt.board),
    allPossibleWords: dealt.words,
    boardWordsFound: [],
    wave: 1,
    waveEndsAt: Date.now() + DAILY_WAVE_DURATION_MS,
    countdownEndsAt: 0,
  }
}

export function finishDailyMatch(state: RoomState): {
  state: RoomState
  result: StoredDailyResult
} {
  const you = state.players[0]
  const wordsFound = you?.wordsFound ?? []
  const found = new Set(wordsFound)
  const missedWords = sortLongestFirst(
    state.allPossibleWords.filter((w) => !found.has(w)),
  )
  const board = state.board ? copyBoard(state.board) : []
  const recap = buildRoundRecap({
    wave: 1,
    board,
    allPossibleWords: state.allPossibleWords,
    players: state.players,
    wordsByPlayerId: new Map([[DAILY_PLAYER_ID, wordsFound]]),
    eliminatedPlayerId: null,
  })
  const next: RoomState = {
    ...state,
    phase: 'finished',
    winnerId: DAILY_PLAYER_ID,
    missedWordsRecap: missedWords,
    roundHistory: [recap],
    waveEndsAt: 0,
  }
  return {
    state: next,
    result: {
      // Caller should pass the Eastern day this board was dealt for
      date: dailyDateKey(),
      score: you?.score ?? 0,
      name: you?.name ?? 'You',
      wordsFound: [...wordsFound],
      longestWord: you?.longestWord ?? '',
      board,
      allPossibleWords: [...state.allPossibleWords],
      missedWords,
      finishedAt: Date.now(),
    },
  }
}

/** Finish a run and stamp it with an explicit Eastern day key. */
export function finishDailyMatchForDate(
  state: RoomState,
  date: string,
): ReturnType<typeof finishDailyMatch> {
  const finished = finishDailyMatch(state)
  return {
    state: finished.state,
    result: { ...finished.result, date },
  }
}

export function applyDailyWord(
  state: RoomState,
  word: string,
  path: TileCoord[],
  dictHas: (w: string) => boolean | null,
): {
  state: RoomState
  ok: boolean
  word: string
  points?: number
  reason?: string
} {
  if (state.phase !== 'playing' || !state.board) {
    return { state, ok: false, word, reason: 'Not playing' }
  }
  const player = state.players.find((p) => p.id === DAILY_PLAYER_ID)
  if (!player) return { state, ok: false, word, reason: 'Not playing' }

  const normalized = normalizeWord(word)
  if (normalized.length < 3) {
    return { state, ok: false, word: normalized, reason: 'Too short' }
  }
  if (!validatePath(state.board, normalized, path)) {
    return { state, ok: false, word: normalized, reason: 'Invalid path' }
  }
  const playable = dictHas(normalized)
  const onBoard = state.allPossibleWords.includes(normalized)
  // Prefer the pre-solved board list; fall back to the live word bank if needed
  if (playable === false || (state.allPossibleWords.length > 0 && !onBoard)) {
    return { state, ok: false, word: normalized, reason: 'Not a word' }
  }
  if (playable === null && !onBoard) {
    return { state, ok: false, word: normalized, reason: 'Not a word' }
  }
  if (player.wordsFound.includes(normalized)) {
    return { state, ok: false, word: normalized, reason: 'Already found' }
  }

  const points = scoreWord(normalized)
  const players = state.players.map((p) =>
    p.id !== DAILY_PLAYER_ID
      ? p
      : {
          ...p,
          wordsFound: [...p.wordsFound, normalized],
          score: p.score + points,
          lastScoreAt: Date.now(),
          longestWord:
            normalized.length > p.longestWord.length
              ? normalized
              : p.longestWord,
        },
  )
  return {
    state: {
      ...state,
      players,
      boardWordsFound: state.boardWordsFound.includes(normalized)
        ? state.boardWordsFound
        : [...state.boardWordsFound, normalized],
    },
    ok: true,
    word: normalized,
    points,
  }
}

export function ensureDailyBoard(date = dailyDateKey()): DealtBoard {
  return generateDailyBoard(date)
}
