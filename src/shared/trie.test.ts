import { describe, expect, it } from 'vitest'
import {
  applyBoardFriendliness,
  boardHasLetter,
  dealBoard,
  generateValidBoard,
  hasVowelInEvery3x3,
  BOARD_S_PROBABILITY,
} from './board'
import { createRoomCode } from './roomCode'
import { findWordPath, solveBoard, validatePath } from './solver'
import { Trie } from './trie'
import {
  MIN_BOARD_WORDS,
  MIN_SEVEN_LETTER_WORDS,
  MIN_SIX_LETTER_WORDS,
  ROOM_CODE_ALPHABET,
} from './types'

/** Tiny fixture board:
 *  C A T S
 *  A R E X
 *  T O N Y
 *  S X Y Z
 */
const BOARD: string[][] = [
  ['C', 'A', 'T', 'S'],
  ['A', 'R', 'E', 'X'],
  ['T', 'O', 'N', 'Y'],
  ['S', 'X', 'Y', 'Z'],
]

const Q_BOARD: string[][] = [
  ['Q', 'A', 'T', 'S'],
  ['U', 'I', 'E', 'X'],
  ['T', 'O', 'N', 'Y'],
  ['S', 'A', 'Y', 'E'],
]

describe('validatePath', () => {
  it('accepts a valid adjacent path spelling CAT', () => {
    expect(
      validatePath(BOARD, 'cat', [
        [0, 0],
        [0, 1],
        [0, 2],
      ]),
    ).toBe(true)
  })

  it('rejects non-adjacent jumps', () => {
    expect(
      validatePath(BOARD, 'cay', [
        [0, 0],
        [0, 1],
        [2, 3],
      ]),
    ).toBe(false)
  })

  it('rejects tile reuse', () => {
    expect(
      validatePath(BOARD, 'cac', [
        [0, 0],
        [0, 1],
        [0, 0],
      ]),
    ).toBe(false)
  })

  it('rejects paths shorter than 3 tiles', () => {
    expect(validatePath(BOARD, 'ca', [[0, 0], [0, 1]])).toBe(false)
  })

  it('rejects mismatch between path letters and claimed word', () => {
    expect(
      validatePath(BOARD, 'dog', [
        [0, 0],
        [0, 1],
        [0, 2],
      ]),
    ).toBe(false)
  })

  it('treats Q as a single letter tile', () => {
    expect(
      validatePath(Q_BOARD, 'qui', [
        [0, 0],
        [1, 0],
        [1, 1],
      ]),
    ).toBe(true)
  })

  it('rejects out-of-bounds coordinates', () => {
    expect(
      validatePath(BOARD, 'cat', [
        [0, 0],
        [0, 1],
        [4, 0],
      ]),
    ).toBe(false)
  })
})

describe('findWordPath (post-game preview)', () => {
  it('returns a path that validatePath accepts', () => {
    const path = findWordPath(BOARD, 'care')
    expect(path).not.toBeNull()
    expect(validatePath(BOARD, 'care', path!)).toBe(true)
  })
})

describe('Trie + solveBoard', () => {
  it('finds dictionary words on a fixed board', () => {
    const trie = new Trie()
    for (const w of ['cat', 'cats', 'car', 'care', 'ton', 'tony', 'zzz']) {
      trie.insert(w)
    }
    const found = solveBoard(BOARD, trie)
    expect(found).toContain('cat')
    expect(found).toContain('cats')
    expect(found).toContain('car')
    expect(found).toContain('care')
    expect(found).toContain('ton')
    expect(found).toContain('tony')
    expect(found).not.toContain('zzz')
  })

  it('solves Q words as single-letter tiles', () => {
    const trie = new Trie()
    trie.insert('qui')
    trie.insert('quat')
    const found = solveBoard(Q_BOARD, trie)
    expect(found).toContain('qui')
  })
})

