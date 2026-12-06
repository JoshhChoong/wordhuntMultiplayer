import { useEffect, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { playCountdownTick, playDangerPulse } from '../lib/audio'
import { useNow } from '../lib/useNow'
import { pickEliminationVictim } from '../shared/elimination'
import { COUNTDOWN_MS, WAVE_DURATION_MS, type ScorePop } from '../shared/types'
import { ScorePopBubble } from './ScorePopBubble'

/** Row flash for a long word, by its length (7 stands for 7 or more) */
const WORD_FLASH: Record<number, string> = {
  5: 'word-flash-mint',
  6: 'word-flash-forest',
  7: 'word-flash-cyan',
}

export function EliminationHud() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const scorePops = useGameStore((s) => s.scorePops)
  const pruneScorePops = useGameStore((s) => s.pruneScorePops)
  const clockOffsetMs = useGameStore((s) => s.clockOffsetMs)

  const ticking =
    state?.phase === 'playing' || state?.phase === 'countdown'
  const localNow = useNow(!!ticking)
  // Align to server clock — phone clocks are often skewed vs Workers
  const now = localNow + clockOffsetMs
  const [lastTickSec, setLastTickSec] = useState<number | null>(null)

  const isCountdown = state?.phase === 'countdown'
  const endsAt = isCountdown ? state?.countdownEndsAt ?? 0 : state?.waveEndsAt ?? 0
  const remainingMs = Math.max(0, endsAt - now)
  const remainingSec = Math.ceil(remainingMs / 1000)
  const waveProgress =
    remainingMs / (isCountdown ? COUNTDOWN_MS : WAVE_DURATION_MS)
  const inDangerZone = !isCountdown && remainingSec <= 10 && remainingSec > 0

  // One sound per second that passes
  useEffect(() => {
    if (!ticking || !state) return
    if (remainingSec !== lastTickSec) {
      setLastTickSec(remainingSec)
      if (isCountdown && remainingSec > 0) playCountdownTick()
      if (inDangerZone) playDangerPulse()
    }
  }, [remainingSec, lastTickSec, ticking, isCountdown, inDangerZone, state])

  useEffect(() => {
    if (scorePops.length === 0) return
    const id = window.setInterval(() => pruneScorePops(), 200)
    return () => clearInterval(id)
  }, [scorePops.length, pruneScorePops])

  if (!state) return null

  const aliveCount = state.players.filter((p) => p.status === 'active').length
  // Whoever would go out if the wave ended now. With one player left, nobody is in danger.
  const danger = aliveCount > 1 ? pickEliminationVictim(state.players) : null
  const dangerId = danger?.id ?? null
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

  const popsByPlayer = new Map<string, ScorePop[]>()
  /** Each player's flash: their longest recent word, the newest one on a tie */
  const flashByPlayer = new Map<string, { id: string; tier: number }>()
  for (const pop of scorePops) {
    popsByPlayer.set(pop.playerId, [...(popsByPlayer.get(pop.playerId) ?? []), pop])
    const tier = Math.min(pop.wordLen, 7)
    if (!WORD_FLASH[tier]) continue
    const prev = flashByPlayer.get(pop.playerId)
    if (!prev || tier >= prev.tier) {
      flashByPlayer.set(pop.playerId, { id: pop.id, tier })
    }
  }

  return (
    // overflow-x clip: absolute +N chips must never create a page scrollbar (that shifts the grid)
    <div className="relative mx-auto flex min-h-0 w-full max-w-lg flex-col gap-2 overflow-x-clip sm:gap-3">
      <div className="flex h-[3.25rem] shrink-0 items-center gap-2 sm:h-14 sm:gap-3">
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

      <div className="h-1.5 shrink-0 overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full rounded-full transition-[width] duration-100 ${
            inDangerZone ? 'bg-danger' : 'bg-ember'
          }`}
          style={{ width: `${Math.max(0, Math.min(100, waveProgress * 100))}%` }}
        />
      </div>

      <div className="relative flex h-6 shrink-0 items-center gap-2 overflow-hidden sm:h-8">
        {danger && !isCountdown ? (
          <p
            className={`truncate text-xs sm:text-sm ${
              inDangerZone ? 'font-semibold text-danger' : 'text-ink/55'
            }`}
          >
            Danger: {danger.name}
          </p>
        ) : (
          <p className="text-xs text-ink/45 sm:text-sm">{aliveCount} alive</p>
        )}
      </div>

      {/* Two per row above the board (ranked left to right, then down), one per row
          beside it. Always visible; on a screen too short for every row it scrolls,
          so the wave timer and the board both stay on screen */}
      <ul className="grid min-h-8 grid-cols-2 gap-1 overflow-x-clip overflow-y-auto short:grid-cols-1">
        {ranked.map((p) => {
          const selfPulse = p.id === yourId ? youDangerPulse : null
          const flash = flashByPlayer.get(p.id)
          const pops = popsByPlayer.get(p.id) ?? []
          const struck = p.status === 'eliminated' ? 'line-through' : ''
          return (
            <li
              // A new flash remounts the row, which restarts its animation
              key={flash ? `${p.id}-${flash.id}` : p.id}
              className={`relative flex h-8 items-center justify-between gap-2 overflow-hidden rounded-lg px-3 text-sm sm:h-10 short:max-sm:h-9 ${
                flash
                  ? WORD_FLASH[flash.tier]
                  : selfPulse === 'urgent'
                    ? 'you-danger-pulse-urgent'
                    : selfPulse === 'warn'
                      ? 'you-danger-pulse'
                      : p.status === 'eliminated'
                        ? 'bg-ink/5 text-ink/40'
                        : 'bg-white/50 text-ink'
              }`}
            >
              {/* Only the name gives way in a narrow cell: the markers always show */}
              <span className="flex min-w-0 gap-1 font-medium">
                <span className={`truncate ${struck}`}>{p.name}</span>
                {p.id === yourId && <span className={`shrink-0 ${struck}`}>· you</span>}
                {p.id === dangerId && <span className="shrink-0">⚠</span>}
              </span>
              {/* Overlay chips inside the fixed-height row — cannot resize the row or page.
                  A half-width cell has room for the newest one only. */}
              <span className="pointer-events-none absolute inset-y-0 right-12 flex items-center gap-1 [&>*:not(:last-child)]:hidden short:[&>*:not(:last-child)]:inline-flex">
                {pops.slice(-2).map((pop) => (
                  <ScorePopBubble
                    key={pop.id}
                    pop={pop}
                    prominent={p.id === yourId}
                  />
                ))}
              </span>
              <span className="relative z-[1] w-10 shrink-0 text-right tabular-nums font-semibold">
                {p.score}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
