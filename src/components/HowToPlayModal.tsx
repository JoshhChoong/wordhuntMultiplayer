import { BOARD_SIZE, tileKey } from '../shared/grid'
import type { TileCoord } from '../shared/types'

/** Example 4×4 board matching the classic "WORDS" drag tutorial */
const DEMO_BOARD: string[][] = [
  ['C', 'A', 'T', 'D'],
  ['W', 'O', 'F', 'O'],
  ['I', 'R', 'D', 'G'],
  ['N', 'O', 'A', 'S'],
]

const DEMO_PATH: TileCoord[] = [
  [1, 0], // W
  [1, 1], // O
  [2, 1], // R
  [2, 2], // D
  [3, 3], // S
]

const DEMO_PATH_SET = new Set(DEMO_PATH.map(tileKey))

/** Centre of row or column `i`, as a percentage of the board's width */
const centre = (i: number) => ((i + 0.5) / BOARD_SIZE) * 100

const DEMO_POINTS = DEMO_PATH.map(([r, c]) => `${centre(c)},${centre(r)}`).join(
  ' ',
)

export function HowToPlayModal({ onStart }: { onStart: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 px-5 py-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="how-to-play-title"
    >
      <div className="w-full max-w-sm border-2 border-ink bg-paper px-6 py-7 text-center sm:px-8 sm:py-8">
        <h2
          id="how-to-play-title"
          className="border-b-4 border-double border-ink pb-2.5 font-masthead text-3xl leading-none font-black tracking-tight text-ink sm:text-4xl"
        >
          How to play:
        </h2>

        <p className="mt-4 font-serif text-sm leading-relaxed font-medium text-ink sm:text-base">
          Connect letters together by dragging your finger. Make as many words
          as you can.
        </p>

        {/* Example 4×4 board styled identically to the live game board */}
        <div
          className="relative mx-auto mt-6 aspect-square w-full max-w-[15rem] select-none sm:max-w-[16.5rem]"
          aria-label="Example board connecting W, O, R, D, S"
        >
          <svg
            className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden
          >
            <polyline
              points={DEMO_POINTS}
              fill="none"
              stroke="#d16b6b"
              strokeOpacity={0.85}
              strokeWidth={5}
              strokeLinecap="square"
              strokeLinejoin="miter"
              vectorEffect="non-scaling-stroke"
            />
          </svg>

          <div className="relative z-10 grid h-full grid-cols-4 grid-rows-4 gap-2 sm:gap-2.5">
            {DEMO_BOARD.flatMap((row, r) =>
              row.map((letter, c) => {
                const active = DEMO_PATH_SET.has(tileKey([r, c]))
                return (
                  <div
                    key={`${r}-${c}`}
                    className={`flex items-center justify-center border border-ink font-headline text-2xl font-semibold sm:text-3xl ${
                      active
                        ? 'scale-[1.04] bg-accent text-paper'
                        : 'bg-accent/10 text-ink'
                    }`}
                  >
                    {letter}
                  </div>
                )
              }),
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onStart}
          autoFocus
          className="btn btn-primary mt-7 w-full"
        >
          Start
        </button>
      </div>
    </div>
  )
}
