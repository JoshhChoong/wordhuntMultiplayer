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
  const youInDanger =
    !isCountdown &&
    !!yourId &&
    yourId === dangerId &&
    you?.status === 'active'
  const youDangerPulse =
    youInDanger && remainingSec <= 30 && remainingSec > 0
      ? remainingSec <= 10
        ? 'urgent'
        : 'warn'
      : null
  const ranked = [...state.players].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1
    return b.score - a.score
  })

  const popsByPlayer = new Map<string, typeof scorePops>()
  /** Latest 5/6/7+ pop flash per player — mint / forest / cyan (cyan wins ties) */
  const wordFlashByPlayer = new Map<
    string,
    { id: string; tier: 'mint' | 'forest' | 'cyan' }
  >()
  const flashTier = (wordLen: number): 'mint' | 'forest' | 'cyan' | null => {
    if (wordLen >= 7) return 'cyan'
    if (wordLen === 6) return 'forest'
    if (wordLen === 5) return 'mint'
    return null
  }
  const tierRank = { mint: 1, forest: 2, cyan: 3 }
  for (const pop of scorePops) {
    const list = popsByPlayer.get(pop.playerId) ?? []
    list.push(pop)
    popsByPlayer.set(pop.playerId, list)
    const tier = flashTier(pop.wordLen)
    if (!tier) continue
    const prev = wordFlashByPlayer.get(pop.playerId)
    if (!prev || tierRank[tier] >= tierRank[prev.tier]) {
      wordFlashByPlayer.set(pop.playerId, { id: pop.id, tier })
    }
  }

  return (
    // overflow-x clip: absolute +N chips must never create a page scrollbar (that shifts the grid)
    <div className="relative mx-auto w-full max-w-lg overflow-x-clip space-y-2 sm:space-y-3">
      <div className="flex h-[3.25rem] items-center gap-2 sm:h-14 sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10px] uppercase tracking-widest text-ink/45 sm:text-xs">
            {isCountdown ? 'Get ready' : `Wave ${state.wave}`}
          </p>
          <p
            className={`font-display text-2xl leading-none tabular-nums sm:text-3xl ${
              inDangerZone ? 'animate-pulse text-danger' : 'text-ink'
            }`}
          >
            {isCountdown ? remainingSec : `${remainingSec}s`}
          </p>
        </div>
        <div className="relative min-w-0 flex-1 overflow-hidden text-right">
          <p className="text-[10px] uppercase tracking-widest text-ink/45 sm:text-xs">
            Score
          </p>
          <p className="font-display text-2xl leading-none tabular-nums text-ink sm:text-3xl">
            {you?.score ?? 0}
          </p>
          {/* Float over score — never participates in layout */}
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center gap-1">
            {(popsByPlayer.get(yourId ?? '') ?? []).slice(-2).map((pop) => (
              <ScorePopBubble key={pop.id} pop={pop} prominent />
            ))}
          </span>
        </div>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ${
            inDangerZone ? 'bg-danger' : 'bg-ember'
          }`}
          style={{ width: `${Math.max(0, Math.min(100, waveProgress * 100))}%` }}
        />
      </div>

      <div className="relative flex h-8 items-center justify-between gap-2 overflow-hidden">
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
          className="relative z-10 min-h-9 rounded-lg px-2 text-xs font-semibold text-ink/60 underline-offset-2 hover:underline sm:hidden"
          onClick={() => setStandingsOpen((o) => !o)}
          aria-expanded={standingsOpen}
        >
          {standingsOpen ? 'Hide scores' : 'Scores'}
        </button>
      </div>

      <ul
        className={`z-20 flex-col gap-1 overflow-x-clip ${
          standingsOpen
            ? 'absolute left-0 right-0 top-full mt-1 flex rounded-xl bg-cream/95 p-2 shadow-lg ring-1 ring-ink/10'
            : 'hidden'
        } sm:static sm:mt-0 sm:flex sm:bg-transparent sm:p-0 sm:shadow-none sm:ring-0`}
      >
        {ranked.map((p) => {
          const isDanger = p.id === dangerId && p.status === 'active'
          const selfPulse = p.id === yourId ? youDangerPulse : null
          const wordFlash = wordFlashByPlayer.get(p.id)
          const pops = popsByPlayer.get(p.id) ?? []
          const flashClass =
            wordFlash?.tier === 'cyan'
              ? 'word-flash-cyan'
              : wordFlash?.tier === 'forest'
                ? 'word-flash-forest'
                : wordFlash?.tier === 'mint'
                  ? 'word-flash-mint'
                  : null
          return (
            <li
              key={wordFlash ? `${p.id}-${wordFlash.id}` : p.id}
              className={`relative flex h-9 items-center justify-between gap-2 overflow-hidden rounded-lg px-3 text-sm sm:h-10 ${
                flashClass
                  ? flashClass
                  : selfPulse === 'urgent'
                    ? 'you-danger-pulse-urgent'
                    : selfPulse === 'warn'
                      ? 'you-danger-pulse'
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
              {/* Overlay chips inside the fixed-height row — cannot resize the row or page */}
              <span className="pointer-events-none absolute inset-y-0 right-12 hidden items-center gap-1 sm:flex">
                {pops.slice(-2).map((pop) => (
                  <ScorePopBubble
                    key={pop.id}
                    pop={pop}
                    prominent={p.id === yourId}
                  />
                ))}
              </span>
              <span className="relative z-[1] ml-2 w-10 shrink-0 text-right tabular-nums font-semibold">
                {p.score}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
