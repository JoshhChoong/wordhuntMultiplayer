import type { OpenLobbyInfo } from '../shared/lobbyDirectory'
import { resolvePartyHost } from './partyHost'

function partyHttpBase(): string | null {
  const host = resolvePartyHost()
  if (!host) return null
  const secure =
    typeof window !== 'undefined' &&
    (window.location.protocol === 'https:' || host.includes('workers.dev'))
  return `${secure ? 'https' : 'http'}://${host}`
}

export async function fetchOpenLobbies(): Promise<OpenLobbyInfo[]> {
  const base = partyHttpBase()
  if (!base) return []
  const res = await fetch(`${base}/lobbies`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error('Could not load lobbies')
  const data = (await res.json()) as { lobbies?: OpenLobbyInfo[] }
  return Array.isArray(data.lobbies) ? data.lobbies : []
}