describe('board friendliness', () => {
  it('rejects consonant-only 3x3 islands', () => {
    const island: string[][] = [
      ['B', 'C', 'D', 'A'],
      ['F', 'G', 'H', 'E'],
      ['J', 'K', 'L', 'I'],
      ['A', 'E', 'I', 'O'],
    ]
    expect(hasVowelInEvery3x3(island)).toBe(false)
  })

  it('accepts boards with a vowel in every 3x3', () => {
    expect(hasVowelInEvery3x3(BOARD)).toBe(true)
  })

  it('repairs consonant islands', () => {
    const island: string[][] = [
      ['B', 'C', 'D', 'F'],
      ['G', 'H', 'J', 'K'],
      ['L', 'M', 'N', 'P'],
      ['R', 'S', 'T', 'V'],
    ]
    const fixed = applyBoardFriendliness(island, () => 0.5)
    expect(hasVowelInEvery3x3(fixed)).toBe(true)
  })

  it('dealBoard never emits Qu tiles and keeps vowel coverage', () => {
    for (let i = 0; i < 40; i++) {
      const board = dealBoard()
      expect(hasVowelInEvery3x3(board)).toBe(true)
      for (const row of board) {
        for (const cell of row) {
          expect(cell).not.toBe('Qu')
        }
      }
    }
  })

  it('keeps S rate high but under 95%', () => {
    expect(BOARD_S_PROBABILITY).toBeLessThanOrEqual(0.95)
    expect(BOARD_S_PROBABILITY).toBeGreaterThanOrEqual(0.7)
    let withS = 0
    const n = 300
    for (let i = 0; i < n; i++) {
      if (boardHasLetter(dealBoard(), 'S')) withS++
    }
    const rate = withS / n
    expect(rate).toBeGreaterThan(0.7)
    expect(rate).toBeLessThanOrEqual(0.95)
  })

  it('dealBoard can be told whether to include an S', () => {
    for (let i = 0; i < 100; i++) {
      const withS = dealBoard(true)
      const withoutS = dealBoard(false)
      expect(boardHasLetter(withS, 'S')).toBe(true)
      expect(boardHasLetter(withoutS, 'S')).toBe(false)
      expect(hasVowelInEvery3x3(withS)).toBe(true)
      expect(hasVowelInEvery3x3(withoutS)).toBe(true)
    }
  })

  it('generateValidBoard deals at least three cyan (7+) and five dark green (6) words', () => {
    for (let i = 0; i < 200; i++) {
      const { board, words } = generateValidBoard()
      const cyans = words.filter((w) => w.length >= 7)
      const sixes = words.filter((w) => w.length === 6)
      expect(cyans.length).toBeGreaterThanOrEqual(MIN_SEVEN_LETTER_WORDS)
      expect(sixes.length).toBeGreaterThanOrEqual(MIN_SIX_LETTER_WORDS)
      expect(words.length).toBeGreaterThanOrEqual(MIN_BOARD_WORDS)
      expect(words).toEqual(solveBoard(board))
      for (const word of cyans) {
        expect(findWordPath(board, word), word).not.toBeNull()
      }
      for (const word of sixes) {
        expect(findWordPath(board, word), word).not.toBeNull()
      }
    }
  })

  it('generateValidBoard stays friendly', () => {
    const { board } = generateValidBoard(10, 20)
    expect(hasVowelInEvery3x3(board)).toBe(true)
    for (const row of board) {
      for (const cell of row) {
        expect(cell).not.toBe('Qu')
      }
    }
  })
})

describe('createRoomCode', () => {
  it('produces 4-letter codes without I, O, L', () => {
    for (let i = 0; i < 50; i++) {
      const code = createRoomCode()
      expect(code).toHaveLength(4)
      expect(code).toMatch(/^[A-Z]{4}$/)
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch)
        expect(['I', 'O', 'L']).not.toContain(ch)
      }
    }
  })
})
