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
        className={`btn ${open ? 'btn-ink' : 'btn-outline'} min-h-11`}
        aria-expanded={open}
      >
        {open ? 'Hide lobbies' : 'View lobbies'}
      </button>

      {open && (
        <div className="border-t-2 border-ink">
          <div className="flex items-baseline justify-between gap-2 border-b border-rule py-2">
            <h2 className="font-headline text-xl font-semibold text-ink">Lobbies</h2>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="btn-text"
            >
              {loading ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {error && (
            <p className="py-3 text-sm italic text-accent" role="alert">
              {error}
            </p>
          )}
          {!error && !loading && lobbies.length === 0 && (
            <p className="py-3 text-sm italic text-muted">No lobbies right now.</p>
          )}
          {lobbies.length > 0 && (
            <ul className="divide-y divide-rule border-b border-rule">
              {lobbies.map((lobby) => (
                <li key={lobby.code}>
                  <button
                    type="button"
                    onClick={() => onJoin(lobby.code)}
                    className="group flex min-h-12 w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:text-accent"
                  >
                    <span className="min-w-0">
                      <span className="block font-code text-lg uppercase text-ink group-hover:text-accent">
                        {lobby.code}
                      </span>
                      <span className="block truncate text-xs italic text-muted">
                        Host {lobby.hostName}
                        {phaseLabel(lobby.phase)}
                      </span>
                    </span>
                    <span className="meta shrink-0 group-hover:text-accent">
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
