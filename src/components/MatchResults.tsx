import { useMemo, useRef, useState } from 'react'
import {
  useGameStore,
  type BoardSnapshot,
} from '../store/gameStore'
import { useDefinition } from '../lib/wordBank'
import { scoreWord } from '../shared/scoring'
import { findWordPath } from '../shared/trie'
import type { PlayerState, RoundRecap, RoomState } from '../shared/types'
import { WordChip, sortWordsLongestFirst } from './WordChip'
import { MiniBoard } from './MiniBoard'

/** Keep only words that can actually be spelled on this board. */
function wordsOnBoard(board: string[][], words: string[]): string[] {
  return words.filter((w) => Boolean(findWordPath(board, w)))
}

/**
 * Prefer server roundHistory when it covers every board we saw.
 * Otherwise rebuild from client snapshots + words filtered onto each grid.
 */
function boardsFromState(
  state: RoomState,
  snapshots: BoardSnapshot[],
): RoundRecap[] {
  const history = state.roundHistory ?? []
  const useHistory =
    history.length > 0 && history.length >= Math.max(1, snapshots.length)

  if (useHistory) {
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

  if (boards.length === 0) return []

  // Assign each found word to the earliest board it appears on so words
  // don't repeat across every board that happens to contain them.
  const claimed = new Set<string>()

  return boards.map((snap) => {
    const fromHistory = history.find((r) => r.wave === snap.wave)
    const eliminatedPlayerId =
      fromHistory?.eliminatedPlayerId ??
      state.players.find((p) => p.eliminatedAtWave === snap.wave)?.id ??
      null

    const playerWords = state.players.map((p) => {
      const sourceWords =
        fromHistory?.playerWords.find((e) => e.playerId === p.id)?.words ??
        p.wordsFound
      const onBoard = wordsOnBoard(snap.board, sourceWords).filter(
        (w) => !claimed.has(`${p.id}:${w}`),
      )
      for (const w of onBoard) claimed.add(`${p.id}:${w}`)
      return {
        playerId: p.id,
        name: p.name,
        words: onBoard,
      }
    })

    const foundOnBoard = new Set(playerWords.flatMap((p) => p.words))
    const missedSource = fromHistory?.missedWords ?? state.missedWordsRecap ?? []
    const missedWords = wordsOnBoard(
      snap.board,
      missedSource.filter((w) => !foundOnBoard.has(w)),
    )

    return {
      wave: snap.wave,
      board: snap.board.map((row) => [...row]),
      playerWords,
      missedWords,
      eliminatedPlayerId,
    }
  })
}

function boardScore(words: string[]): number {
  return words.reduce((sum, w) => sum + scoreWord(w), 0)
}

function isEliminatedOnBoard(
  playerId: string,
  board: RoundRecap,
  players: PlayerState[],
): boolean {
  if (board.eliminatedPlayerId === playerId) return true
  const player = players.find((p) => p.id === playerId)
  if (!player || player.status !== 'eliminated') return false
  const at = player.eliminatedAtWave
  return at != null && at <= board.wave
}

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const boardSnapshots = useGameStore((s) => s.boardSnapshots)
  const yourId = useGameStore((s) => s.yourId)
  const playAgain = useGameStore((s) => s.playAgain)
  const goHome = useGameStore((s) => s.goHome)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [previewWord, setPreviewWord] = useState<string | null>(null)
  const [boardIndex, setBoardIndex] = useState(0)
  const swipeStartX = useRef<number | null>(null)

  const boards = useMemo(
    () =>
      state?.phase === 'finished'
        ? boardsFromState(state, boardSnapshots)
        : [],
    [state, boardSnapshots],
  )
  const safeIndex = boards.length
    ? Math.min(Math.max(0, boardIndex), boards.length - 1)
    : 0
  const activeBoard = boards[safeIndex] ?? null

  const previewPath = useMemo(() => {
    if (!activeBoard || !previewWord) return null
    return findWordPath(activeBoard.board, previewWord)
  }, [activeBoard, previewWord])
  const shownWord = previewWord && previewPath ? previewWord : null
  const shownDefinition = useDefinition(shownWord)

  if (!state || state.phase !== 'finished') return null

  const winner = state.players.find((p) => p.id === state.winnerId)
  const host = state.players.find((p) => p.id === state.hostId)
  const hasHost = Boolean(state.hostId && host)
  const isHost = yourId === state.hostId && hasHost

  const selectBoard = (index: number) => {
    if (index < 0 || index >= boards.length) return
    setBoardIndex(index)
    setPreviewWord(null)
  }

  const selectWord = (word: string | null) => {
    if (!word || !activeBoard) {
      setPreviewWord(null)
      return
    }
    // Only highlight words that exist on the selected board
    if (!findWordPath(activeBoard.board, word)) {
      setPreviewWord(null)
      return
    }
    setPreviewWord(word)
  }

  const rankedForBoard = activeBoard
    ? [...activeBoard.playerWords]
        .map((entry) => ({
          ...entry,
          score: boardScore(entry.words),
          words: sortWordsLongestFirst(entry.words),
          eliminated: isEliminatedOnBoard(
            entry.playerId,
            activeBoard,
            state.players,
          ),
        }))
        .sort((a, b) => b.score - a.score || b.words.length - a.words.length)
    : []

  const missed = activeBoard
    ? sortWordsLongestFirst(activeBoard.missedWords).slice(0, 60)
    : []
  const singleBoard = boards.length === 1
  const boardLabel = (suffix: string) =>
    singleBoard ? suffix : `Board ${safeIndex + 1} ${suffix}`

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10">
      <div className="flex items-start justify-between gap-4">
        <button
          type="button"
          onClick={goHome}
          className="min-h-11 min-w-11 -ml-2 rounded-lg px-2 text-sm text-ink/50 hover:text-ink"
        >
          ← Leave
        </button>
        <div className="shrink-0 text-right">
          <p className="text-xs uppercase tracking-widest text-ink/45">
            Room code
          </p>
          <p className="font-code text-3xl uppercase text-ink sm:text-4xl">
            {state.code}
          </p>
        </div>
      </div>

      <header className="text-center">
        <p className="font-display text-4xl text-ember sm:text-5xl">Victory!</p>
        <p className="mt-3 text-base text-ink sm:text-lg">
          {winner ? (
            <>
              <span className="font-semibold">{winner.name}</span> takes the crown
            </>
          ) : (
            'No survivors'
          )}
        </p>
      </header>

      <div className="flex flex-col gap-2">
        {isHost ? (
          <button
            type="button"
            onClick={playAgain}
            className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25"
          >
            Return to lobby
          </button>
        ) : hasHost ? (
          <p className="rounded-xl bg-ink/5 px-4 py-3 text-center text-sm text-ink/50">
            Waiting for host to starta new game
          </p>
        ) : (
          <p className="rounded-xl bg-danger/10 px-4 py-3 text-center text-sm text-danger">
            No host detected. Please leave and create a new lobby
          </p>
        )}
      </div>

      {boards.length > 0 && (
        <div
          className="flex flex-col gap-6"
          onTouchStart={(e) => {
            swipeStartX.current = e.changedTouches[0]?.clientX ?? null
          }}
          onTouchEnd={(e) => {
            const start = swipeStartX.current
            swipeStartX.current = null
            if (start == null || boards.length < 2) return
            const end = e.changedTouches[0]?.clientX
            if (end == null) return
            const delta = end - start
            if (Math.abs(delta) < 48) return
            selectBoard(delta < 0 ? safeIndex + 1 : safeIndex - 1)
          }}
        >
          {!singleBoard && (
            <nav aria-label="Board selector">
              <div className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {boards.map((board, i) => {
                  const selected = i === safeIndex
                  return (
                    <button
                      key={`${board.wave}-${i}`}
                      type="button"
                      onClick={() => selectBoard(i)}
                      aria-pressed={selected}
                      className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold transition ${
                        selected
                          ? 'bg-ink text-cream shadow-sm'
                          : 'bg-white/70 text-ink/55 ring-1 ring-ink/10 hover:text-ink'
                      }`}
                    >
                      Board {i + 1}
                    </button>
                  )
                })}
              </div>
            </nav>
          )}

          <section>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
              {boardLabel('leaderboard')}
            </h2>
            <p className="mb-2 text-xs text-ink/45">
              Words found on this board · tap a name to hide or show
            </p>
            <ol className="flex flex-col gap-2">
              {rankedForBoard.map((entry, i) => {
                const expanded = !collapsedIds.has(`${safeIndex}:${entry.playerId}`)
                const collapseKey = `${safeIndex}:${entry.playerId}`
                return (
                  <li
                    key={entry.playerId}
                    className="rounded-xl bg-white/70 px-3 py-3 sm:px-4"
                  >
                    <button
                      type="button"
                      className="flex w-full min-h-12 items-center gap-3 text-left"
                      onClick={() =>
                        setCollapsedIds((prev) => {
                          const next = new Set(prev)
                          if (next.has(collapseKey)) next.delete(collapseKey)
                          else next.add(collapseKey)
                          return next
                        })
                      }
                      aria-expanded={expanded}
                    >
                      <span className="w-5 shrink-0 font-display text-lg text-ink/40 sm:w-6">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink underline-offset-2 hover:underline">
                          {entry.name}
                          {entry.playerId === yourId ? ' (you)' : ''}
                          {entry.playerId === state.hostId ? (
                            <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-ember">
                              Host
                            </span>
                          ) : null}
                          {entry.eliminated ? (
                            <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-danger">
                              Eliminated
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-ink/50">
                          {entry.eliminated && entry.words.length === 0
                            ? 'Eliminated'
                            : `${entry.words.length} words`}
                          {expanded ? ' · hide' : ' · show words'}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-lg tabular-nums text-ink sm:text-xl">
                        {entry.score}
                      </span>
                    </button>
                    {expanded && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink/10 pt-3">
                        {entry.words.length === 0 ? (
                          <p className="text-xs text-ink/45">
                            {entry.eliminated ? 'Eliminated' : 'No words found'}
                          </p>
                        ) : (
                          entry.words.map((w) => (
                            <WordChip
                              key={w}
                              word={w}
                              interactive
                              active={previewWord === w}
                              onHighlight={selectWord}
                            />
                          ))
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          </section>

          {activeBoard && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
                {boardLabel('preview')}
              </h2>
              <div className="flex min-h-[13.5rem] flex-col items-center gap-4 rounded-xl bg-white/60 p-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
                <MiniBoard
                  board={activeBoard.board}
                  path={shownWord ? previewPath : null}
                  word={shownWord ?? undefined}
                />
                {/* Fixed height on phones so picking a word never shifts the lists below */}
                <div className="h-24 w-full overflow-y-auto text-center sm:h-auto sm:max-h-44 sm:w-56 sm:text-left">
                  {shownWord ? (
                    <>
                      <p className="font-display text-base font-semibold uppercase tracking-wide text-ink">
                        {shownWord}
                      </p>
                      {shownDefinition && (
                        <p className="mt-1 text-xs text-ink/60">
                          {shownDefinition}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-xs text-ink/45">
                      Select a found or missed word to highlight its path.
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}

          {missed.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
                {boardLabel('missed words')}
              </h2>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3 sm:max-h-48">
                {missed.map((w) => (
                  <WordChip
                    key={w}
                    word={w}
                    interactive
                    active={previewWord === w}
                    onHighlight={selectWord}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

    </div>
  )
}
