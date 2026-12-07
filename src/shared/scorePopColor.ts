/**
 * Discrete word colors by length, a warm-to-cool ramp:
 * invalid → coral red, 3 → amber, 4 → yellow, 5 → mint, 6 → press green, 7+ → sunlit aqua
 */
const COLORS: Record<number, { background: string; color: string }> = {
  3: { background: '#f29a2e', color: '#1f170d' }, // amber
  4: { background: '#f2cc38', color: '#211c0c' }, // yellow
  5: { background: '#52c97a', color: '#0f2617' }, // mint
  6: { background: '#1d8553', color: '#f6f4f2' }, // press green
}

const CYAN = { background: '#29bce0', color: '#0a2229' } // sunlit aqua
const INVALID = { background: '#d16b6b', color: '#f6f4f2' } // coral red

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
