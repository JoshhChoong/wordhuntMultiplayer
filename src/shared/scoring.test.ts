import { describe, expect, it } from 'vitest'
import { scoreWord } from './scoring'

describe('scoreWord (Word Hunt)', () => {
  it('returns 0 for words shorter than 3', () => {
    expect(scoreWord('')).toBe(0)
    expect(scoreWord('a')).toBe(0)
    expect(scoreWord('ab')).toBe(0)
  })

  it('scores 3–5 letter words', () => {
    expect(scoreWord('cat')).toBe(100)
    expect(scoreWord('door')).toBe(400)
    expect(scoreWord('apple')).toBe(800)
  })

  it('scores 6+ with 1400 + 400*(len-6)', () => {
    expect(scoreWord('banana')).toBe(1400)
    expect(scoreWord('bananas')).toBe(1800)
    expect(scoreWord('abcdefgh')).toBe(2200)
    expect(scoreWord('abcdefghi')).toBe(2600)
  })
})
