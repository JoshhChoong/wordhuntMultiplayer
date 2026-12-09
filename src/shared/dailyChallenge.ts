import { generateValidBoard, type DealtBoard } from './board'
import { hashString, mulberry32 } from './rng'

/** Public share destination (no scheme in copy text; linked as https). */
export const DAILY_SHARE_HOST = 'wordhunters.online'
export const DAILY_PATH = '/daily-challenge'
export const DAILY_PLAYER_ID = 'daily-player'
export const DAILY_SCORE_BUCKET = 500
/** Board-of-the-day rolls over at midnight in this zone (EST/EDT). */
export const DAILY_TIME_ZONE = 'America/New_York'
/**
 * Bump when the daily schedule/seed scheme changes. v2 = Eastern midnight +
 * one-time wipe of UTC-era boards / local completions / stats keys.
 */
export const DAILY_EPOCH = 'v2'

/** Eastern calendar day key shared by every client for the board-of-the-day. */
export function dailyDateKey(now = new Date()): string {
  // formatToParts avoids locale punctuation quirks; midnight is America/New_York.
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: DAILY_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now)
  const year = parts.find((p) => p.type === 'year')?.value
  const month = parts.find((p) => p.type === 'month')?.value
  const day = parts.find((p) => p.type === 'day')?.value
  if (!year || !month || !day) {
    throw new Error('Failed to format Eastern daily date')
  }
  return `${year}-${month}-${day}`
}

/** Storage / seed namespace for this daily epoch. */
export function dailyEpochKey(dateKey: string = dailyDateKey()): string {
  return `${DAILY_EPOCH}:${dateKey}`
}

/** Same board worldwide for a given Eastern calendar date. */
export function generateDailyBoard(dateKey: string = dailyDateKey()): DealtBoard {
  const rng = mulberry32(hashString(`word-hunters-daily:${dailyEpochKey(dateKey)}`))
  return generateValidBoard(undefined, undefined, rng)
}

export function sameDailyBoard(a: string[][], b: string[][]): boolean {
  if (a.length !== b.length) return false
  for (let r = 0; r < a.length; r++) {
    const rowA = a[r]
    const rowB = b[r]
    if (!rowA || !rowB || rowA.length !== rowB.length) return false
    for (let c = 0; c < rowA.length; c++) {
      if (rowA[c] !== rowB[c]) return false
    }
  }
  return true
}

/**
 * True only when the saved run is for this Eastern day *and* matches that day's
 * board. Rejects leftovers from the old UTC day key (same YYYY-MM-DD, wrong board).
 */
export function isCurrentDailyResult(
  result: { date: string; board: string[][] },
  date = dailyDateKey(),
): boolean {
  if (result.date !== date) return false
  if (!result.board?.length) return false
  return sameDailyBoard(result.board, generateDailyBoard(date).board)
}

export interface ScoreBucket {
  /** Inclusive lower bound */
  min: number
  /** Exclusive upper bound (Infinity for the last open bucket) */
  max: number
  label: string
  count: number
}

export interface DailyStatsPayload {
  date: string
  total: number
  buckets: ScoreBucket[]
  /** 1-based global rank for the requested score, when known */
  rank?: number | null
}

/** Competition rank: 1 + how many scores beat yours. */
export function rankForScore(scores: Iterable<number>, score: number): number {
  let better = 0
  for (const other of scores) {
    if (other > score) better += 1
  }
  return better + 1
}

/** Fold raw bucket counts (keyed by bucket min) into chart rows. */
export function bucketsFromCounts(
  counts: Record<string, number>,
  bucketSize = DAILY_SCORE_BUCKET,
): ScoreBucket[] {
  const mins = Object.keys(counts)
    .map(Number)
    .filter((n) => Number.isFinite(n) && (counts[String(n)] ?? 0) > 0)
    .sort((a, b) => a - b)

  if (mins.length === 0) return []

  const maxMin = mins[mins.length - 1]!
  const rows: ScoreBucket[] = []
  for (let min = 0; min <= maxMin; min += bucketSize) {
    const count = counts[String(min)] ?? 0
    const max = min + bucketSize
    rows.push({
      min,
      max,
      label: `${min}-${max - 1}`,
      count,
    })
  }
  return rows
}

export function scoreBucketMin(
  score: number,
  bucketSize = DAILY_SCORE_BUCKET,
): number {
  return Math.max(0, Math.floor(Math.max(0, score) / bucketSize) * bucketSize)
}

/** Share-card length tiers: 3, 4, 5, 6, and 7+ letters. */
const SHARE_LENGTH_TIERS: Array<{ emoji: string; min: number; max: number }> = [
  { emoji: '🟠', min: 3, max: 3 },
  { emoji: '⭐', min: 4, max: 4 },
  { emoji: '🍀', min: 5, max: 5 },
  { emoji: '🌲', min: 6, max: 6 },
  { emoji: '🩵', min: 7, max: Infinity },
]

export function countWordsByShareTier(words: string[]): number[] {
  return SHARE_LENGTH_TIERS.map(({ min, max }) =>
    words.reduce((n, word) => {
      const len = word.length
      return len >= min && len <= max ? n + 1 : n
    }, 0),
  )
}

function formatShareScore(score: number): string {
  return Math.max(0, Math.floor(score)).toLocaleString('en-US')
}

function wordCountLabel(count: number): string {
  return count === 1 ? '1 word' : `${count} words`
}

/** Clipboard share card for a finished daily run. */
export function dailyShareMessage(args: {
  score: number
  date?: string
  wordsFound?: string[]
}): string {
  const date = args.date ?? dailyDateKey()
  const counts = countWordsByShareTier(args.wordsFound ?? [])
  const lines = SHARE_LENGTH_TIERS.map(
    (tier, i) => `${tier.emoji} ${wordCountLabel(counts[i] ?? 0)}`,
  )
  return [
    `Word Hunters #${date}`,
    `Daily Score: ${formatShareScore(args.score)}`,
    '',
    ...lines,
    '',
    `${DAILY_SHARE_HOST}${DAILY_PATH}`,
  ].join('\n')
}

export function dailyChallengeUrl(origin?: string): string {
  if (origin) return `${origin.replace(/\/$/, '')}${DAILY_PATH}`
  return `https://${DAILY_SHARE_HOST}${DAILY_PATH}`
}

/** True when the current path is the daily challenge entry URL. */
export function isDailyChallengePath(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, '') || '/'
  return path === DAILY_PATH || path.endsWith(DAILY_PATH)
}
