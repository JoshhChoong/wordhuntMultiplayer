import { generateValidBoard, type DealtBoard } from './board'
import { CUSTOM_DAILY_BOARDS, parseCustomDailyBoard } from './dailyBoards'
import { hashString, mulberry32 } from './rng'
import { solveBoard } from './solver'

/** Public share destination (no scheme in copy text; linked as https). */
export const DAILY_SHARE_HOST = 'wordhunters.online'
export const DAILY_PATH = '/daily-challenge'
export const DAILY_PLAYER_ID = 'daily-player'
export const DAILY_SCORE_BUCKET = 500
/** Board-of-the-day rolls over at midnight in this zone (EST/EDT). */
export const DAILY_TIME_ZONE = 'America/New_York'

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

/** Durable Object / seed namespace keyed by Eastern calendar day. */
export function dailyStatsStorageKey(dateKey: string = dailyDateKey()): string {
  return `eastern:${dateKey}`
}

/** Same board worldwide for a given Eastern calendar date (uses manual override if set). */
export function generateDailyBoard(
  dateKey: string = dailyDateKey(),
  overrides: Record<string, string | readonly string[]> = CUSTOM_DAILY_BOARDS,
): DealtBoard {
  const custom = overrides[dateKey]
  if (custom) {
    const board = parseCustomDailyBoard(custom)
    if (board) return { board, words: solveBoard(board) }
  }
  const rng = mulberry32(hashString(`word-hunters-daily-eastern:${dateKey}`))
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
 * board. After midnight, yesterday's save no longer matches and is discarded.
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

export interface DailyLeaderboardEntry {
  rank: number
  name: string
  score: number
  isYou?: boolean
}

export interface DailyStatsPayload {
  date: string
  total: number
  buckets: ScoreBucket[]
  /** 1-based global rank for the requested score, when known */
  rank?: number | null
  /** Mean of today's scores, rounded to the nearest ones. Null if empty. */
  average?: number | null
  /** Exact median of today's scores, rounded to the nearest ones. Null if < 3 players. */
  median?: number | null
  /** Highest score submitted today. Null if nobody has finished. */
  highScore?: number | null
  /** Percentage of other players with a strictly lower score (0-100). Null if <= 1 player. */
  betterThanPercent?: number | null
  /** Top 5 players for today's Hall of Fame. */
  leaderboard?: DailyLeaderboardEntry[]
  /** Mean of today's players' average word lengths (letters). Null if none recorded. */
  averageWordLength?: number | null
  /** Number of players included in `averageWordLength`. */
  wordLengthPlayerCount?: number
  /** Mean of today's players' total words found, rounded to nearest integer. Null if none recorded. */
  averageWordCount?: number | null
  /** Number of players included in `averageWordCount`. */
  wordCountPlayerCount?: number
}

/** Format a 1-based rank as an English ordinal (1st, 2nd, 3rd, 11th, ...). */
export function formatOrdinal(rank: number): string {
  const n = Math.max(1, Math.floor(rank))
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1:
      return `${n}st`
    case 2:
      return `${n}nd`
    case 3:
      return `${n}rd`
    default:
      return `${n}th`
  }
}

/** Competition rank: 1 + how many scores beat yours. */
export function rankForScore(scores: Iterable<number>, score: number): number {
  let better = 0
  for (const other of scores) {
    if (other > score) better += 1
  }
  return better + 1
}

/** Arithmetic mean rounded to the nearest integer. Null when empty. */
export function averageScore(scores: Iterable<number>): number | null {
  let sum = 0
  let count = 0
  for (const raw of scores) {
    const n = Math.max(0, Number(raw) || 0)
    if (!Number.isFinite(n)) continue
    sum += n
    count += 1
  }
  if (count === 0) return null
  return Math.round(sum / count)
}

/** Percentage of other players whose score is strictly below `score`. Null if <= 1 total player. */
export function betterThanPercent(
  scores: Iterable<number>,
  score: number,
): number | null {
  let total = 0
  let lower = 0
  for (const raw of scores) {
    const n = Math.max(0, Number(raw) || 0)
    if (!Number.isFinite(n)) continue
    total += 1
    if (n < score) lower += 1
  }
  if (total <= 1) return null
  return Math.min(100, Math.max(0, Math.round((lower / (total - 1)) * 100)))
}

