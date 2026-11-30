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

  const recentPops = scorePops.slice(-4)

  return (
    <div className="relative mx-auto w-full max-w-lg space-y-2 sm:space-y-3">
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
          <div className="relative inline-flex items-center justify-end">
            {/* Absolute so +N chips never change HUD height when they appear/clear */}
            <span className="pointer-events-none absolute right-full top-1/2 mr-1.5 flex -translate-y-1/2 items-center gap-1">
              {(popsByPlayer.get(yourId ?? '') ?? []).slice(-2).map((pop) => (
                <ScorePopBubble key={pop.id} pop={pop} prominent />
              ))}
            </span>
            <p className="font-display text-2xl tabular-nums text-ink sm:text-3xl">
              {you?.score ?? 0}
            </p>
          </div>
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

      {/* Fixed-height strip — opponent pops overlay here without shifting the board */}
      <div className="relative flex h-8 items-center justify-between gap-2">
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
        <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-center gap-1 sm:hidden">
          {recentPops
            .filter((p) => p.playerId !== yourId)
            .slice(-3)
            .map((pop) => (
              <ScorePopBubble key={pop.id} pop={pop} />
            ))}
        </div>
        <button
          type="button"
          className="relative z-10 min-h-9 rounded-lg px-2 text-xs font-semibold text-ink/60 underline-offset-2 hover:underline sm:hidden"
          onClick={() => setStandingsOpen((o) => !o)}
          aria-expanded={standingsOpen}
        >
          {standingsOpen ? 'Hide scores' : 'Scores'}
        </button>
      </div>

      {/* Mobile standings overlay the board instead of pushing it */}
      <ul
        className={`z-20 flex-col gap-1 ${
          standingsOpen
            ? 'absolute left-0 right-0 top-full mt-1 flex rounded-xl bg-cream/95 p-2 shadow-lg ring-1 ring-ink/10'
            : 'hidden'
        } sm:static sm:mt-0 sm:flex sm:bg-transparent sm:p-0 sm:shadow-none sm:ring-0`}
      >
        {ranked.map((p) => {
          const isDanger = p.id === dangerId && p.status === 'active'
          const pulse = isDanger && inDangerZone
          const pops = popsByPlayer.get(p.id) ?? []
          return (
            <li
              key={p.id}
              className={`relative flex min-h-9 items-center justify-between gap-2 rounded-lg px-3 py-1.5 text-sm sm:min-h-10 sm:py-2 ${
                pulse
                  ? 'animate-pulse bg-danger/15 text-danger'
                  : p.status === 'eliminated'
                    ? 'bg-ink/5 text-ink/40'
                    : 'bg-white/50 text-ink'
              }`}
            >
              <span
                className={`min-w-0 truncate font-medium ${
                  p.status === 'eliminated' ? 'line-through' : ''
                }`}
              >
                {p.name}
                {p.id === yourId ? ' · you' : ''}
                {isDanger && p.status === 'active' ? ' ⚠' : ''}
              </span>
              <span className="relative ml-2 flex shrink-0 items-center justify-end">
                <span className="pointer-events-none absolute right-full top-1/2 mr-1 hidden -translate-y-1/2 items-center gap-1 sm:flex">
                  {pops.slice(-2).map((pop) => (
                    <ScorePopBubble
                      key={pop.id}
                      pop={pop}
                      prominent={p.id === yourId}
                    />
                  ))}
                </span>
                <span className="tabular-nums font-semibold">{p.score}</span>
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
