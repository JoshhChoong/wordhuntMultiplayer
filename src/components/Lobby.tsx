import { useGameStore } from '../store/gameStore'

export function Lobby() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const connected = useGameStore((s) => s.connected)
  const connecting = useGameStore((s) => s.connecting)
  const startMatch = useGameStore((s) => s.startMatch)
  const copyInviteLink = useGameStore((s) => s.copyInviteLink)
  const setBoardRefresh = useGameStore((s) => s.setBoardRefresh)
  const goHome = useGameStore((s) => s.goHome)
  const retryConnect = useGameStore((s) => s.retryConnect)
  const error = useGameStore((s) => s.error)
  const partyHost = useGameStore((s) => s.partyHost)
  const roomCode = useGameStore((s) => s.roomCode)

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
          <p className="font-display text-2xl tracking-[0.2em] text-ink">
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

  const isHost = yourId === state.hostId
  const canStart = isHost && state.players.length >= 2

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10">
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
          <p className="font-display text-3xl tracking-[0.18em] text-ink sm:text-4xl sm:tracking-[0.2em]">
            {state.code}
          </p>
        </div>
      </div>

      <button
        type="button"
        onClick={() => void copyInviteLink()}
        className="min-h-12 rounded-xl border border-ink/15 bg-white/70 px-4 py-3 text-sm font-semibold text-ink hover:bg-white"
      >
        Copy Invite Link
      </button>

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
          Players ({state.players.length})
        </h2>
        <ul className="flex flex-col gap-2">
          {state.players.map((p) => (
            <li
              key={p.id}
              className="flex min-h-12 items-center justify-between rounded-xl bg-white/60 px-4 py-3"
            >
              <span className="truncate font-medium text-ink">
                {p.name}
                {p.id === yourId ? ' (you)' : ''}
              </span>
              {p.id === state.hostId && (
                <span className="ml-2 shrink-0 text-xs font-semibold uppercase tracking-wide text-ember">
                  Host
                </span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {isHost && (
        <label className="flex flex-col gap-2 rounded-xl bg-white/50 px-4 py-3 text-sm text-ink/70 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
          <span>Board refresh every N waves</span>
          <select
            className="min-h-11 rounded-lg border border-ink/15 bg-white px-3 py-2 text-base text-ink"
            value={state.boardRefreshEvery}
            onChange={(e) => setBoardRefresh(Number(e.target.value))}
          >
            <option value={0}>Off</option>
            <option value={1}>Every wave</option>
            <option value={2}>Every 2 waves</option>
            <option value={3}>Every 3 waves</option>
          </select>
        </label>
      )}

      <button
        type="button"
        disabled={!canStart}
        onClick={startMatch}
        className="mt-auto min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:bg-ink/20 disabled:shadow-none"
      >
        {isHost
          ? state.players.length < 2
            ? 'Waiting for players…'
            : 'Start Match'
          : 'Waiting for host…'}
      </button>

      {error && (
        <p className="text-center text-sm text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
