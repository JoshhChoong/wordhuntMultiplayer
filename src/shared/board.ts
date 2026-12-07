import { BOARD_SIZE, CELLS, copyBoard } from './grid'
import { solveBoard } from './solver'
import {
  MIN_BOARD_WORDS,
  MIN_SEVEN_LETTER_WORDS,
  type TileCoord,
} from './types'

/** A board together with every word that can be found on it */
export interface DealtBoard {
  board: string[][]
  words: string[]
}

/** Classic Boggle dice faces (Q is a plain letter tile, not Qu) */
const BOGGLE_DICE = [
  'AAEEGN',
  'ABBJOO',
  'ACHOPS',
  'AFFKPS',
  'AOOTTW',
  'CIMOTU',
  'DEILRX',
  'DELRVY',
  'DISTTY',
  'EEGHNW',
  'EEINSU',
  'EHRTVW',
  'EIOSST',
  'ELRTTY',
  'HIMNQU',
  'HLNNRZ',
]

const VOWELS = ['A', 'E', 'I', 'O', 'U']
const S_REPLACEMENTS = 'BCDFGHIJKLMNPRTUVWXYZ'

/** Target rate of boards with at least one S (high, but capped under 95%) */
export const BOARD_S_PROBABILITY = 0.9

/** The four overlapping 3×3 windows of the board */
const WINDOWS: TileCoord[][] = [0, 1].flatMap((r0) =>
  [0, 1].map((c0) =>
    CELLS.filter(([r, c]) => r >= r0 && r < r0 + 3 && c >= c0 && c < c0 + 3),
  ),
)

function pick<T>(items: ArrayLike<T>, rng: () => number = Math.random): T {
  return items[Math.floor(rng() * items.length)]
}

function shuffle<T>(items: T[]): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const isVowel = (cell: string) => VOWELS.includes(cell.toUpperCase())
const hasVowel = (board: string[][], cells: TileCoord[]) =>
  cells.some(([r, c]) => isVowel(board[r][c]))

/** Every overlapping 3×3 must contain a vowel, so there are no consonant islands. */
export function hasVowelInEvery3x3(board: string[][]): boolean {
  return WINDOWS.every((cells) => hasVowel(board, cells))
}

export function boardHasLetter(board: string[][], letter: string): boolean {
  return board.some((row) =>
    row.some((cell) => cell.toUpperCase() === letter.toUpperCase()),
  )
}

/** Replace one tile with `letter`, preferring consonants so vowel coverage stays intact. */
function injectLetter(board: string[][], letter: string): string[][] {
  const next = copyBoard(board)
  const consonants = CELLS.filter(([r, c]) => !isVowel(next[r][c]))
  const [r, c] = pick(consonants.length > 0 ? consonants : CELLS)
  next[r][c] = letter.toUpperCase()
  return next
}

/** Swap one S for another letter, keeping a vowel in every 3×3 when possible. */
function stripOneS(board: string[][]): string[][] {
  const slots = CELLS.filter(([r, c]) => board[r][c].toUpperCase() === 'S')
  if (slots.length === 0) return board
  for (const [r, c] of slots) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const next = copyBoard(board)
      next[r][c] = pick(S_REPLACEMENTS)
      if (hasVowelInEvery3x3(next)) return next
    }
  }
  // Last resort: an E always satisfies the vowel rule
  const [r, c] = slots[0]
  const next = copyBoard(board)
  next[r][c] = 'E'
  return next
}

/** Put a vowel into every 3×3 that lacks one. */
function ensureVowelsInEvery3x3(
  board: string[][],
  rng: () => number,
): string[][] {
  const next = copyBoard(board)
  for (let guard = 0; guard < 16 && !hasVowelInEvery3x3(next); guard++) {
    for (const cells of WINDOWS) {
      if (hasVowel(next, cells)) continue
      const [r, c] = pick(cells, rng)
      next[r][c] = pick(VOWELS, rng)
    }
  }
  return next
}

/**
 * Make a raw deal friendlier to play:
 * - every 3×3 has a vowel
 * - about BOARD_S_PROBABILITY of boards have an S, the rest have none
 *   (pass `forceS` to decide that instead of rolling for it)
 */
export function applyBoardFriendliness(
  board: string[][],
  rng: () => number = Math.random,
  forceS?: boolean,
): string[][] {
  let next = ensureVowelsInEvery3x3(board, rng)

  const wantS = forceS ?? rng() < BOARD_S_PROBABILITY
  const hasS = boardHasLetter(next, 'S')
  if (wantS && !hasS) {
    next = ensureVowelsInEvery3x3(injectLetter(next, 'S'), rng)
    // The vowel fix can overwrite the only S in a rare edge case, so add it again
    if (!boardHasLetter(next, 'S')) {
      next = ensureVowelsInEvery3x3(injectLetter(next, 'S'), rng)
    }
  } else if (!wantS && hasS) {
    for (let guard = 0; boardHasLetter(next, 'S') && guard < 8; guard++) {
      next = stripOneS(next)
    }
    next = ensureVowelsInEvery3x3(next, rng)
  }

  return next
}

/**
 * Deal a random board from the dice, then apply the friendliness rules.
 * `forceS` decides whether the board has an S instead of rolling for it.
 */
export function dealBoard(forceS?: boolean): string[][] {
  const dice = shuffle(BOGGLE_DICE)
  const board = Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (_, c) => pick(dice[r * BOARD_SIZE + c])),
  )
  return applyBoardFriendliness(board, Math.random, forceS)
}

/**
 * Deal until a board has at least `minWords` words, MIN_SEVEN_LETTER_WORDS of
 * them exactly seven letters long, else settle for the closest attempt.
 *
 * About 4 deals in 10 qualify, so this takes under a millisecond on average and
 * running out of attempts is not a practical concern.
 */
export function generateValidBoard(
  minWords = MIN_BOARD_WORDS,
  maxAttempts = 400,
): DealtBoard {
  // Rolled once per board: boards with an S qualify about twice as often, so
  // rolling on every deal would push the share of S boards past the target.
  const withS = Math.random() < BOARD_S_PROBABILITY

  let best: DealtBoard | null = null
  let bestSevens = 0
  for (let i = 0; i < maxAttempts; i++) {
    const board = dealBoard(withS)
    const words = solveBoard(board)
    // Capped, so the fallback ranks on word count once there are enough sevens
    const sevens = Math.min(
      words.filter((w) => w.length === 7).length,
      MIN_SEVEN_LETTER_WORDS,
    )
    if (
      !best ||
      sevens > bestSevens ||
      (sevens === bestSevens && words.length > best.words.length)
    ) {
      best = { board, words }
      bestSevens = sevens
    }
    if (sevens >= MIN_SEVEN_LETTER_WORDS && words.length >= minWords) {
      return { board, words }
    }
  }
  return best ?? { board: dealBoard(withS), words: [] }
}