/** Top N players sorted by actual score descending for the Hall of Fame. */
export function topLeaderboardEntries(
  entries: Iterable<{ id: string; name?: string | null; score: number }>,
  viewerId?: string,
  limit = 5,
): DailyLeaderboardEntry[] {
  const normalized = [...entries]
    .map((e) => ({
      id: e.id,
      name: String(e.name ?? '').trim() || 'Anonymous',
      score: Math.max(0, Math.floor(Number(e.score) || 0)),
    }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      const aYou = viewerId && a.id === viewerId ? 0 : 1
      const bYou = viewerId && b.id === viewerId ? 0 : 1
      if (aYou !== bYou) return aYou - bYou
      return a.name.localeCompare(b.name)
    })

  const allScores = normalized.map((e) => e.score)
  return normalized.slice(0, limit).map((e) => ({
    rank: rankForScore(allScores, e.score),
    name: e.name,
    score: e.score,
    ...(viewerId && e.id === viewerId ? { isYou: true } : {}),
  }))
}

/** Exact median rounded to the nearest ones place. Null when fewer than 3 scores. */
export function medianScore(scores: Iterable<number>): number | null {
  const sorted = [...scores]
    .map((n) => Math.max(0, Number(n) || 0))
    .filter((n) => Number.isFinite(n))
    .sort((a, b) => a - b)
  if (sorted.length < 3) return null
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 1) return Math.round(sorted[mid]!)
  return Math.round((sorted[mid - 1]! + sorted[mid]!) / 2)
}

/** Mean letter length of a player's found words. Null when empty. */
export function averageWordLength(words: Iterable<string>): number | null {
  let letters = 0
  let count = 0
  for (const raw of words) {
    const clean = String(raw ?? '').trim()
    if (!clean) continue
    letters += clean.length
    count += 1
  }
  if (count === 0) return null
  return letters / count
}

/** Arithmetic mean of positive finite numbers (e.g. per-player average word lengths). */
export function meanPositive(values: Iterable<number>): number | null {
  let sum = 0
  let count = 0
  for (const raw of values) {
    const n = Number(raw)
    if (!Number.isFinite(n) || n <= 0) continue
    sum += n
    count += 1
  }
  if (count === 0) return null
  return Math.round((sum / count) * 1000) / 1000
}

/** Percentage difference between a player's average word length and today's field average. */
export function wordLengthDiff(
  yours: number,
  fieldAverage: number,
): { percent: number; direction: 'longer' | 'shorter' | 'same' } | null {
  if (
    !Number.isFinite(yours) ||
    !Number.isFinite(fieldAverage) ||
    yours <= 0 ||
    fieldAverage <= 0
  ) {
    return null
  }
  const rawPct = ((yours - fieldAverage) / fieldAverage) * 100
  const percent = Math.round(Math.abs(rawPct))
  if (percent === 0) return { percent: 0, direction: 'same' }
  return { percent, direction: rawPct > 0 ? 'longer' : 'shorter' }
}

/** Whole-word difference between a player's word count and today's average player. */
export function wordCountDiff(
  yours: number,
  fieldAverage: number,
): { diff: number; direction: 'more' | 'fewer' | 'same' } | null {
  if (!Number.isFinite(yours) || !Number.isFinite(fieldAverage) || yours < 0 || fieldAverage < 0) {
    return null
  }
  const delta = Math.round(yours) - Math.round(fieldAverage)
  if (delta === 0) return { diff: 0, direction: 'same' }
  return { diff: Math.abs(delta), direction: delta > 0 ? 'more' : 'fewer' }
}

/** Highest score in the set, or null when empty. */
export function highScoreOf(scores: Iterable<number>): number | null {
  let max: number | null = null
  for (const raw of scores) {
    const n = Math.max(0, Math.round(Number(raw) || 0))
    if (!Number.isFinite(n)) continue
    if (max == null || n > max) max = n
  }
  return max
}

/**
 * Build a stats view that includes the local player's score when it is missing
 * from the server field (failed submit / race). Fixes "#4 of 3" and a
 * zero-height "your score" bar on the frequency chart.
 */
