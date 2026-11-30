import { useEffect, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { playCountdownTick, playDangerPulse } from '../lib/audio'
import { WAVE_DURATION_MS } from '../shared/types'
import { ScorePopBubble } from './ScorePopBubble'

function useNow(active: boolean, interval = 100) {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (!active) return
    const id = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(id)
  }, [active, interval])
  return now
}

export function EliminationHud() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const muted = useGameStore((s) => s.muted)
  const toggleMute = useGameStore((s) => s.toggleMute)
  const scorePops = useGameStore((s) => s.scorePops)
  const pruneScorePops = useGameStore((s) => s.pruneScorePops)

  const ticking =
    state?.phase === 'playing' || state?.phase === 'countdown'
  const now = useNow(!!ticking)
  const [lastTickSec, setLastTickSec] = useState<number | null>(null)
  const [standingsOpen, setStandingsOpen] = useState(false)

  const isCountdown = state?.phase === 'countdown'
  const endsAt = isCountdown ? state?.countdownEndsAt ?? 0 : state?.waveEndsAt ?? 0
  const remainingMs = Math.max(0, endsAt - now)
  const remainingSec = Math.ceil(remainingMs / 1000)
  const waveProgress = isCountdown
    ? remainingMs / 3000
    : remainingMs / WAVE_DURATION_MS
  const inDangerZone = !isCountdown && remainingSec <= 10 && remainingSec > 0

  useEffect(() => {
    if (!ticking || !state) return
    if (remainingSec !== lastTickSec) {
      setLastTickSec(remainingSec)
      if (isCountdown && remainingSec > 0) playCountdownTick()
      if (inDangerZone && remainingSec <= 10 && remainingSec > 0) playDangerPulse()
    }
  }, [remainingSec, lastTickSec, ticking, isCountdown, inDangerZone, state])

  useEffect(() => {
    if (scorePops.length === 0) return
    const id = window.setInterval(() => pruneScorePops(), 200)
    return () => clearInterval(id)
  }, [scorePops.length, pruneScorePops])

  // Auto-expand standings briefly when someone scores (so bubbles are visible on mobile)
  useEffect(() => {
    if (scorePops.length === 0) return
    setStandingsOpen(true)
  }, [scorePops.length])

  if (!state) return null

  const active = [...state.players.filter((p) => p.status === 'active')].sort(
    (a, b) => {
      if (a.score !== b.score) return a.score - b.score
      if (a.wordsFound.length !== b.wordsFound.length)
        return a.wordsFound.length - b.wordsFound.length
      if (a.longestWord.length !== b.longestWord.length)
        return a.longestWord.length - b.longestWord.length
      return b.lastScoreAt - a.lastScoreAt
    },
  )

  const dangerId = active.length > 1 ? active[0]?.id : null
  const you = state.players.find((p) => p.id === yourId)
  const ranked = [...state.players].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return b.score - a.score
  })

  const popsByPlayer = new Map<string, typeof scorePops>()
  for (const pop of scorePops) {
    const list = popsByPlayer.get(pop.playerId) ?? []
    list.push(pop)
    popsByPlayer.set(pop.playerId, list)
  }

  return (
    <div className="mx-auto w-full max-w-lg space-y-2 sm:space-y-3">
      <div className="flex items-center gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-widest text-ink/45 sm:text-xs">
            {isCountdown ? 'Get ready' : `Wave ${state.wave}`}
          </p>
          <p
            className={`font-display text-2xl tabular-nums sm:text-3xl ${
              inDangerZone ? 'animate-pulse text-danger' : 'text-ink'
            }`}
          >
            {isCountdown ? remainingSec : `${remainingSec}s`}
          </p>
        </div>
        <div className="min-w-0 flex-1 text-right">
          <p className="text-[10px] uppercase tracking-widest text-ink/45 sm:text-xs">
            Score
          </p>
          <p className="font-display text-2xl tabular-nums text-ink sm:text-3xl">
            {you?.score ?? 0}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleMute}
          className="min-h-11 min-w-11 shrink-0 rounded-lg border border-ink/10 bg-white/60 px-2 text-[10px] font-semibold uppercase tracking-wide text-ink/70 sm:px-3 sm:text-xs"
          aria-label={muted ? 'Unmute' : 'Mute'}
        >
          {muted ? 'Muted' : 'Sound'}
        </button>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ${
            inDangerZone ? 'bg-danger' : 'bg-ember'
          }`}
          style={{ width: `${Math.max(0, Math.min(100, waveProgress * 100))}%` }}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        {dangerId && !isCountdown ? (
          <p
            className={`truncate text-xs sm:text-sm ${
              inDangerZone ? 'font-semibold text-danger' : 'text-ink/55'
            }`}
          >
            Danger:{' '}
            {state.players.find((p) => p.id === dangerId)?.name ?? '—'}
          </p>
        ) : (
          <p className="text-xs text-ink/45 sm:text-sm">
            {state.players.filter((p) => p.status === 'active').length} alive
          </p>
        )}
        <button
          type="button"
          className="min-h-9 rounded-lg px-2 text-xs font-semibold text-ink/60 underline-offset-2 hover:underline sm:hidden"
          onClick={() => setStandingsOpen((o) => !o)}
          aria-expanded={standingsOpen}
        >
          {standingsOpen ? 'Hide scores' : 'Scores'}
        </button>
      </div>

      <ul
        className={`flex-col gap-1 ${
          standingsOpen ? 'flex' : 'hidden'
        } sm:flex`}
      >
        {ranked.map((p) => {
          const isDanger = p.id === dangerId && p.status === 'active'
          const pulse = isDanger && inDangerZone
          const pops = popsByPlayer.get(p.id) ?? []
          return (
            <li
              key={p.id}
              className={`flex items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm sm:py-2 ${
                pulse
                  ? 'animate-pulse bg-danger/15 text-danger'
                  : p.status === 'eliminated'
                    ? 'bg-ink/5 text-ink/40'
                    : 'bg-white/50 text-ink'
              }`}
            >
              <span
                className={`flex min-w-0 items-center gap-1.5 ${
                  p.status === 'eliminated' ? 'line-through' : ''
                }`}
              >
                <span className="truncate font-medium">
                  {p.name}
                  {p.id === yourId ? ' · you' : ''}
                  {isDanger && p.status === 'active' ? ' ⚠' : ''}
                </span>
                <span className="flex shrink-0 items-center gap-1">
                  {pops.slice(-2).map((pop) => (
                    <ScorePopBubble
                      key={pop.id}
                      pop={pop}
                      prominent={p.id === yourId}
                    />
                  ))}
                </span>
              </span>
              <span className="ml-2 shrink-0 tabular-nums font-semibold">
                {p.score}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
