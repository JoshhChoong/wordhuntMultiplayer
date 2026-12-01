import type { RoundRecap } from './types'

/** Build a durable snapshot of the board that is about to end. */
export function buildRoundRecap(args: {
  wave: number
  board: string[][]
  allPossibleWords: string[]
  players: Array<{ id: string; name: string }>
  wordsByPlayerId: Map<string, Iterable<string>>
  eliminatedPlayerId?: string | null
}): RoundRecap {
  const playerWords = args.players.map((p) => {
    const found = args.wordsByPlayerId.get(p.id)
    const words = found ? [...found] : []
    words.sort((a, b) => b.length - a.length || a.localeCompare(b))
    return { playerId: p.id, name: p.name, words }
  })

  const foundSet = new Set(playerWords.flatMap((p) => p.words))
  const missedWords = args.allPossibleWords
    .filter((w) => !foundSet.has(w))
    .sort((a, b) => b.length - a.length || a.localeCompare(b))
    .slice(0, 80)

  return {
    wave: args.wave,
    board: args.board.map((row) => [...row]),
    playerWords,
    missedWords,
    eliminatedPlayerId: args.eliminatedPlayerId ?? null,
  }
}

/** Avoid double-archiving the same wave. */
export function pushRoundRecap(
  history: RoundRecap[],
  recap: RoundRecap,
): RoundRecap[] {
  if (history.some((r) => r.wave === recap.wave)) return history
  return [...history, recap]
}

/** Prefer the round whose board actually contains the word. */
export function findRoundForWord(
  history: RoundRecap[],
  word: string,
  hasPath: (board: string[][], word: string) => boolean,
): RoundRecap | null {
  const normalized = word.toLowerCase().replace(/[^a-z]/g, '')
  if (!normalized) return null
  for (const round of history) {
    const onRound =
      round.playerWords.some((p) => p.words.includes(normalized)) ||
      round.missedWords.includes(normalized)
    if (onRound && hasPath(round.board, normalized)) return round
  }
  for (const round of history) {
    if (hasPath(round.board, normalized)) return round
  }
  return null
}
