export interface LobbyInfo {
  code: string
  hostName: string
  playerCount: number
  updatedAt: number
  /** Present so joiners can see lobby vs in-match rooms */
  phase?: 'lobby' | 'countdown' | 'playing' | 'finished'
}

/** Drop stale directory entries (room crashed / idle without unregister). */
export const LOBBY_DIRECTORY_STALE_MS = 6 * 60_000

export function upsertLobby(list: LobbyInfo[], entry: LobbyInfo): LobbyInfo[] {
  const without = list.filter((l) => l.code !== entry.code)
  return [...without, entry].sort((a, b) => b.updatedAt - a.updatedAt)
}

export function removeLobby(list: LobbyInfo[], code: string): LobbyInfo[] {
  return list.filter((l) => l.code !== code)
}

export function pruneLobbies(
  list: LobbyInfo[],
  now = Date.now(),
  staleMs = LOBBY_DIRECTORY_STALE_MS,
): LobbyInfo[] {
  return list.filter((l) => now - l.updatedAt < staleMs)
}
