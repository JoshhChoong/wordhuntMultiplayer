import type { MatchPhase } from './types'
import { LOBBY_IDLE_MS } from './types'

/** Lobby / finished rooms expire after idleMs with no player activity. */
export function shouldCloseIdleLobby(
  phase: MatchPhase,
  lastActivityAt: number,
  now: number,
  idleMs = LOBBY_IDLE_MS,
): boolean {
  if (phase === 'playing' || phase === 'countdown') return false
  return now - lastActivityAt >= idleMs
}
