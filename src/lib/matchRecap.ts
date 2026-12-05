import { copyBoard } from '../shared/grid'
import { scoreWord } from '../shared/scoring'
import { findWordPath } from '../shared/solver'
import type { PlayerState, RoomState, RoundRecap } from '../shared/types'
import { sortLongestFirst } from '../shared/words'

/** A board this client saw during the match, kept for the results screen. */
export interface BoardSnapshot {
  wave: number
  board: string[][]
}

/** One row of a board's leaderboard on the results screen. */
export interface RankedEntry {
  playerId: string
  name: string
  words: string[]
  score: number
  eliminated: boolean
}

/** Keep only the words that can actually be spelled on this board. */
function wordsOnBoard(board: string[][], words: string[]): string[] {
  return words.filter((w) => findWordPath(board, w) !== null)
}

/**
 * The boards to show on the results screen, each with who found what.
 * The server's round history is used when it covers every board this client
 * saw. Otherwise the boards are rebuilt from the client's own snapshots.
 */
export function recapBoards(
  state: RoomState,
  snapshots: BoardSnapshot[],
): RoundRecap[] {
  const history = state.roundHistory ?? []
  if (history.length > 0 && history.length >= Math.max(1, snapshots.length)) {
    return history.map((round) => ({
      ...round,
      playerWords: round.playerWords.map((entry) => ({
        ...entry,
        words: wordsOnBoard(round.board, entry.words),
      })),
      missedWords: wordsOnBoard(round.board, round.missedWords),
    }))
  }

  const boards =
    snapshots.length > 0
      ? [...snapshots].sort((a, b) => a.wave - b.wave)
      : state.board
        ? [{ wave: Math.max(1, state.wave), board: state.board }]
        : []

  // Each found word goes to the earliest board it fits on, so it is not
  // repeated on every later board that happens to contain it
  const claimed = new Set<string>()

  return boards.map(({ wave, board }) => {
    const round = history.find((r) => r.wave === wave)

    const playerWords = state.players.map((p) => {
      const source =
        round?.playerWords.find((e) => e.playerId === p.id)?.words ??
        p.wordsFound
      const words = wordsOnBoard(board, source).filter(
        (w) => !claimed.has(`${p.id}:${w}`),
      )
      for (const w of words) claimed.add(`${p.id}:${w}`)
      return { playerId: p.id, name: p.name, words }
    })

    const found = new Set(playerWords.flatMap((p) => p.words))
    const missed = round?.missedWords ?? state.missedWordsRecap ?? []

    return {
      wave,
      board: copyBoard(board),
      playerWords,
      missedWords: wordsOnBoard(
        board,
        missed.filter((w) => !found.has(w)),
      ),
      eliminatedPlayerId:
        round?.eliminatedPlayerId ??
        state.players.find((p) => p.eliminatedAtWave === wave)?.id ??
        null,
    }
  })
}

/** A board's leaderboard: highest score first, each player's words longest first. */
export function rankBoard(board: RoundRecap, players: PlayerState[]): RankedEntry[] {
  return board.playerWords
    .map((entry) => {
      const player = players.find((p) => p.id === entry.playerId)
      const outAt = player?.status === 'eliminated' ? player.eliminatedAtWave : null
      return {
        ...entry,
        words: sortLongestFirst(entry.words),
        score: entry.words.reduce((sum, w) => sum + scoreWord(w), 0),
        // Out on this board, or already out before it
        eliminated:
          board.eliminatedPlayerId === entry.playerId ||
          (outAt != null && outAt <= board.wave),
      }
    })
    .sort((a, b) => b.score - a.score || b.words.length - a.words.length)
}
