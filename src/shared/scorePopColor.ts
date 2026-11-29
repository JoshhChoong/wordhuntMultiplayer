/**
 * Discrete score-pop colors by word length:
 * 3 → red, 4 → orange, 5 → yellow, 6 → green, 7+ → cyan
 */
const COLORS: Record<number, { background: string; color: string }> = {
  3: { background: '#e53935', color: '#fff5f5' },
  4: { background: '#fb8c00', color: '#fff8f0' },
  5: { background: '#f9a825', color: '#1c2a24' },
  6: { background: '#43a047', color: '#f3fff5' },
}

const CYAN = { background: '#00acc1', color: '#f0fcff' }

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
