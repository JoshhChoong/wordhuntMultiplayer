import { scorePopColorCss } from '../shared/scorePopColor'
import { scoreWord } from '../shared/scoring'

export function WordChip({ word }: { word: string }) {
  const style = scorePopColorCss(word.length)
  return (
    <span
      className="rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide"
      style={style}
      title={`+${scoreWord(word)}`}
    >
      {word}
    </span>
  )
}

export function sortWordsLongestFirst(words: string[]): string[] {
  return [...words].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  )
}
