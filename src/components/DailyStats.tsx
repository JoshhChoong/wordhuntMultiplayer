import { useEffect, useMemo, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { DAILY_PLAYER_ID } from '../shared/dailyChallenge'
import { RoomHeader } from './RoomHeader'
import {
  distinctScoreRanges,
  MARKER_HIGH,
  MARKER_MEDIAN,
  MARKER_YOURS,
  ScoreHistogram,
  type ScoreMarker,
} from './ScoreHistogram'

export function DailyStats() {
  const state = useGameStore((s) => s.state)
  const dailyStats = useGameStore((s) => s.dailyStats)
  const dailyStatsLoading = useGameStore((s) => s.dailyStatsLoading)
  const dailyDate = useGameStore((s) => s.dailyDate)
  const refreshDailyStats = useGameStore((s) => s.refreshDailyStats)
  const shareDailyResult = useGameStore((s) => s.shareDailyResult)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    void refreshDailyStats()
  }, [refreshDailyStats])

  // Refetch when returning to the tab after Eastern midnight
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshDailyStats()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshDailyStats])

  const score =
    state?.players.find((p) => p.id === DAILY_PLAYER_ID)?.score ?? 0
  // Ignore a stale payload from a previous Eastern day
  const statsForToday =
    dailyStats && dailyDate && dailyStats.date === dailyDate ? dailyStats : null
  const buckets = statsForToday?.buckets ?? []
  const median =
    statsForToday?.median ?? statsForToday?.average ?? null
  const highScore = statsForToday?.highScore ?? null

  const markers = useMemo(() => {
    const list: ScoreMarker[] = [{ score, style: MARKER_YOURS }]
    // Median / highest only when ≥3 distinct score ranges are populated
    const spreadOk = distinctScoreRanges(buckets) >= 3
    if (spreadOk && median != null) {
      list.push({ score: median, style: MARKER_MEDIAN })
    }
    if (spreadOk && highScore != null) {
      list.push({ score: highScore, style: MARKER_HIGH })
    }
    return list
  }, [score, median, highScore, buckets])

  const onShare = async () => {
    const ok = await shareDailyResult()
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10">
      <RoomHeader title="How you did" />

      <header className="border-b border-rule pb-5">
        <p className="meta text-center">{dailyDate}</p>
        <div className="mt-3 grid grid-cols-2 items-center gap-4 divide-x divide-rule">
          <div className="text-center">
            <p className="font-headline text-lg italic text-ink sm:text-xl">
              Your score
            </p>
            <p className="mt-1 font-masthead text-4xl font-black tabular-nums text-ink sm:text-5xl">
              {score}
            </p>
            <p className="mt-1 font-headline text-lg italic text-ink sm:text-xl">
              points
            </p>
          </div>
          <div className="px-2 text-center sm:px-3">
            <p className="font-headline text-lg italic text-ink sm:text-xl">
              You ranked
            </p>
            <p className="mt-1 font-masthead text-4xl font-black tabular-nums text-ink sm:text-5xl">
              {statsForToday?.rank != null ? `#${statsForToday.rank}` : '—'}
            </p>
            <p className="mt-1 font-headline text-base italic leading-snug text-ink sm:text-lg">
              {statsForToday?.rank != null && statsForToday.total > 0
                ? `of ${statsForToday.total} player${statsForToday.total === 1 ? '' : 's'} today`
                : dailyStatsLoading
                  ? 'Ranking…'
                  : 'today'}
            </p>
          </div>
        </div>
      </header>

      <button
        type="button"
        onClick={() => void onShare()}
        className={`btn ${copied ? 'btn-ink' : 'btn-primary'}`}
      >
        {copied ? 'Copied!' : 'Share your result'}
      </button>

      <section>
        <h2 className="section-head mb-3">Score distribution</h2>
        {dailyStatsLoading && buckets.length === 0 ? (
          <p className="text-sm italic text-muted">Loading results…</p>
        ) : buckets.length === 0 ? (
          <p className="text-sm italic text-muted">
            No scores for today yet. Check back as more hunters finish.
          </p>
        ) : (
          <div className="border border-rule bg-paper px-2 py-3 sm:px-3">
            <ScoreHistogram buckets={buckets} markers={markers} />
          </div>
        )}
      </section>
    </div>
  )
}
