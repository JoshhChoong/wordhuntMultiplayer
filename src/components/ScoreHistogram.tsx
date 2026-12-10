import type { ScoreBucket } from '../shared/dailyChallenge'

/** Graph-paper cell size in SVG units — bars must start/end on these lines. */
const GRID = 8
/** Display columns snap to these score boundaries (1000, 2000, …). */
const REGION = 1000
const STROKE = 2

/** Dark navy fill for the standalone highest-score column. */
export const HIST_NAVY = 'rgb(38 72 118)'

/** Shared dark ink for median + highest outlines, stripes, and captions. */
export const MARKER_DARK = '#1a1d21'

/** Visual recipe for a highlighted score marker on the histogram. */
export type MarkerStyle = {
  /** Stable id used for pattern defs and React keys */
  id: string
  /** X-axis caption (e.g. "your score") */
  label: string
  /** Outline / tick color */
  outline: string
  /** Diagonal stripe color */
  stripe: string
  /**
   * Solid fill under the stripes. When set, the marker is drawn full-height
   * with this fill. When omitted, stripes overlay the frequency bar only.
   */
  fill?: string
  /** Draw a full-plot-height column (default true when `fill` is set) */
  fullHeight?: boolean
  /** Show the numeric score under the label (default false) */
  showValue?: boolean
  /** Axis caption color; defaults to `outline` when omitted */
  labelColor?: string
  /**
   * When the score’s range has count 0, place the outline on the nearest
   * occupied range instead (label still shows the exact score).
   */
  snapToNearestOccupied?: boolean
}

/** One score callout placed on the chart. */
export type ScoreMarker = {
  score: number
  style: MarkerStyle
}

/** Default presets — override via the `markers` prop. */
export const MARKER_YOURS: MarkerStyle = {
  id: 'yours',
  label: 'your score',
  outline: 'var(--color-accent)',
  stripe: 'var(--color-accent)',
  fullHeight: false,
  /** Exact score is always shown under this label */
  showValue: true,
}

export const MARKER_MEDIAN: MarkerStyle = {
  id: 'median',
  label: 'median score',
  outline: MARKER_DARK,
  stripe: MARKER_DARK,
  fill: undefined,
  fullHeight: true,
  showValue: true,
  /** If the median lands in an empty range, snap the outline to a nearby bar */
  snapToNearestOccupied: true,
}

export const MARKER_HIGH: MarkerStyle = {
  id: 'high',
  label: 'highest score',
  outline: MARKER_DARK,
  stripe: MARKER_DARK,
  fill: HIST_NAVY,
  fullHeight: true,
  showValue: true,
  labelColor: MARKER_DARK,
}

/** How many distinct 1000-point ranges have at least one score. */
export function distinctScoreRanges(buckets: ScoreBucket[]): number {
  const regions = new Set<number>()
  for (const b of buckets) {
    if (b.count <= 0) continue
    regions.add(regionMin(b.min))
  }
  return regions.size
}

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

function labelAnchor(
  centerX: number,
  plotLeft: number,
  plotRight: number,
): { x: number; anchor: 'start' | 'middle' | 'end' } {
  const edge = 40
  if (centerX - plotLeft < edge) return { x: plotLeft, anchor: 'start' }
  if (plotRight - centerX < edge) return { x: plotRight, anchor: 'end' }
  return { x: centerX, anchor: 'middle' }
}

