import { describe, expect, it } from 'vitest'
import {
  Trie,
  createRoomCode,
  solveBoard,
  validatePath,
} from './trie'
import { ROOM_CODE_ALPHABET } from './types'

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

const QU_BOARD: string[][] = [
  ['Qu', 'E', 'E', 'N'],
  ['A', 'B', 'C', 'D'],
  ['E', 'F', 'G', 'H'],
  ['I', 'J', 'K', 'L'],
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

  it('handles Qu as two letters on one tile', () => {
    expect(
      validatePath(QU_BOARD, 'queen', [
        [0, 0],
        [0, 1],
        [0, 2],
        [0, 3],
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

  it('solves Qu words', () => {
    const trie = new Trie()
    trie.insert('queen')
    trie.insert('que')
    const found = solveBoard(QU_BOARD, trie)
    expect(found).toContain('queen')
    expect(found).toContain('que')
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
