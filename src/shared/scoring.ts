/** Word Hunt / GamePigeon scoring */
export function scoreWord(word: string): number {
  const len = word.length
  if (len < 3) return 0
  if (len === 3) return 100
  if (len === 4) return 400
  if (len === 5) return 800
  // 6+ : 1400 + 400*(len-6)
  return 1400 + 400 * (len - 6)
}
