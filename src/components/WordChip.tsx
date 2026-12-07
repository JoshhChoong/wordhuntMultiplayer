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
  const className = `px-2 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-[0.08em] outline-offset-1 ${
    interactive
      ? 'cursor-pointer transition hover:outline-1 hover:outline-ink focus-visible:outline-2 focus-visible:outline-accent'
      : ''
  } ${active ? 'outline-2 outline-accent hover:outline-2 hover:outline-accent' : ''}`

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
