import { useCallback, useEffect, useState } from 'react'
import { fetchLobbies } from '../lib/lobbiesApi'
import type { LobbyInfo } from '../shared/lobbyDirectory'

const REFRESH_MS = 8000

/** What a room is doing, for rooms that are past the lobby. */
function phaseLabel(phase: LobbyInfo['phase']): string {
  if (!phase || phase === 'lobby') return ''
  return ` · ${phase === 'finished' ? 'results' : 'in match'}`
}

/** A fold-out list of the rooms that can be joined right now. */
export function LobbyList({ onJoin }: { onJoin: (code: string) => void }) {
  const [open, setOpen] = useState(false)
  const [lobbies, setLobbies] = useState<LobbyInfo[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      setLobbies(await fetchLobbies())
    } catch {
      setError('Could not load lobbies')
      setLobbies([])
    } finally {
      setLoading(false)
    }
  }, [])

  // While the list is open, keep it fresh
  useEffect(() => {
    if (!open) return
    void load()
    const id = window.setInterval(() => void load(), REFRESH_MS)
    return () => clearInterval(id)
  }, [open, load])

  return (
    <section className="flex flex-col gap-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="min-h-11 rounded-xl border border-ink/15 bg-white/60 px-4 text-sm font-semibold text-ink hover:bg-white"
        aria-expanded={open}
      >
        {open ? 'Hide lobbies' : 'View lobbies'}
      </button>

      {open && (
        <div className="rounded-xl border border-ink/10 bg-white/50 p-3">
          <div className="mb-2 flex items-center justify-between gap-2">
            <p className="text-xs font-semibold uppercase tracking-widest text-ink/45">
              Lobbies
            </p>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="text-xs font-semibold text-ink/50 hover:text-ink disabled:opacity-40"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {error && (
            <p className="text-sm text-danger" role="alert">
              {error}
            </p>
          )}
          {!error && !loading && lobbies.length === 0 && (
            <p className="text-sm text-ink/50">No lobbies right now.</p>
          )}
          {lobbies.length > 0 && (
            <ul className="flex flex-col gap-2">
              {lobbies.map((lobby) => (
                <li key={lobby.code}>
                  <button
                    type="button"
                    onClick={() => onJoin(lobby.code)}
                    className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-white/80 px-3 py-2 text-left ring-1 ring-ink/10 hover:ring-ember/40"
                  >
                    <span className="min-w-0">
                      <span className="block font-code text-lg uppercase text-ink">
                        {lobby.code}
                      </span>
                      <span className="block truncate text-xs text-ink/50">
                        Host {lobby.hostName}
                        {phaseLabel(lobby.phase)}
                      </span>
                    </span>
                    <span className="shrink-0 text-sm font-semibold text-ink/60">
                      {lobby.playerCount}{' '}
                      {lobby.playerCount === 1 ? 'player' : 'players'}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
