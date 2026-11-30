import { scorePopColorCss } from '../shared/scorePopColor'
import type { TileCoord } from '../shared/types'

function keyOf([r, c]: TileCoord) {
  return `${r},${c}`
}

/** Compact read-only board that highlights a word's connection path. */
export function MiniBoard({
  board,
  path,
  word,
}: {
  board: string[][]
  path: TileCoord[] | null
  word?: string
}) {
  const pathSet = new Set((path ?? []).map(keyOf))
  const order = new Map<string, number>()
  ;(path ?? []).forEach((coord, i) => order.set(keyOf(coord), i + 1))

  const points = (path ?? [])
    .map(([r, c]) => {
      const x = ((c + 0.5) / 4) * 100
      const y = ((r + 0.5) / 4) * 100
      return `${x},${y}`
    })
    .join(' ')

  const status =
    word && !path ? 'Not on this board' : word && path ? 'Path highlighted' : '\u00a0'

  const highlight = word ? scorePopColorCss(word.length) : null
  const stroke = highlight?.background ?? 'rgba(232, 93, 58, 0.85)'

  return (
    <div className="w-full max-w-[11rem]">
      {/* Fixed chrome so hover/select never resizes the preview card */}
      <p
        className="mb-1.5 h-5 truncate text-center font-display text-sm font-semibold uppercase tracking-wide"
        style={highlight ? { color: highlight.background } : undefined}
      >
        {word || '\u00a0'}
      </p>
      <div className="relative aspect-square w-full">
        <div className="grid h-full grid-cols-4 grid-rows-4 gap-1">
          {board.map((row, r) =>
            row.map((letter, c) => {
              const active = pathSet.has(keyOf([r, c]))
              const step = order.get(keyOf([r, c]))
              return (
                <div
                  key={`${r}-${c}`}
                  className={`relative flex items-center justify-center rounded-md font-display text-sm font-semibold sm:rounded-lg sm:text-base ${
                    active ? 'shadow-sm' : 'bg-tile text-ink/70'
                  }`}
                  style={
                    active && highlight
                      ? {
                          background: highlight.background,
                          color: highlight.color,
                        }
                      : undefined
                  }
                >
                  {letter}
                  {step != null && (
                    <span className="absolute right-0.5 top-0.5 text-[8px] font-bold leading-none opacity-80">
                      {step}
                    </span>
                  )}
                </div>
              )
            }),
          )}
        </div>
        {points && (
          <svg
            className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
          >
            <polyline
              points={points}
              fill="none"
              stroke={stroke}
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
              opacity={0.9}
            />
          </svg>
        )}
      </div>
      <p className="mt-1.5 h-4 text-center text-[10px] text-ink/45">{status}</p>
    </div>
  )
}
