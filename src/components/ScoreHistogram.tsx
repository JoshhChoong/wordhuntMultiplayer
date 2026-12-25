import type { ScoreBucket } from '../shared/dailyChallenge'

/** Graph-paper cell size in SVG units — bars must start/end on these lines. */
const GRID = 8
/** Display columns snap to these score boundaries (1000, 2000, …). */
const REGION = 1000
const STROKE = 2

/** Round a count up to a clean even axis maximum. */
function niceYMax(raw: number): number {
  const n = Math.max(1, raw)
  if (n <= 2) return 2
  if (n <= 4) return 4
  if (n <= 6) return 6
  if (n <= 8) return 8
  if (n <= 10) return 10
  if (n <= 12) return 12
  if (n <= 14) return 14
  const step = n <= 40 ? 2 : n <= 100 ? 5 : 10
  return Math.ceil(n / step) * step
}

function yTicks(max: number): number[] {
  const step = max <= 14 ? 2 : max <= 40 ? 5 : 10
  const ticks: number[] = []
  for (let v = 0; v <= max; v += step) ticks.push(v)
  return ticks
}

/** Soft sky blue → deep navy across the x-axis. */
function barFill(index: number, total: number): string {
  const t = total <= 1 ? 0 : index / (total - 1)
  const r = Math.round(170 + (38 - 170) * t)
  const g = Math.round(196 + (72 - 196) * t)
  const b = Math.round(220 + (118 - 220) * t)
  return `rgb(${r} ${g} ${b})`
}

function regionMin(score: number): number {
  return Math.floor(Math.max(0, score) / REGION) * REGION
}

function columnsFromBuckets(buckets: ScoreBucket[]): ScoreBucket[] {
  if (buckets.length === 0) return []
  const first = regionMin(buckets[0]!.min)
  const last = regionMin(buckets[buckets.length - 1]!.min)
  const cols: ScoreBucket[] = []
  for (let min = first; min <= last; min += REGION) {
    const max = min + REGION
    let count = 0
    for (const b of buckets) {
      if (b.min < max && b.max > min) count += b.count
    }
    cols.push({
      min,
      max,
      label: `${min}-${max - 1}`,
      count,
    })
  }
  return cols
}

function snapDown(n: number): number {
  return Math.floor(n / GRID) * GRID
}

/** Clamp text x-position so "YOU" stays inside the plot bounds. */
function clampTextX(
  centerX: number,
  plotLeft: number,
  plotRight: number,
): { x: number; anchor: 'start' | 'middle' | 'end' } {
  const edge = 16
  if (centerX - plotLeft < edge) return { x: plotLeft, anchor: 'start' }
  if (plotRight - centerX < edge) return { x: plotRight, anchor: 'end' }
  return { x: centerX, anchor: 'middle' }
}

/** Stroke drawn inside the box so outer edge stays on whole grid cells. */
function strokedBar({
  x,
  y,
  width,
  height,
  fill,
  stroke,
}: {
  x: number
  y: number
  width: number
  height: number
  fill: string
  stroke: string
}) {
  const inset = STROKE / 2
  return (
    <rect
      x={x + inset}
      y={y + inset}
      width={Math.max(0, width - STROKE)}
      height={Math.max(0, height - STROKE)}
      fill={fill}
      stroke={stroke}
      strokeWidth={STROKE}
    />
  )
}

