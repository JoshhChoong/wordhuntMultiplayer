/**
 * Discrete word colors by length:
 * invalid → red, 3 → orange, 4 → yellow, 5 → mint, 6 → dark green, 7+ → cyan
 */
const COLORS: Record<number, { background: string; color: string }> = {
  3: { background: '#fb8c00', color: '#fff8f0' }, // orange
  4: { background: '#f9a825', color: '#1c2a24' }, // yellow
  5: { background: '#66bb6a', color: '#0d2818' }, // mint green
  6: { background: '#1b5e20', color: '#e8ffe9' }, // dark green
}

const CYAN = { background: '#00acc1', color: '#f0fcff' }
const INVALID = { background: '#e53935', color: '#fff5f5' } // red

export function invalidWordColorCss(): {
  background: string
  color: string
} {
  return INVALID
}

export function scorePopColor(wordLen: number): string {
  return scorePopColorCss(wordLen).background
}

export function scorePopColorCss(wordLen: number): {
  background: string
  color: string
} {
  if (wordLen <= 3) return COLORS[3]
  if (wordLen === 4) return COLORS[4]
  if (wordLen === 5) return COLORS[5]
  if (wordLen === 6) return COLORS[6]
  return CYAN
}
