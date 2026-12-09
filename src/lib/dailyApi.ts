import {
  bucketsFromCounts,
  dailyDateKey,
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
    median?: number | null
    highScore?: number | null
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
  const medianRaw = data.median
  const median =
    medianRaw == null || !Number.isFinite(Number(medianRaw)) || total < 3
      ? null
      : Math.max(0, Math.round(Number(medianRaw)))
  const highRaw = data.highScore
  const highScore =
    highRaw == null || !Number.isFinite(Number(highRaw)) || total < 1
      ? null
      : Math.max(0, Math.round(Number(highRaw)))
  return {
    date: data.date ?? fallbackDate,
    total,
    buckets,
    rank,
    median,
    highScore,
  }
}

export async function fetchDailyStats(
  date = dailyDateKey(),
  score?: number,
): Promise<DailyStatsPayload> {
  const base = partyHttpBase()
  if (!base)
    return { date, total: 0, buckets: [], rank: null, median: null, highScore: null }

  const params = new URLSearchParams({ date })
  if (score != null) params.set('score', String(score))
  const res = await fetch(`${base}/daily/stats?${params}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!res.ok) throw new Error('Could not load daily stats')
  return parseStatsPayload((await res.json()) as Parameters<typeof parseStatsPayload>[0], date)
}

export async function submitDailyScore(
  score: number,
  date = dailyDateKey(),
): Promise<DailyStatsPayload> {
  const base = partyHttpBase()
  if (!base)
    return { date, total: 0, buckets: [], rank: null, median: null, highScore: null }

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
    }),
    cache: 'no-store',
  })
  if (!res.ok) throw new Error('Could not submit daily score')
  return parseStatsPayload((await res.json()) as Parameters<typeof parseStatsPayload>[0], date)
}
