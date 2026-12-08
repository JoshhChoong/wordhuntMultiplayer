import { useEffect, useRef, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { MAX_PLAYERS } from '../shared/types'
import { LobbyChat } from './LobbyChat'
import { RoomHeader } from './RoomHeader'

export function Lobby() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const connected = useGameStore((s) => s.connected)
  const connecting = useGameStore((s) => s.connecting)
  const setReady = useGameStore((s) => s.setReady)
  const copyInviteLink = useGameStore((s) => s.copyInviteLink)
  const kickPlayer = useGameStore((s) => s.kickPlayer)
  const goHome = useGameStore((s) => s.goHome)
  const retryConnect = useGameStore((s) => s.retryConnect)
  const error = useGameStore((s) => s.error)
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
      <div className="mx-auto flex min-h-(--app-height) max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="font-headline text-2xl italic text-ink">
          {connecting && connected
            ? 'Joining…'
            : error && !connecting
              ? 'Connection problem'
              : 'Connecting to server…'}
        </p>
        {roomCode && (
          <p className="font-code text-2xl uppercase text-ink">
            {roomCode}
          </p>
        )}
        {error && (
          <p className="text-sm italic text-accent" role="alert">
            {error}
          </p>
        )}
        <div className="flex w-full flex-col gap-3 border-t border-rule pt-4">
          <button type="button" onClick={retryConnect} className="btn btn-ink">
            Retry
          </button>
          <button
            type="button"
            onClick={goHome}
            className="btn-text min-h-11 self-center"
          >
            Back to Home
          </button>
        </div>
      </div>
    )
  }

  const host = state.players.find((p) => p.id === state.hostId)
  const isHost = host?.id === yourId
  const enoughPlayers = state.players.length >= 2
  const readyIds = state.readyPlayerIds ?? []
  const lobbyIds = state.lobbyPlayerIds ?? []
  const readyCount = readyIds.filter((id) =>
    state.players.some((p) => p.id === id),
  ).length
  const playerCount = state.players.length
  const youReady = yourId != null && readyIds.includes(yourId)
  const splitResults = state.phase === 'finished'

  const presenceFlag = (playerId: string): 'ready' | 'lobby' | 'end screen' => {
    if (readyIds.includes(playerId)) return 'ready'
    if (!splitResults || lobbyIds.includes(playerId)) return 'lobby'
    return 'end screen'
  }

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-5 px-5 py-8 sm:gap-6 sm:px-6 sm:py-10 md:max-w-3xl">
      <RoomHeader code={state.code} />

      <button
        type="button"
        onClick={() => void onCopyInvite()}
        aria-live="polite"
        className={`btn w-full ${copied ? 'btn-primary' : 'btn-outline'}`}
      >
        {copied ? 'Copied!' : 'Copy Invite Link'}
      </button>

      <div className="flex flex-col gap-6 md:grid md:grid-cols-2 md:gap-0 md:divide-x md:divide-rule">
        <section className="md:pr-6">
          <h2 className="section-head flex items-baseline justify-between gap-2">
            Players
            <span className="meta">
              {state.players.length}/{MAX_PLAYERS}
            </span>
          </h2>
          <ul className="mt-2 divide-y divide-rule border-y border-rule">
            {state.players.map((p) => {
              const canKick = isHost && state.phase === 'lobby' && p.id !== yourId
              const flag = presenceFlag(p.id)
              return (
                <li
                  key={p.id}
                  className={`flex min-h-12 items-center justify-between gap-2 py-2.5 ${
                    p.id === state.hostId ? 'border-l-2 border-l-accent pl-3' : ''
                  }`}
                >
                  <span className="min-w-0 truncate font-medium text-ink">
                    {p.name}
                    {p.id === yourId ? (
                      <span className="italic text-muted"> (you)</span>
                    ) : (
                      ''
                    )}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="badge">
                      {flag === 'ready'
                        ? 'Ready'
                        : flag === 'end screen'
                          ? 'End screen'
                          : 'Lobby'}
                    </span>
                    {p.id === state.hostId && <span className="badge">Host</span>}
                    {canKick && (
                      <button
                        type="button"
                        onClick={() => kickPlayer(p.id)}
                        className="border border-ink px-2.5 py-1 font-mono text-[11px] font-semibold tracking-[0.08em] text-ink uppercase transition-colors hover:bg-accent hover:text-paper"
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

        <div className="md:pl-6">
          <LobbyChat />
        </div>
      </div>

      <div className="mt-auto flex flex-col gap-2">
        {enoughPlayers && (
          <p className="text-center font-mono text-xs tracking-[0.08em] text-muted uppercase">
            {readyCount}/{playerCount} ready
          </p>
        )}
        <button
          type="button"
          disabled={!enoughPlayers}
          onClick={() => setReady(!youReady)}
          className={`btn ${youReady ? 'btn-outline' : 'btn-primary'}`}
        >
          {!enoughPlayers
            ? 'Waiting for players…'
            : youReady
              ? 'Cancel ready'
              : 'Ready'}
        </button>
      </div>

      {error && (
        <p className="text-center text-sm italic text-accent" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
