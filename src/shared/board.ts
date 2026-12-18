import { BOARD_SIZE, CELLS, copyBoard } from './grid'
import { solveBoard } from './solver'
import {
  MIN_BOARD_WORDS,
  MIN_SEVEN_LETTER_WORDS,
  MIN_SIX_LETTER_WORDS,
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

function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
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
function injectLetter(
  board: string[][],
  letter: string,
  rng: () => number = Math.random,
): string[][] {
  const next = copyBoard(board)
  const consonants = CELLS.filter(([r, c]) => !isVowel(next[r][c]))
  const [r, c] = pick(consonants.length > 0 ? consonants : CELLS, rng)
  next[r][c] = letter.toUpperCase()
  return next
}

/** Swap one S for another letter, keeping a vowel in every 3×3 when possible. */
function stripOneS(
  board: string[][],
  rng: () => number = Math.random,
): string[][] {
  const slots = CELLS.filter(([r, c]) => board[r][c].toUpperCase() === 'S')
  if (slots.length === 0) return board
  for (const [r, c] of slots) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const next = copyBoard(board)
      next[r][c] = pick(S_REPLACEMENTS, rng)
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
    next = ensureVowelsInEvery3x3(injectLetter(next, 'S', rng), rng)
    // The vowel fix can overwrite the only S in a rare edge case, so add it again
    if (!boardHasLetter(next, 'S')) {
      next = ensureVowelsInEvery3x3(injectLetter(next, 'S', rng), rng)
    }
  } else if (!wantS && hasS) {
    for (let guard = 0; boardHasLetter(next, 'S') && guard < 8; guard++) {
      next = stripOneS(next, rng)
    }
    next = ensureVowelsInEvery3x3(next, rng)
  }

  return next
}

/**
 * Deal a random board from the dice, then apply the friendliness rules.
 * `forceS` decides whether the board has an S instead of rolling for it.
 */
export function dealBoard(
  forceS?: boolean,
  rng: () => number = Math.random,
): string[][] {
  const dice = shuffle(BOGGLE_DICE, rng)
  const board = Array.from({ length: BOARD_SIZE }, (_, r) =>
    Array.from({ length: BOARD_SIZE }, (_, c) =>
      pick(dice[r * BOARD_SIZE + c], rng),
    ),
  )
  return applyBoardFriendliness(board, rng, forceS)
}

/**
 * Deal until a board has at least `minWords` words, MIN_SIX_LETTER_WORDS
 * six-letter (dark green) words, and MIN_SEVEN_LETTER_WORDS 7+-letter (cyan)
 * words, else settle for the closest attempt.
 *
 * Pass `rng` for a deterministic board (daily challenge).
 */
export function generateValidBoard(
  minWords = MIN_BOARD_WORDS,
  maxAttempts = 400,
  rng: () => number = Math.random,
): DealtBoard {
  // Rolled once per board: boards with an S qualify about twice as often, so
  // rolling on every deal would push the share of S boards past the target.
  const withS = rng() < BOARD_S_PROBABILITY

  let best: DealtBoard | null = null
  let bestCyans = 0
  let bestSixes = 0
  for (let i = 0; i < maxAttempts; i++) {
    const board = dealBoard(withS, rng)
    const words = solveBoard(board)
    // Capped, so the fallback ranks on the next constraint once a minimum is met
    const cyans = Math.min(
      words.filter((w) => w.length >= 7).length,
      MIN_SEVEN_LETTER_WORDS,
    )
    const sixes = Math.min(
      words.filter((w) => w.length === 6).length,
      MIN_SIX_LETTER_WORDS,
    )
    if (
      !best ||
      cyans > bestCyans ||
      (cyans === bestCyans && sixes > bestSixes) ||
      (cyans === bestCyans &&
        sixes === bestSixes &&
        words.length > best.words.length)
    ) {
      best = { board, words }
      bestCyans = cyans
      bestSixes = sixes
    }
    if (
      cyans >= MIN_SEVEN_LETTER_WORDS &&
      sixes >= MIN_SIX_LETTER_WORDS &&
      words.length >= minWords
    ) {
      return { board, words }
    }
  }
  return best ?? { board: dealBoard(withS, rng), words: [] }
}