export function ensurePlayerInDailyStats(
  stats: DailyStatsPayload,
  score: number,
  playerName?: string,
  playerAvgWordLength?: number | null,
  playerWordCount?: number | null,
): DailyStatsPayload {
  const safeScore = Math.max(0, Math.floor(Number(score) || 0))
  const cleanName = String(playerName ?? '').trim() || 'You'
  const validAvgLen =
    playerAvgWordLength != null &&
    Number.isFinite(playerAvgWordLength) &&
    playerAvgWordLength > 0
      ? playerAvgWordLength
      : null
  const validWordCount =
    playerWordCount != null &&
    Number.isFinite(playerWordCount) &&
    playerWordCount >= 0
      ? Math.floor(playerWordCount)
      : null
  const bucket = stats.buckets.find(
    (b) => safeScore >= b.min && safeScore < b.max,
  )
  const missingFromChart = !bucket || bucket.count <= 0
  const rankPastTotal =
    stats.rank != null && stats.total > 0 && stats.rank > stats.total
  const emptyField =
    stats.total <= 0 && stats.buckets.every((b) => b.count <= 0)

  if (!missingFromChart && !rankPastTotal && !emptyField) {
    let next = stats
    if (
      validAvgLen != null &&
      (next.averageWordLength == null || (next.wordLengthPlayerCount ?? 0) === 0)
    ) {
      next = {
        ...next,
        averageWordLength: Math.round(validAvgLen * 1000) / 1000,
        wordLengthPlayerCount: 1,
      }
    }
    if (
      validWordCount != null &&
      (next.averageWordCount == null || (next.wordCountPlayerCount ?? 0) === 0)
    ) {
      next = {
        ...next,
        averageWordCount: validWordCount,
        wordCountPlayerCount: 1,
      }
    }
    return next
  }

  const counts: Record<string, number> = {}
  for (const b of stats.buckets) {
    if (b.count > 0) counts[String(b.min)] = b.count
  }
  const key = String(scoreBucketMin(safeScore))
  counts[key] = (counts[key] ?? 0) + 1

  const scoresForMath = Object.entries(counts).flatMap(([min, c]) => {
    const m = Number(min)
    if (m === scoreBucketMin(safeScore) && c > 0) {
      return [safeScore, ...Array.from({ length: c - 1 }, () => m)]
    }
    return Array.from({ length: c }, () => m)
  })
  const total = scoresForMath.length

  const existingBoard = stats.leaderboard ?? []
  const alreadyOnBoard = existingBoard.some((e) => e.isYou)
  const mergedEntries = alreadyOnBoard
    ? existingBoard.map((e, i) => ({
        id: e.isYou ? '__you' : `p-${i}`,
        name: e.name,
        score: e.score,
      }))
    : [
        ...existingBoard.map((e, i) => ({
          id: `p-${i}`,
          name: e.name,
          score: e.score,
        })),
        { id: '__you', name: cleanName, score: safeScore },
      ]

  const prevLenCount = stats.wordLengthPlayerCount ?? 0
  const prevAvgLen = stats.averageWordLength ?? null
  let nextAvgLen = prevAvgLen
  let nextLenCount = prevLenCount
  if (validAvgLen != null) {
    if (prevAvgLen != null && prevLenCount > 0) {
      nextLenCount = prevLenCount + 1
      nextAvgLen =
        Math.round(((prevAvgLen * prevLenCount + validAvgLen) / nextLenCount) * 1000) /
        1000
    } else {
      nextLenCount = 1
      nextAvgLen = Math.round(validAvgLen * 1000) / 1000
    }
  }

  const prevWordCountPlayers = stats.wordCountPlayerCount ?? 0
  const prevAvgWords = stats.averageWordCount ?? null
  let nextAvgWords = prevAvgWords
  let nextWordCountPlayers = prevWordCountPlayers
  if (validWordCount != null) {
    if (prevAvgWords != null && prevWordCountPlayers > 0) {
      nextWordCountPlayers = prevWordCountPlayers + 1
      nextAvgWords = Math.round(
        (prevAvgWords * prevWordCountPlayers + validWordCount) /
          nextWordCountPlayers,
      )
    } else {
      nextWordCountPlayers = 1
      nextAvgWords = validWordCount
    }
  }

  return {
    ...stats,
    total,
    buckets: bucketsFromCounts(counts),
    rank: Math.min(rankForScore(scoresForMath, safeScore), total),
    average: averageScore(scoresForMath),
    median: medianScore(scoresForMath),
    highScore: highScoreOf(scoresForMath),
    betterThanPercent: betterThanPercent(scoresForMath, safeScore),
    leaderboard: topLeaderboardEntries(mergedEntries, '__you', 5),
    averageWordLength: nextAvgLen,
    wordLengthPlayerCount: nextLenCount,
    averageWordCount: nextAvgWords,
    wordCountPlayerCount: nextWordCountPlayers,
  }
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
