import {
  bucketsFromCounts,
  dailyDateKey,
  ensurePlayerInDailyStats,
  type DailyLeaderboardEntry,
  type DailyStatsPayload,
  type ScoreBucket,
} from '../shared/dailyChallenge'
import { resolvePartyHost } from './partyHost'
import { dailyClientId } from './dailyStorage'

function partyHttpBase(): string | null {
  const host = resolvePartyHost()
  if (!host) return null
  const secure =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || host.includes('workers.dev'))
  return `${secure ? 'https' : 'http'}://${host}`
}

function parseStatsPayload(
  data: {
    date?: string
    total?: number
    buckets?: ScoreBucket[]
    counts?: Record<string, number>
    rank?: number | null
    average?: number | null
    median?: number | null
    highScore?: number | null
    betterThanPercent?: number | null
    leaderboard?: DailyLeaderboardEntry[]
    averageWordLength?: number | null
    wordLengthPlayerCount?: number
    averageWordCount?: number | null
    wordCountPlayerCount?: number
  },
  fallbackDate: string,
): DailyStatsPayload {
  const buckets =
    Array.isArray(data.buckets) && data.buckets.length > 0
      ? data.buckets
      : bucketsFromCounts(data.counts ?? {})
  const rank =
    data.rank == null || !Number.isFinite(Number(data.rank))
      ? null
      : Math.max(1, Math.floor(Number(data.rank)))
  const total = Number(data.total) || 0
  const averageRaw = data.average
  const average =
    averageRaw == null || !Number.isFinite(Number(averageRaw)) || total < 1
      ? null
      : Math.max(0, Math.round(Number(averageRaw)))
  const medianRaw = data.median ?? data.average
  const median =
    medianRaw == null || !Number.isFinite(Number(medianRaw)) || total < 3
      ? null
      : Math.max(0, Math.round(Number(medianRaw)))
  const highRaw = data.highScore
  const highScore =
    highRaw == null || !Number.isFinite(Number(highRaw)) || total < 1
      ? null
      : Math.max(0, Math.round(Number(highRaw)))
  const pctRaw = data.betterThanPercent
  const betterThanPercent =
    pctRaw == null || !Number.isFinite(Number(pctRaw)) || total <= 1
      ? null
      : Math.min(100, Math.max(0, Math.round(Number(pctRaw))))
  const leaderboard: DailyLeaderboardEntry[] = Array.isArray(data.leaderboard)
    ? data.leaderboard
        .filter(
          (entry): entry is DailyLeaderboardEntry =>
            entry != null &&
            typeof entry.name === 'string' &&
            Number.isFinite(Number(entry.score)),
        )
        .slice(0, 5)
        .map((entry, idx) => ({
          rank: Number.isFinite(Number(entry.rank))
            ? Math.max(1, Math.floor(Number(entry.rank)))
            : idx + 1,
          name: entry.name.trim() || 'Anonymous',
          score: Math.max(0, Math.floor(Number(entry.score))),
          ...(entry.isYou ? { isYou: true } : {}),
        }))
    : []
  const avgLenRaw = data.averageWordLength
  const averageWordLength =
    avgLenRaw == null || !Number.isFinite(Number(avgLenRaw)) || Number(avgLenRaw) <= 0
      ? null
      : Math.round(Number(avgLenRaw) * 1000) / 1000
  const wordLengthPlayerCount = Math.max(
    0,
    Math.floor(Number(data.wordLengthPlayerCount) || (averageWordLength != null ? 1 : 0)),
  )
  const avgWordsRaw = data.averageWordCount
  const averageWordCount =
    avgWordsRaw == null || !Number.isFinite(Number(avgWordsRaw)) || Number(avgWordsRaw) < 0
      ? null
      : Math.round(Number(avgWordsRaw))
  const wordCountPlayerCount = Math.max(
    0,
    Math.floor(Number(data.wordCountPlayerCount) || (averageWordCount != null ? 1 : 0)),
  )
  const parsed: DailyStatsPayload = {
    date: data.date ?? fallbackDate,
    total,
    buckets,
    rank,
    average,
    median,
    highScore,
    betterThanPercent,
    leaderboard,
    averageWordLength,
    wordLengthPlayerCount,
    averageWordCount,
    wordCountPlayerCount,
  }
  return parsed
}

export async function fetchDailyStats(
  date = dailyDateKey(),
  score?: number,
  name?: string,
  avgWordLength?: number | null,
  wordCount?: number | null,
): Promise<DailyStatsPayload> {
  const base = partyHttpBase()
  if (!base) {
    const empty: DailyStatsPayload = {
      date,
      total: 0,
      buckets: [],
      rank: null,
      average: null,
      median: null,
      highScore: null,
      betterThanPercent: null,
      leaderboard: [],
      averageWordLength: null,
      wordLengthPlayerCount: 0,
      averageWordCount: null,
      wordCountPlayerCount: 0,
    }
    return score != null
      ? ensurePlayerInDailyStats(empty, score, name, avgWordLength, wordCount)
      : empty
  }

  const params = new URLSearchParams({ date })
  if (score != null) params.set('score', String(score))
  if (name?.trim()) params.set('name', name.trim().slice(0, 24))
  if (
    avgWordLength != null &&
    Number.isFinite(avgWordLength) &&
    avgWordLength > 0
  ) {
    params.set('avgWordLength', String(Math.round(avgWordLength * 1000) / 1000))
  }
  if (wordCount != null && Number.isFinite(wordCount) && wordCount >= 0) {
    params.set('wordCount', String(Math.floor(wordCount)))
  }
  params.set('clientId', dailyClientId())
  const res = await fetch(`${base}/daily/stats?${params}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error('Could not load daily stats')
  const parsed = parseStatsPayload(
    (await res.json()) as Parameters<typeof parseStatsPayload>[0],
    date,
  )
  return score != null
    ? ensurePlayerInDailyStats(parsed, score, name, avgWordLength, wordCount)
    : parsed
}

export async function submitDailyScore(
  score: number,
  date = dailyDateKey(),
  name?: string,
  avgWordLength?: number | null,
  wordCount?: number | null,
): Promise<DailyStatsPayload> {
  const base = partyHttpBase()
  if (!base) {
    const empty: DailyStatsPayload = {
      date,
      total: 0,
      buckets: [],
      rank: null,
      average: null,
      median: null,
      highScore: null,
      betterThanPercent: null,
      leaderboard: [],
      averageWordLength: null,
      wordLengthPlayerCount: 0,
      averageWordCount: null,
      wordCountPlayerCount: 0,
    }
    return ensurePlayerInDailyStats(empty, score, name, avgWordLength, wordCount)
  }

  const safeAvgLen =
    avgWordLength != null &&
    Number.isFinite(avgWordLength) &&
    avgWordLength > 0
      ? Math.round(avgWordLength * 1000) / 1000
      : undefined
  const safeWordCount =
    wordCount != null && Number.isFinite(wordCount) && wordCount >= 0
      ? Math.floor(wordCount)
      : undefined

  const res = await fetch(`${base}/daily/score`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      date,
      score,
      clientId: dailyClientId(),
      ...(name?.trim() ? { name: name.trim().slice(0, 24) } : {}),
      ...(safeAvgLen != null ? { avgWordLength: safeAvgLen } : {}),
      ...(safeWordCount != null ? { wordCount: safeWordCount } : {}),
    }),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error('Could not submit daily score')
  const parsed = parseStatsPayload(
    (await res.json()) as Parameters<typeof parseStatsPayload>[0],
    date,
  )
  return ensurePlayerInDailyStats(parsed, score, name, avgWordLength, wordCount)
}