export function ScoreHistogram({
  buckets,
  yourScore,
  average,
}: {
  buckets: ScoreBucket[]
  /** Player's score to highlight with the YOU arrow indicator above the bar. */
  yourScore?: number | null
  /** Mean score across all players today, shown centered below the x-axis. */
  average?: number | null
}) {
  if (buckets.length === 0) return null

  const columns = columnsFromBuckets(buckets)
  if (columns.length === 0) return null

  const maxCount = Math.max(0, ...columns.map((b) => b.count))
  const yMax = niceYMax(maxCount)
  const ticks = yTicks(yMax)

  let yourIndex = -1
  if (yourScore != null && Number.isFinite(yourScore)) {
    const region = regionMin(yourScore)
    yourIndex = columns.findIndex((b) => region >= b.min && region < b.max)
    if (yourIndex < 0) {
      yourIndex = yourScore < columns[0]!.min ? 0 : columns.length - 1
    }
  }

  const padLeft = snapDown(40) || 40
  /** Extra top padding for the YOU label + downward arrow above the plot. */
  const padTop = GRID * 5
  const padRight = GRID
  const padBottom = 26
  const width = 360
  const availW = width - padLeft - padRight
  const cellsPerBar = Math.max(1, Math.floor(availW / (columns.length * GRID)))
  const barW = cellsPerBar * GRID
  const plotW = barW * columns.length
  const plotH = GRID * 20
  const height = padTop + plotH + padBottom
  const axisY = padTop + plotH

  const minAxisLabel = columns[0]!.min
  const maxAxisLabel = columns[columns.length - 1]!.max

  let yourBarX = 0
  let yourBarY = axisY
  if (yourIndex >= 0) {
    const bucket = columns[yourIndex]!
    const h = (bucket.count / yMax) * plotH
    const barH = Math.max(h, bucket.count > 0 ? GRID / 2 : 0)
    yourBarX = padLeft + yourIndex * barW + barW / 2
    yourBarY = padTop + plotH - barH
  }
  const youLabel = clampTextX(yourBarX, padLeft, padLeft + plotW)

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="mx-auto block h-auto w-full max-w-md"
        role="img"
        aria-label="Score distribution histogram"
      >
        <defs>
          <pattern
            id="hist-grid"
            width={GRID}
            height={GRID}
            patternUnits="userSpaceOnUse"
            x={padLeft}
            y={padTop}
          >
            <path
              d={`M ${GRID} 0 L 0 0 0 ${GRID}`}
              fill="none"
              stroke="#c8ced6"
              strokeWidth={0.5}
              strokeOpacity={0.45}
            />
          </pattern>
          <pattern
            id="hist-stripe-yours"
            width={6}
            height={6}
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width={6} height={6} fill="transparent" />
            <line
              x1={0}
              y1={0}
              x2={0}
              y2={6}
              stroke="var(--color-accent)"
              strokeWidth={2.5}
              strokeOpacity={0.9}
            />
          </pattern>
        </defs>

        <rect
          x={padLeft}
          y={padTop}
          width={plotW}
          height={plotH}
          fill="#f3f1ee"
        />
        <rect
          x={padLeft}
          y={padTop}
          width={plotW}
          height={plotH}
          fill="url(#hist-grid)"
        />

        {ticks.map((tick) => {
          if (tick === 0) return null
          const y = padTop + plotH - (tick / yMax) * plotH
          const isTop = tick === yMax
          return (
            <g key={tick}>
              {!isTop && (
                <line
                  x1={padLeft}
                  x2={padLeft + plotW}
                  y1={y}
                  y2={y}
                  stroke="#aeb8c4"
                  strokeWidth={2.25}
                  strokeOpacity={0.75}
                  strokeLinecap="round"
                />
              )}
              <text
                x={padLeft - 7}
                y={y}
                textAnchor="end"
                dominantBaseline="middle"
                fill="#6b7280"
                style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
              >
                {tick}
              </text>
            </g>
          )
        })}

        <text
          x={padLeft - 7}
          y={axisY}
          textAnchor="end"
          dominantBaseline="middle"
          fill="#6b7280"
          style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
        >
          0
        </text>

        {/* Frequency bars + accent highlight on the player's bar */}
        {columns.map((bucket, i) => {
          const h = (bucket.count / yMax) * plotH
          const barH = Math.max(h, bucket.count > 0 ? GRID / 2 : 0)
          const x = padLeft + i * barW
          const y = padTop + plotH - barH
          const isYours = i === yourIndex
          return (
            <g key={bucket.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                fill={barFill(i, columns.length)}
              />
              {isYours &&
                strokedBar({
                  x,
                  y,
                  width: barW,
                  height: Math.max(barH, STROKE + 1),
                  fill: 'url(#hist-stripe-yours)',
                  stroke: 'var(--color-accent)',
                })}
            </g>
          )
        })}

        {/* YOU arrow indicator + vertical dashed line to the player's bar */}
        {yourIndex >= 0 && (
          <g aria-label="Your score position">
            <text
              x={youLabel.x}
              y={13}
              textAnchor={youLabel.anchor}
              fill="var(--color-accent)"
              style={{
                fontSize: 10,
                fontWeight: 700,
                letterSpacing: '0.08em',
                fontFamily: 'var(--font-mono)',
              }}
            >
              YOU
            </text>
            <polygon
              points={`${yourBarX - 6},18 ${yourBarX + 6},18 ${yourBarX},25`}
              fill="var(--color-accent)"
            />
            {yourBarY > 27 && (
              <line
                x1={yourBarX}
                x2={yourBarX}
                y1={27}
                y2={yourBarY}
                stroke="var(--color-accent)"
                strokeWidth={2}
                strokeDasharray="4 3"
              />
            )}
          </g>
        )}

        {/* Axes */}
        <line
          x1={padLeft}
          x2={padLeft}
          y1={padTop}
          y2={axisY}
          stroke="#3a4048"
          strokeWidth={1.75}
        />
        <line
          x1={padLeft}
          x2={padLeft + plotW}
          y1={axisY}
          y2={axisY}
          stroke="#3a4048"
          strokeWidth={1.75}
        />

        <text
          x={padLeft - 20}
          y={padTop + plotH / 2}
          textAnchor="middle"
          fill="#6b7280"
          transform={`rotate(-90 ${padLeft - 20} ${padTop + plotH / 2})`}
          style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
        >
          # of users
        </text>

        {/* X-axis summary labels: min (left), average (center), max (right) */}
        <text
          x={padLeft}
          y={axisY + 16}
          textAnchor="start"
          fill="#6b7280"
          style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
        >
          {minAxisLabel}
        </text>
        {average != null && (
          <text
            x={padLeft + plotW / 2}
            y={axisY + 16}
            textAnchor="middle"
            fill="var(--color-ink)"
            style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
          >
            average {average.toLocaleString('en-US')}
          </text>
        )}
        <text
          x={padLeft + plotW}
          y={axisY + 16}
          textAnchor="end"
          fill="#6b7280"
          style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
        >
          {maxAxisLabel.toLocaleString('en-US')}
        </text>
      </svg>
    </div>
  )
}
