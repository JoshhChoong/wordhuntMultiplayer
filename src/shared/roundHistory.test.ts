import { describe, expect, it } from 'vitest'
import {
  buildRoundRecap,
  findRoundForWord,
  pushRoundRecap,
} from './roundHistory'
import type { RoundRecap } from './types'

const BOARD_A: string[][] = [
  ['C', 'A', 'T', 'S'],
  ['A', 'R', 'E', 'X'],
  ['T', 'O', 'N', 'Y'],
  ['S', 'X', 'Y', 'Z'],
]

const BOARD_B: string[][] = [
  ['D', 'O', 'G', 'S'],
  ['A', 'B', 'C', 'D'],
  ['E', 'F', 'G', 'H'],
  ['I', 'J', 'K', 'L'],
]

describe('buildRoundRecap', () => {
  it('snapshots board, per-player words, and missed words', () => {
    const wordsByPlayerId = new Map<string, string[]>([
      ['p1', ['cat', 'care']],
      ['p2', []],
    ])
    const recap = buildRoundRecap({
      wave: 1,
      board: BOARD_A,
      allPossibleWords: ['cat', 'care', 'ton', 'tony'],
      players: [
        { id: 'p1', name: 'Alice' },
        { id: 'p2', name: 'Bob' },
      ],
      wordsByPlayerId,
      eliminatedPlayerId: 'p2',
    })

    expect(recap.wave).toBe(1)
    expect(recap.board).toEqual(BOARD_A)
    expect(recap.board).not.toBe(BOARD_A)
    expect(recap.eliminatedPlayerId).toBe('p2')
    expect(recap.playerWords[0]).toEqual({
      playerId: 'p1',
      name: 'Alice',
      words: ['care', 'cat'],
    })
    expect(recap.missedWords).toEqual(['tony', 'ton'])
  })
})

describe('pushRoundRecap', () => {
  it('skips duplicate waves', () => {
    const first: RoundRecap = {
      wave: 1,
      board: BOARD_A,
      playerWords: [],
      missedWords: [],
      eliminatedPlayerId: null,
    }
    const dup: RoundRecap = { ...first, missedWords: ['x'] }
    const next = pushRoundRecap([first], dup)
    expect(next).toHaveLength(1)
    expect(next[0].missedWords).toEqual([])
  })
})

describe('findRoundForWord', () => {
  it('returns the round whose board contains the word', () => {
    const history: RoundRecap[] = [
      {
        wave: 1,
        board: BOARD_A,
        playerWords: [
          { playerId: 'p1', name: 'A', words: ['cat'] },
        ],
        missedWords: ['care'],
        eliminatedPlayerId: 'p2',
      },
      {
        wave: 2,
        board: BOARD_B,
        playerWords: [
          { playerId: 'p1', name: 'A', words: ['dog'] },
        ],
        missedWords: [],
        eliminatedPlayerId: null,
      },
    ]

    const hasPath = (board: string[][], word: string) => {
      if (word === 'cat' || word === 'care') return board === BOARD_A
      if (word === 'dog') return board === BOARD_B
      return false
    }

    expect(findRoundForWord(history, 'dog', hasPath)?.wave).toBe(2)
    expect(findRoundForWord(history, 'care', hasPath)?.wave).toBe(1)
    expect(findRoundForWord(history, 'zzz', hasPath)).toBeNull()
  })
})
