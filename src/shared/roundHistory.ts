import { copyBoard } from './grid'
import type { RoundRecap } from './types'
import { normalizeWord, sortLongestFirst } from './words'

const MAX_MISSED_WORDS = 80

/** Build a durable snapshot of the board that is about to end. */
export function buildRoundRecap(args: {
  wave: number
  board: string[][]
  allPossibleWords: string[]
  players: Array<{ id: string; name: string }>
  wordsByPlayerId: Map<string, Iterable<string>>
  eliminatedPlayerId?: string | null
}): RoundRecap {
  const playerWords = args.players.map((p) => ({
    playerId: p.id,
    name: p.name,
    words: sortLongestFirst([...(args.wordsByPlayerId.get(p.id) ?? [])]),
  }))

  const found = new Set(playerWords.flatMap((p) => p.words))
  const missedWords = sortLongestFirst(
    args.allPossibleWords.filter((w) => !found.has(w)),
  ).slice(0, MAX_MISSED_WORDS)

  return {
    wave: args.wave,
    board: copyBoard(args.board),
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
  const normalized = normalizeWord(word)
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
