import { describe, expect, it } from 'vitest'
import {
  bucketsFromCounts,
  dailyShareMessage,
  generateDailyBoard,
  isDailyChallengePath,
  rankForScore,
  scoreBucketMin,
} from './dailyChallenge'

describe('daily challenge', () => {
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

  it('formats a share message without an em dash', () => {
    const text = dailyShareMessage(2400)
    expect(text).toBe(
      'I got a score of 2400. Think you can do better? Try the daily challenge at - https://wordhunters.online/daily-challenge',
    )
    expect(text).not.toContain('\u2014')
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
})
