/** Lowercase letters only: the form every submitted word is judged in. */
export function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z]/g, '')
}

/** A sorted copy: longest words first, then alphabetical. */
export function sortLongestFirst(words: string[]): string[] {
  return [...words].sort((a, b) => b.length - a.length || a.localeCompare(b))
}
