import { scorePopColorCss } from '../shared/scorePopColor'
import { scoreWord } from '../shared/scoring'

export function WordChip({
  word,
  interactive = false,
  active = false,
  onHighlight,
}: {
  word: string
  interactive?: boolean
  active?: boolean
  onHighlight?: (word: string | null) => void
}) {
  const style = scorePopColorCss(word.length)
  const className = `rounded-md px-2 py-0.5 text-xs font-semibold uppercase tracking-wide ${
    interactive
      ? 'cursor-pointer transition ring-offset-1 hover:ring-2 hover:ring-ember/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember'
      : ''
  } ${active ? 'ring-2 ring-ember' : ''}`

  if (!interactive) {
    return (
      <span className={className} style={style} title={`+${scoreWord(word)}`}>
        {word}
      </span>
    )
  }

  return (
    <button
      type="button"
      className={className}
      style={style}
      title={`+${scoreWord(word)} · show path`}
      aria-pressed={active}
      onMouseEnter={() => onHighlight?.(word)}
      onMouseLeave={() => onHighlight?.(null)}
      onFocus={() => onHighlight?.(word)}
      onBlur={() => onHighlight?.(null)}
      onClick={() => onHighlight?.(active ? null : word)}
    >
      {word}
    </button>
  )
}

export function sortWordsLongestFirst(words: string[]): string[] {
  return [...words].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  )
}
