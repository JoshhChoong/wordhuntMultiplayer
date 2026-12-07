import { describe, expect, it } from 'vitest'
import {
  invalidWordColorCss,
  scorePopColor,
  scorePopColorCss,
} from './scorePopColor'

describe('scorePopColor discrete palette', () => {
  it('maps each length to its own solid colour', () => {
    expect(scorePopColor(3)).toBe('#f29a2e') // amber
    expect(scorePopColor(4)).toBe('#f2cc38') // yellow
    expect(scorePopColor(5)).toBe('#52c97a') // mint
    expect(scorePopColor(6)).toBe('#1d8553') // press green
    expect(scorePopColor(7)).toBe('#29bce0') // sunlit aqua
    expect(scorePopColor(10)).toBe('#29bce0') // sunlit aqua
  })

  it('uses red for invalid words', () => {
    expect(invalidWordColorCss().background).toBe('#d16b6b')
  })

  it('returns solid backgrounds (no gradient)', () => {
    for (const len of [3, 4, 5, 6, 7, 8]) {
      const css = scorePopColorCss(len)
      expect(css.background).not.toContain('gradient')
      expect(css.background.startsWith('#')).toBe(true)
    }
  })
})