function stripePattern(id: string, color: string) {
  return (
    <pattern
      id={id}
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
        stroke={color}
        strokeWidth={2.5}
        strokeOpacity={0.9}
      />
    </pattern>
  )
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

/**
 * When several markers share a column, pick one visual treatment.
 * Outline + stripes are always fitted to the frequency bar height (not the plot).
 *
 * Overlap: your score in the same range as median and/or highest →
 * orange outline + black striped interior.
 *
 * Standalone highest keeps navy fill + dark hatch; median stays dark hatch only.
 */
function resolveColumnStyle(markers: ScoreMarker[]): {
  outline: string
  stripeId: string
  /** Pattern or solid used under/as the hatch overlay */
  hatchFill: string
  /** Optional solid fill drawn under the hatch (e.g. navy for highest) */
  solidFill: string | null
} {
  const high = markers.find((m) => m.style.id === 'high')
  const yours = markers.find((m) => m.style.id === 'yours')
  const median = markers.find((m) => m.style.id === 'median')

  const overlapsMedian = !!(yours && median)
  const overlapsHigh = !!(yours && high)

  if (overlapsMedian || overlapsHigh) {
    return {
      outline: 'var(--color-accent)',
      stripeId: 'hist-stripe-dark',
      hatchFill: 'url(#hist-stripe-dark)',
      solidFill: null,
    }
  }

  if (high) {
    return {
      outline: high.style.outline,
      stripeId: `hist-stripe-${high.style.id}`,
      hatchFill: `url(#hist-stripe-${high.style.id})`,
      solidFill: high.style.fill ?? HIST_NAVY,
    }
  }
  if (yours) {
    return {
      outline: yours.style.outline,
      stripeId: `hist-stripe-${yours.style.id}`,
      hatchFill: `url(#hist-stripe-${yours.style.id})`,
      solidFill: null,
    }
  }
  const primary = markers[0]!
  return {
    outline: primary.style.outline,
    stripeId: `hist-stripe-${primary.style.id}`,
    hatchFill: `url(#hist-stripe-${primary.style.id})`,
    solidFill: primary.style.fill ?? null,
  }
}

/**
 * Label stack: your score always first when present, then median, then highest.
 * Exact numeric values always follow each caption when `showValue` is set.
 */
function buildLabelLines(
  group: ScoreMarker[],
): { text: string; color: string }[] {
  const ordered = [...group].sort((a, b) => labelOrder(a.style.id) - labelOrder(b.style.id))
  const lines: { text: string; color: string }[] = []
  for (const m of ordered) {
    const color = m.style.labelColor ?? m.style.outline
    lines.push({ text: m.style.label, color })
    if (m.style.showValue !== false) {
      lines.push({ text: String(m.score), color })
    }
  }
  return lines
}

/** your score → median score → highest score */
function labelOrder(id: string): number {
  if (id === 'yours') return 0
  if (id === 'median') return 1
  if (id === 'high') return 2
  return 3
}

/**
 * If `fromIndex` is empty (or missing), return the nearest column with count > 0.
 * Ties break toward the higher score range.
 */
function nearestOccupiedIndex(
  columns: ScoreBucket[],
  fromIndex: number,
  score: number,
): number {
  if (
    fromIndex >= 0 &&
    fromIndex < columns.length &&
    columns[fromIndex]!.count > 0
  ) {
    return fromIndex
  }

  let best = -1
  let bestDist = Infinity
  for (let i = 0; i < columns.length; i++) {
    if (columns[i]!.count <= 0) continue
    const mid = (columns[i]!.min + columns[i]!.max) / 2
    const dist = Math.abs(mid - score)
    if (dist < bestDist || (dist === bestDist && i > best)) {
      bestDist = dist
      best = i
    }
  }
  return best >= 0 ? best : Math.max(0, fromIndex)
}

const LABEL_LINE_H = 12
/** Approx mono 10px character width for collision tests. */
const LABEL_CHAR_W = 6.2

type LabelBlock = {
  index: number
  center: number
  lines: { text: string; color: string }[]
  hasYours: boolean
  /** Priority for who keeps the top slot (lower = more important). */
  priority: number
}

function approxLabelWidth(lines: { text: string }[]): number {
  const longest = Math.max(1, ...lines.map((l) => l.text.length))
  return longest * LABEL_CHAR_W
}

function labelsCollide(a: LabelBlock, b: LabelBlock): boolean {
  const gap = Math.abs(a.center - b.center)
  const need = (approxLabelWidth(a.lines) + approxLabelWidth(b.lines)) / 2 + 6
  return gap < need
}

/**
 * Vertical offsets (in line units) so captions don't overlap.
 * "your score" stays put; median / highest blocks that collide with it
 * (or with each other) are pushed downward.
 */
function labelYOffsets(blocks: LabelBlock[]): Map<number, number> {
  const offset = new Map<number, number>()
  for (const b of blocks) offset.set(b.index, 0)

  // 1) Anything that collides with a "your score" column drops below it
  for (const block of blocks) {
    if (block.hasYours) continue
    let push = 0
    for (const yours of blocks) {
      if (!yours.hasYours) continue
      if (!labelsCollide(block, yours)) continue
      push = Math.max(push, yours.lines.length)
    }
    offset.set(block.index, push)
  }

  // 2) Non-yours columns that still collide with each other: keep higher
  //    priority (median over highest) on top; push the other further down.
  const others = blocks
    .filter((b) => !b.hasYours)
    .sort((a, b) => a.priority - b.priority || a.index - b.index)

  for (let i = 0; i < others.length; i++) {
    const a = others[i]!
    for (let j = i + 1; j < others.length; j++) {
      const b = others[j]!
      if (!labelsCollide(a, b)) continue
      const oa = offset.get(a.index)!
      const ob = offset.get(b.index)!
      // Vertical ranges [oa, oa+len) and [ob, ob+len) — push b below a if overlap
      const aEnd = oa + a.lines.length
      const bEnd = ob + b.lines.length
      const vertOverlap = oa < bEnd && ob < aEnd
      if (vertOverlap || oa === ob) {
        offset.set(b.index, aEnd)
      }
    }
  }

  return offset
}

export function ScoreHistogram({
  buckets,
  markers = [],
}: {
  buckets: ScoreBucket[]
  /** Highlighted scores — styles are fully parameter-driven. */
  markers?: ScoreMarker[]
}) {
  if (buckets.length === 0) return null

  const columns = columnsFromBuckets(buckets)
  if (columns.length === 0) return null

  const maxCount = Math.max(0, ...columns.map((b) => b.count))
  const yMax = niceYMax(maxCount)
  const ticks = yTicks(yMax)

  // Place each marker on its 1000-point region column (median may snap)
  const placed = markers
    .map((m) => {
      const region = regionMin(m.score)
      let index = columns.findIndex((b) => region >= b.min && region < b.max)
      if (index < 0) {
        // Past the last column — start from the end for snap search
        index = columns.length - 1
      }
      if (m.style.snapToNearestOccupied) {
        index = nearestOccupiedIndex(columns, index, m.score)
      } else if (columns[index]?.count === 0 && index >= 0) {
        // Non-snap markers on empty columns still need a valid index for labels;
        // keep index so we can show the caption, bar overlay uses bar height 0→min
      }
      if (index < 0) return null
      // Skip drawing on empty columns unless we snapped (or it's your score)
      if (
        columns[index]!.count <= 0 &&
        m.style.id !== 'yours' &&
        !m.style.snapToNearestOccupied
      ) {
        return null
      }
      return { ...m, index }
    })
    .filter((m): m is ScoreMarker & { index: number } => m != null)

  const byColumn = new Map<number, (ScoreMarker & { index: number })[]>()
  for (const m of placed) {
    const list = byColumn.get(m.index) ?? []
    list.push(m)
    byColumn.set(m.index, list)
  }

  const padLeft = snapDown(40) || 40
  const padTop = snapDown(14) || GRID
  const padRight = GRID
  const width = 360
  // Provisional bottom — refined after collision offsets are known
  const availW = width - padLeft - padRight
  const cellsPerBar = Math.max(1, Math.floor(availW / (columns.length * GRID)))
  const barW = cellsPerBar * GRID
  const plotW = barW * columns.length

  const labelBlocks: LabelBlock[] = [...byColumn.entries()].map(
    ([index, group]) => {
      const hasYours = group.some((m) => m.style.id === 'yours')
      const priority = Math.min(...group.map((m) => labelOrder(m.style.id)))
      return {
        index,
        center: padLeft + index * barW + barW / 2,
        lines: buildLabelLines(group),
        hasYours,
        priority,
      }
    },
  )
  const yOffsets = labelYOffsets(labelBlocks)
  const maxLabelExtent = Math.max(
    2,
    ...labelBlocks.map(
      (b) => (yOffsets.get(b.index) ?? 0) + b.lines.length,
    ),
  )
  const padBottom = 14 + maxLabelExtent * LABEL_LINE_H
  const height = 200 + padBottom
  const plotH = snapDown(height - padTop - padBottom) || GRID * 16
  const axisY = padTop + plotH

  // Unique styles for <defs> patterns
  const styleById = new Map<string, MarkerStyle>()
  for (const m of markers) styleById.set(m.style.id, m.style)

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
          {stripePattern('hist-stripe-dark', MARKER_DARK)}
          {[...styleById.values()].map((s) => (
            <g key={s.id}>{stripePattern(`hist-stripe-${s.id}`, s.stripe)}</g>
          ))}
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
              {/* Skip the top grid line so the plot isn't capped with a gray spine */}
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

        {/* Frequency bars + marker overlays fitted to bar height */}
        {columns.map((bucket, i) => {
          const h = (bucket.count / yMax) * plotH
          const barH = Math.max(h, bucket.count > 0 ? GRID / 2 : 0)
          const x = padLeft + i * barW
          const y = padTop + plotH - barH
          const group = byColumn.get(i)
          const visual = group ? resolveColumnStyle(group) : null
          return (
            <g key={bucket.label}>
              <rect
                x={x}
                y={y}
                width={barW}
                height={barH}
                fill={
                  visual?.solidFill
                    ? visual.solidFill
                    : barFill(i, columns.length)
                }
              />
              {visual &&
                strokedBar({
                  x,
                  y,
                  width: barW,
                  height: Math.max(barH, STROKE + 1),
                  fill: visual.hatchFill,
                  stroke: visual.outline,
                })}
            </g>
          )
        })}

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

        {/*
          Labels per column.
          "your score" keeps the top band; colliding median / highest drop below.
        */}
        {labelBlocks.map((block) => {
          const group = byColumn.get(block.index)!
          const { x, anchor } = labelAnchor(
            block.center,
            padLeft,
            padLeft + plotW,
          )
          const ordered = [...group].sort(
            (a, b) => labelOrder(a.style.id) - labelOrder(b.style.id),
          )
          const tickColor =
            ordered.find((m) => m.style.id === 'yours')?.style.outline ??
            ordered.find((m) => m.style.id === 'median')?.style.outline ??
            ordered[0]!.style.outline
          const lineOffset = yOffsets.get(block.index) ?? 0
          const baseY = axisY + 14 + lineOffset * LABEL_LINE_H

          return (
            <g key={`labels-${block.index}`}>
              <line
                x1={block.center}
                x2={block.center}
                y1={axisY}
                y2={axisY + 6}
                stroke={tickColor}
                strokeWidth={1.5}
              />
              {block.lines.map((line, li) => (
                <text
                  key={`${line.text}-${li}`}
                  x={x}
                  y={baseY + li * LABEL_LINE_H}
                  textAnchor={anchor}
                  fill={line.color}
                  style={{ fontSize: 10, fontFamily: 'var(--font-mono)' }}
                >
                  {line.text}
                </text>
              ))}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
