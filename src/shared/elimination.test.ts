import { describe, expect, it } from 'vitest'
import {
  compareForElimination,
  createPlayer,
  pickEliminationVictim,
  shouldRefreshBoard,
} from './elimination'

describe('pickEliminationVictim', () => {
  it('eliminates lowest score', () => {
    const players = [
      createPlayer({ id: 'a', name: 'A', score: 500 }),
      createPlayer({ id: 'b', name: 'B', score: 100 }),
      createPlayer({ id: 'c', name: 'C', score: 800 }),
    ]
    expect(pickEliminationVictim(players)?.id).toBe('b')
  })

  it('tie-break: fewest words found', () => {
    const players = [
      createPlayer({
        id: 'a',
        name: 'A',
        score: 400,
        wordsFound: ['cat', 'dog'],
      }),
      createPlayer({
        id: 'b',
        name: 'B',
        score: 400,
        wordsFound: ['tree'],
      }),
    ]
    expect(pickEliminationVictim(players)?.id).toBe('b')
  })

  it('tie-break: shortest longest word', () => {
    const players = [
      createPlayer({
        id: 'a',
        name: 'A',
        score: 400,
        wordsFound: ['cats'],
        longestWord: 'cats',
      }),
      createPlayer({
        id: 'b',
        name: 'B',
        score: 400,
        wordsFound: ['door'],
        longestWord: 'door',
      }),
      createPlayer({
        id: 'c',
        name: 'C',
        score: 400,
        wordsFound: ['hi'],
        longestWord: 'hi',
      }),
    ]
    // a & b both length 4; c has length 2 → c eliminated
    expect(pickEliminationVictim(players)?.id).toBe('c')
  })

  it('tie-break: latest score timestamp loses', () => {
    const players = [
      createPlayer({
        id: 'early',
        name: 'Early',
        score: 100,
        wordsFound: ['cat'],
        longestWord: 'cat',
        lastScoreAt: 1_000,
      }),
      createPlayer({
        id: 'late',
        name: 'Late',
        score: 100,
        wordsFound: ['dog'],
        longestWord: 'dog',
        lastScoreAt: 9_000,
      }),
    ]
    expect(pickEliminationVictim(players)?.id).toBe('late')
  })

  it('ignores already-eliminated players', () => {
    const players = [
      createPlayer({ id: 'gone', name: 'Gone', score: 0, status: 'eliminated' }),
      createPlayer({ id: 'low', name: 'Low', score: 50 }),
      createPlayer({ id: 'high', name: 'High', score: 900 }),
    ]
    expect(pickEliminationVictim(players)?.id).toBe('low')
  })

  it('returns the sole active player when only one remains', () => {
    const players = [
      createPlayer({ id: 'gone', name: 'Gone', status: 'eliminated' }),
      createPlayer({ id: 'champ', name: 'Champ', score: 100 }),
    ]
    expect(pickEliminationVictim(players)?.id).toBe('champ')
  })

  it('returns null when nobody is active', () => {
    expect(pickEliminationVictim([])).toBeNull()
    expect(
      pickEliminationVictim([
        createPlayer({ id: 'x', name: 'X', status: 'eliminated' }),
      ]),
    ).toBeNull()
  })
})

describe('compareForElimination stability across chained ties', () => {
  it('applies all four criteria in order', () => {
    const worse = createPlayer({
      id: 'worse',
      name: 'Worse',
      score: 200,
      wordsFound: ['ab'],
      longestWord: 'ab',
      lastScoreAt: 50,
    })
    const better = createPlayer({
      id: 'better',
      name: 'Better',
      score: 200,
      wordsFound: ['ab', 'cd'],
      longestWord: 'abcd',
      lastScoreAt: 10,
    })
    expect(compareForElimination(worse, better)).toBeLessThan(0)
  })
})

describe('shouldRefreshBoard', () => {
  it('forces refresh when asked', () => {
    expect(shouldRefreshBoard(1, 2, true)).toBe(true)
  })

  it('never refreshes when every=0', () => {
    expect(shouldRefreshBoard(5, 0, false)).toBe(false)
  })

  it('refreshes every wave when every=1', () => {
    expect(shouldRefreshBoard(1, 1, false)).toBe(false)
    expect(shouldRefreshBoard(2, 1, false)).toBe(true)
    expect(shouldRefreshBoard(3, 1, false)).toBe(true)
  })

  it('refreshes every 2 waves (wave 2, 4, …)', () => {
    expect(shouldRefreshBoard(1, 2, false)).toBe(false)
    expect(shouldRefreshBoard(2, 2, false)).toBe(true)
    expect(shouldRefreshBoard(3, 2, false)).toBe(false)
    expect(shouldRefreshBoard(4, 2, false)).toBe(true)
    expect(shouldRefreshBoard(5, 2, false)).toBe(false)
  })
})
