import { describe, expect, it } from 'vitest'
import { findWordPath, validatePath } from './solver'

/** Board with CAT / CATS / CARE along easy paths */
const BOARD: string[][] = [
  ['C', 'A', 'T', 'S'],
  ['A', 'R', 'E', 'X'],
  ['T', 'O', 'N', 'Y'],
  ['S', 'X', 'Y', 'Z'],
]

describe('findWordPath', () => {
  it('finds a valid path for CAT', () => {
    const path = findWordPath(BOARD, 'cat')
    expect(path).not.toBeNull()
    expect(validatePath(BOARD, 'cat', path!)).toBe(true)
  })

  it('finds a valid path for CARE', () => {
    const path = findWordPath(BOARD, 'care')
    expect(path).not.toBeNull()
    expect(validatePath(BOARD, 'care', path!)).toBe(true)
  })

  it('finds a valid path for CATS', () => {
    const path = findWordPath(BOARD, 'cats')
    expect(path).toEqual([
      [0, 0],
      [0, 1],
      [0, 2],
      [0, 3],
    ])
    expect(validatePath(BOARD, 'cats', path!)).toBe(true)
  })

  it('returns null when the word is not on the board', () => {
    expect(findWordPath(BOARD, 'dog')).toBeNull()
    expect(findWordPath(BOARD, 'zzzz')).toBeNull()
  })

  it('returns null for words shorter than 3 letters', () => {
    expect(findWordPath(BOARD, 'ca')).toBeNull()
    expect(findWordPath(BOARD, '')).toBeNull()
  })

  it('handles Q tiles spelling a single q', () => {
    const qBoard: string[][] = [
      ['Q', 'A', 'T', 'S'],
      ['U', 'I', 'E', 'X'],
      ['T', 'O', 'N', 'Y'],
      ['S', 'A', 'Y', 'E'],
    ]
    const path = findWordPath(qBoard, 'qat')
    expect(path).not.toBeNull()
    expect(validatePath(qBoard, 'qat', path!)).toBe(true)
  })
})
