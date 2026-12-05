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
      // Preview on mouse hover and keyboard focus only: a tap also fires hover and
      // focus before its click, which would select the word and then toggle it off
      onPointerEnter={(e) => {
        if (e.pointerType === 'mouse') onHighlight?.(word)
      }}
      onFocus={(e) => {
        if (e.currentTarget.matches(':focus-visible')) onHighlight?.(word)
      }}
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
