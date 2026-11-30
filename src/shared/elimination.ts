import type { PlayerState } from './types'

/**
 * Pick the active player to eliminate.
 * Order: lowest score → fewest words → shortest longest word → latest score timestamp.
 */
export function pickEliminationVictim(
  players: PlayerState[],
): PlayerState | null {
  const active = players.filter((p) => p.status === 'active')
  if (active.length === 0) return null
  if (active.length === 1) return active[0]

  const sorted = [...active].sort(compareForElimination)
  return sorted[0] ?? null
}

/** Ascending “worst first” comparator used by elimination */
export function compareForElimination(a: PlayerState, b: PlayerState): number {
  if (a.score !== b.score) return a.score - b.score
  if (a.wordsFound.length !== b.wordsFound.length) {
    return a.wordsFound.length - b.wordsFound.length
  }
  const aLong = a.longestWord.length
  const bLong = b.longestWord.length
  if (aLong !== bLong) return aLong - bLong
  // Higher (more recent) lastScoreAt is eliminated first on a full tie
  return b.lastScoreAt - a.lastScoreAt
}

/**
 * Whether a new board should be dealt at the start of `wave`.
 * every=1 → each wave after the first; every=2 → waves 2, 4, 6…
 * (so a 3-player match still sees a board switch before it ends)
 */
export function shouldRefreshBoard(
  wave: number,
  boardRefreshEvery: number,
  forceFresh: boolean,
): boolean {
  if (forceFresh) return true
  if (boardRefreshEvery <= 0) return false
  if (wave <= 1) return false
  return wave % boardRefreshEvery === 0
}

export function createPlayer(
  partial: Partial<PlayerState> & Pick<PlayerState, 'id' | 'name'>,
): PlayerState {
  return {
    score: 0,
    wordsFound: [],
    longestWord: '',
    lastScoreAt: 0,
    status: 'active',
    ...partial,
  }
}
