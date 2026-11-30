import { useEffect, useRef, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { MAX_PLAYERS } from '../shared/types'
import { LobbyChat } from './LobbyChat'

export function Lobby() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const connected = useGameStore((s) => s.connected)
  const connecting = useGameStore((s) => s.connecting)
  const startMatch = useGameStore((s) => s.startMatch)
  const copyInviteLink = useGameStore((s) => s.copyInviteLink)
  const setPrivate = useGameStore((s) => s.setPrivate)
  const kickPlayer = useGameStore((s) => s.kickPlayer)
  const goHome = useGameStore((s) => s.goHome)
  const retryConnect = useGameStore((s) => s.retryConnect)
  const error = useGameStore((s) => s.error)
  const partyHost = useGameStore((s) => s.partyHost)
  const roomCode = useGameStore((s) => s.roomCode)
  const [copied, setCopied] = useState(false)
  const copiedTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (copiedTimer.current) clearTimeout(copiedTimer.current)
    }
  }, [])

  const onCopyInvite = async () => {
    await copyInviteLink()
    setCopied(true)
    if (copiedTimer.current) clearTimeout(copiedTimer.current)
    copiedTimer.current = setTimeout(() => setCopied(false), 1600)
  }

  if (!state) {
    return (
      <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-ink/70">
          {connecting
            ? connected
              ? 'Joining…'
              : 'Connecting…'
            : error
              ? 'Connection problem'
              : 'Connecting…'}
        </p>
        {partyHost && (
          <p className="break-all text-xs text-ink/40">Server: {partyHost}</p>
        )}
        {roomCode && (
          <p className="font-code text-2xl uppercase text-ink">
            {roomCode}
          </p>
        )}
        {error && (
          <p className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}
        <div className="flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={retryConnect}
            className="min-h-12 rounded-xl bg-ink px-4 py-3 text-sm font-semibold text-cream"
          >
            Retry
          </button>
          <button
            type="button"
            onClick={goHome}
            className="min-h-11 text-sm font-semibold text-ink/50"
          >
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  const host = state.players.find((p) => p.id === state.hostId)
  const hasHost = Boolean(state.hostId && host)
  const isHost = yourId === state.hostId && hasHost
  const canStart = isHost && state.players.length >= 2

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-5 px-5 py-8 sm:gap-6 sm:px-6 sm:py-10">
      <div className="flex items-start justify-between gap-4">
        <button
          type="button"
          onClick={goHome}
          className="min-h-11 min-w-11 -ml-2 rounded-lg px-2 text-sm text-ink/50 hover:text-ink"
        >
          ← Leave
        </button>
        <div className="text-right">
          <p className="text-xs uppercase tracking-widest text-ink/45">
            Room code
          </p>
          <p className="font-code text-3xl uppercase text-ink sm:text-4xl">
            {state.code}
          </p>
        </div>
      </div>

      <div
        className={`rounded-xl px-4 py-3 ${
          hasHost ? 'bg-ember/15' : 'bg-danger/10'
        }`}
      >
        <p className="text-[10px] font-semibold uppercase tracking-widest text-ink/45">
          Room host
        </p>
        {hasHost ? (
          <p className="mt-1 font-display text-2xl text-ember">
            {host!.name}
            {host!.id === yourId ? ' · you' : ''}
          </p>
        ) : (
          <p className="mt-1 text-sm font-semibold text-danger">
            No host detected
          </p>
        )}
      </div>

      <div className="relative">
        <button
          type="button"
          onClick={() => void onCopyInvite()}
          className={`min-h-12 w-full rounded-xl border px-4 py-3 text-sm font-semibold transition ${
            copied
              ? 'border-forest/40 bg-forest/15 text-forest'
              : 'border-ink/15 bg-white/70 text-ink hover:bg-white'
          }`}
        >
          {copied ? 'Copied!' : 'Copy Invite Link'}
        </button>
        {copied && (
          <span
            role="status"
            className="invite-copied-pop pointer-events-none absolute -top-9 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-ink px-3 py-1.5 text-xs font-semibold text-cream shadow-lg"
          >
            Copied
          </span>
        )}
      </div>

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
          Players ({state.players.length}/{MAX_PLAYERS})
          {state.isPrivate ? ' · Private' : ''}
        </h2>
        <ul className="flex flex-col gap-2">
          {state.players.map((p) => {
            const canKick = isHost && p.id !== yourId
            return (
              <li
                key={p.id}
                className={`flex min-h-12 items-center justify-between gap-2 rounded-xl px-4 py-3 ${
                  p.id === state.hostId
                    ? 'bg-ember/20 ring-1 ring-ember/30'
                    : 'bg-white/60'
                }`}
              >
                <span className="min-w-0 truncate font-medium text-ink">
                  {p.name}
                  {p.id === yourId ? ' (you)' : ''}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  {p.id === state.hostId && (
                    <span className="rounded-md bg-ember px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">
                      Host
                    </span>
                  )}
                  {canKick && (
                    <button
                      type="button"
                      onClick={() => kickPlayer(p.id)}
                      className="rounded-lg border border-danger/30 bg-danger/10 px-2.5 py-1 text-xs font-semibold text-danger hover:bg-danger/20"
                      aria-label={`Kick ${p.name}`}
                    >
                      Kick
                    </button>
                  )}
                </span>
              </li>
            )
          })}
        </ul>
      </section>

      <LobbyChat />

      {isHost && (
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl bg-white/50 px-4 py-3 text-sm text-ink">
          <span className="min-w-0">
            <span className="block font-medium">Private lobby</span>
            <span className="block text-xs text-ink/50">
              Hidden from open lobbies — join by code only
            </span>
          </span>
          <input
            type="checkbox"
            className="h-5 w-5 shrink-0 accent-ember"
            checked={Boolean(state.isPrivate)}
            onChange={(e) => setPrivate(e.target.checked)}
          />
        </label>
      )}

      {!isHost && state.isPrivate && (
        <p className="rounded-xl bg-ink/5 px-4 py-2 text-center text-xs text-ink/55">
          Private lobby — invite others with the room code
        </p>
      )}

      <button
        type="button"
        disabled={!canStart}
        onClick={startMatch}
        className="mt-auto min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-ink/20 disabled:shadow-none"
      >
        {!hasHost
          ? 'No host detected'
          : isHost
            ? state.players.length < 2
              ? 'Waiting for players…'
              : 'Start Match'
            : `Waiting for ${host?.name ?? 'host'}…`}
      </button>

      {error && (
        <p className="text-center text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
