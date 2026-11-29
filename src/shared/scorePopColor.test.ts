import { describe, expect, it } from 'vitest'
import { scorePopColor, scorePopColorCss } from './scorePopColor'

describe('scorePopColor discrete palette', () => {
  it('maps each length to its own solid colour', () => {
    expect(scorePopColor(3)).toBe('#e53935') // red
    expect(scorePopColor(4)).toBe('#fb8c00') // orange
    expect(scorePopColor(5)).toBe('#f9a825') // yellow
    expect(scorePopColor(6)).toBe('#43a047') // green
    expect(scorePopColor(7)).toBe('#00acc1') // cyan
    expect(scorePopColor(10)).toBe('#00acc1') // cyan
  })

  it('returns solid backgrounds (no gradient)', () => {
    for (const len of [3, 4, 5, 6, 7, 8]) {
      const css = scorePopColorCss(len)
      expect(css.background).not.toContain('gradient')
      expect(css.background.startsWith('#')).toBe(true)
    }
  })
})
