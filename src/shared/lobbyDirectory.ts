export interface OpenLobbyInfo {
  code: string
  hostName: string
  playerCount: number
  updatedAt: number
  /** Present so joiners can see lobby vs in-match rooms */
  phase?: 'lobby' | 'countdown' | 'playing' | 'finished'
}

/** Drop stale directory entries (room crashed / idle without unregister). */
export const LOBBY_DIRECTORY_STALE_MS = 6 * 60_000

export function upsertOpenLobby(
  list: OpenLobbyInfo[],
  entry: OpenLobbyInfo,
): OpenLobbyInfo[] {
  const without = list.filter((l) => l.code !== entry.code)
  return [...without, entry].sort((a, b) => b.updatedAt - a.updatedAt)
}

export function removeOpenLobby(
  list: OpenLobbyInfo[],
  code: string,
): OpenLobbyInfo[] {
  return list.filter((l) => l.code !== code)
}

export function pruneOpenLobbies(
  list: OpenLobbyInfo[],
  now = Date.now(),
  staleMs = LOBBY_DIRECTORY_STALE_MS,
): OpenLobbyInfo[] {
  return list.filter((l) => now - l.updatedAt < staleMs)
}
