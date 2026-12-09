import { describe, expect, it } from 'vitest'
import {
  bucketsFromCounts,
  countWordsByShareTier,
  dailyDateKey,
  dailyShareMessage,
  generateDailyBoard,
  isCurrentDailyResult,
  isDailyChallengePath,
  ensurePlayerInDailyStats,
  highScoreOf,
  medianScore,
  rankForScore,
  scoreBucketMin,
} from './dailyChallenge'

describe('daily challenge', () => {
  it('rolls the day key at Eastern midnight (EST and EDT)', () => {
    // EST (UTC-5): 04:59Z is still the previous evening in New York
    expect(dailyDateKey(new Date('2026-12-09T04:59:00.000Z'))).toBe('2026-12-08')
    expect(dailyDateKey(new Date('2026-12-09T05:00:00.000Z'))).toBe('2026-12-09')
    // EDT (UTC-4)
    expect(dailyDateKey(new Date('2026-07-09T03:59:00.000Z'))).toBe('2026-07-08')
    expect(dailyDateKey(new Date('2026-07-09T04:00:00.000Z'))).toBe('2026-07-09')
  })

  it('rejects a saved result whose board is not today Eastern board', () => {
    const today = '2026-12-09'
    const todayBoard = generateDailyBoard(today).board
    const yesterdayBoard = generateDailyBoard('2026-12-08').board
    expect(
      isCurrentDailyResult({ date: today, board: todayBoard }, today),
    ).toBe(true)
    // Same date string as today, but board from another day (old UTC collision)
    expect(
      isCurrentDailyResult({ date: today, board: yesterdayBoard }, today),
    ).toBe(false)
    expect(
      isCurrentDailyResult({ date: '2026-12-08', board: todayBoard }, today),
    ).toBe(false)
  })

  it('deals the same board for the same date', () => {
    const a = generateDailyBoard('2026-03-08')
    const b = generateDailyBoard('2026-03-08')
    expect(a.board).toEqual(b.board)
    expect(a.words).toEqual(b.words)
    expect(a.words.length).toBeGreaterThan(0)
  })

  it('deals a different board on a different date', () => {
    const a = generateDailyBoard('2026-03-08')
    const b = generateDailyBoard('2026-03-09')
    expect(a.board).not.toEqual(b.board)
  })

  it('builds frequency buckets from counts', () => {
    const buckets = bucketsFromCounts({ '0': 2, '1000': 5, '500': 1 })
    expect(buckets.map((b) => [b.label, b.count])).toEqual([
      ['0-499', 2],
      ['500-999', 1],
      ['1000-1499', 5],
    ])
  })

  it('maps scores into bucket mins', () => {
    expect(scoreBucketMin(0)).toBe(0)
    expect(scoreBucketMin(499)).toBe(0)
    expect(scoreBucketMin(500)).toBe(500)
    expect(scoreBucketMin(2400)).toBe(2000)
  })

  it('counts words into share length tiers', () => {
    const words = [
      ...'a'.repeat(1).split('').map(() => 'cat'),
      ...'a'.repeat(2).split('').map(() => 'door'),
      ...'a'.repeat(5).split('').map(() => 'apple'),
      ...'a'.repeat(8).split('').map(() => 'orange'),
      ...'a'.repeat(14).split('').map(() => 'bananas'),
    ]
    expect(countWordsByShareTier(words)).toEqual([1, 2, 5, 8, 14])
  })

  it('formats a share card with score and length tiers', () => {
    const words = [
      ...'a'.repeat(1).split('').map(() => 'cat'),
      ...'a'.repeat(2).split('').map(() => 'door'),
      ...'a'.repeat(5).split('').map(() => 'apple'),
      ...'a'.repeat(8).split('').map(() => 'orange'),
      ...'a'.repeat(14).split('').map(() => 'bananas'),
    ]
    expect(
      dailyShareMessage({ date: '2026-12-08', score: 12450, wordsFound: words }),
    ).toBe(
      [
        'Word Hunters #2026-12-08',
        'Daily Score: 12,450',
        '',
        '🟠 1 word',
        '⭐ 2 words',
        '🍀 5 words',
        '🌲 8 words',
        '🩵 14 words',
        '',
        'wordhunters.online/daily-challenge',
      ].join('\n'),
    )
  })

  it('detects the daily challenge path', () => {
    expect(isDailyChallengePath('/daily-challenge')).toBe(true)
    expect(isDailyChallengePath('/daily-challenge/')).toBe(true)
    expect(isDailyChallengePath('/')).toBe(false)
  })

  it('ranks a score against the field', () => {
    expect(rankForScore([100, 200, 300], 250)).toBe(2)
    expect(rankForScore([100, 200, 300], 300)).toBe(1)
    expect(rankForScore([100, 200, 300], 50)).toBe(4)
    expect(rankForScore([7500], 7500)).toBe(1)
  })

  it('computes median only with 3+ scores, rounded to ones', () => {
    expect(medianScore([100, 200])).toBe(null)
    expect(medianScore([100, 200, 300])).toBe(200)
    expect(medianScore([100, 200, 300, 900])).toBe(250)
    expect(medianScore([11500, 5200, 5200, 1200])).toBe(5200)
  })

  it('finds the highest score', () => {
    expect(highScoreOf([])).toBe(null)
    expect(highScoreOf([100, 900, 400])).toBe(900)
    expect(highScoreOf([11500, 5200, 1200])).toBe(11500)
  })

  it('merges a missing local score into stats so rank and chart match', () => {
    const stats = ensurePlayerInDailyStats(
      {
        date: '2026-12-09',
        total: 3,
        rank: 4,
        buckets: [
          { min: 0, max: 500, label: '0-499', count: 0 },
          { min: 500, max: 1000, label: '500-999', count: 0 },
          { min: 8000, max: 8500, label: '8000-8499', count: 1 },
          { min: 9000, max: 9500, label: '9000-9499', count: 1 },
          { min: 10000, max: 10500, label: '10000-10499', count: 1 },
        ],
        median: 9300,
        highScore: 10400,
      },
      500,
    )
    expect(stats.total).toBe(4)
    expect(stats.rank).toBeLessThanOrEqual(stats.total)
    const yours = stats.buckets.find((b) => 500 >= b.min && 500 < b.max)
    expect(yours?.count).toBe(1)
  })
})
