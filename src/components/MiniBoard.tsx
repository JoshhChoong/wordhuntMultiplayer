import { BOARD_SIZE, tileKey } from '../shared/grid'
import { scorePopColorCss } from '../shared/scorePopColor'
import type { TileCoord } from '../shared/types'

/** Centre of row or column `i`, as a percentage of the board's width */
const centre = (i: number) => ((i + 0.5) / BOARD_SIZE) * 100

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
  const pathSet = new Set((path ?? []).map(tileKey))
  const points = (path ?? [])
    .map(([r, c]) => `${centre(c)},${centre(r)}`)
    .join(' ')
  const status = word && path ? 'Path highlighted' : '\u00a0'
  const highlight = word ? scorePopColorCss(word.length) : null
  const stroke = highlight?.background ?? 'rgba(232, 93, 58, 0.85)'

  return (
    <div className="w-full max-w-[11rem]">
      <div className="relative aspect-square w-full">
        {/* Path drawn under tiles so letters stay legible */}
        {points && (
          <svg
            className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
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
              opacity={0.85}
            />
          </svg>
        )}
        <div className="relative z-10 grid h-full grid-cols-4 grid-rows-4 gap-1">
          {board.map((row, r) =>
            row.map((letter, c) => {
              const active = pathSet.has(tileKey([r, c]))
              return (
                <div
                  key={`${r}-${c}`}
                  className={`flex items-center justify-center rounded-md font-display text-sm font-semibold sm:rounded-lg sm:text-base ${
                    active ? 'shadow-sm' : 'bg-tile text-ink/70'
                  }`}
                  style={active && highlight ? highlight : undefined}
                >
                  {letter}
                </div>
              )
            }),
          )}
        </div>
      </div>
      {/* Fixed height so selecting a word never resizes the preview card */}
      <p className="mt-1.5 h-4 text-center text-[10px] text-ink/45">{status}</p>
    </div>
  )
}
