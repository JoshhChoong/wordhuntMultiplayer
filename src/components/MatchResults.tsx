import { useMemo, useRef, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { scoreWord } from '../shared/scoring'
import { findWordPath } from '../shared/trie'
import type { RoundRecap, RoomState } from '../shared/types'
import { WordChip, sortWordsLongestFirst } from './WordChip'
import { MiniBoard } from './MiniBoard'

/** Prefer archived rounds; fall back to a single synthetic board from final state. */
function boardsFromState(state: RoomState): RoundRecap[] {
  if (state.roundHistory?.length) return state.roundHistory
  if (!state.board) return []
  return [
    {
      wave: Math.max(1, state.wave),
      board: state.board,
      playerWords: state.players.map((p) => ({
        playerId: p.id,
        name: p.name,
        words: [...p.wordsFound],
      })),
      missedWords: [...(state.missedWordsRecap ?? [])],
      eliminatedPlayerId: null,
    },
  ]
}

function boardScore(words: string[]): number {
  return words.reduce((sum, w) => sum + scoreWord(w), 0)
}

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const playAgain = useGameStore((s) => s.playAgain)
  const goHome = useGameStore((s) => s.goHome)
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(() => new Set())
  const [previewWord, setPreviewWord] = useState<string | null>(null)
  const [boardIndex, setBoardIndex] = useState(0)
  const swipeStartX = useRef<number | null>(null)

  const boards = useMemo(
    () => (state?.phase === 'finished' ? boardsFromState(state) : []),
    [state],
  )
  const safeIndex = boards.length
    ? Math.min(Math.max(0, boardIndex), boards.length - 1)
    : 0
  const activeBoard = boards[safeIndex] ?? null

  const previewPath = useMemo(() => {
    if (!activeBoard || !previewWord) return null
    return findWordPath(activeBoard.board, previewWord)
  }, [activeBoard, previewWord])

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

  const rankedForBoard = activeBoard
    ? [...activeBoard.playerWords]
        .map((entry) => ({
          ...entry,
          score: boardScore(entry.words),
          words: sortWordsLongestFirst(entry.words),
        }))
        .sort((a, b) => b.score - a.score || b.words.length - a.words.length)
    : []

  const missed = activeBoard
    ? sortWordsLongestFirst(activeBoard.missedWords).slice(0, 60)
    : []

  const eliminated = activeBoard?.eliminatedPlayerId
    ? state.players.find((p) => p.id === activeBoard.eliminatedPlayerId)
    : null

  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10">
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

      <div
        className={`rounded-xl px-4 py-3 ${
          hasHost ? 'bg-ember/15' : 'bg-danger/10'
        }`}
      >
        <p className="text-[10px] font-semibold uppercase tracking-widest text-ink/45">
          Room host
        </p>
        {hasHost ? (
          <p className="mt-1 font-display text-2xl text-ember">
            {host!.name}
            {host!.id === yourId ? ' · you' : ''}
          </p>
        ) : (
          <p className="mt-1 text-sm font-semibold text-danger">
            No host detected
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
          {/* Board 1 //// Board 2 //// Board 3 */}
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
            {boards.length > 1 && (
              <p className="mt-2 text-center text-[11px] text-ink/40">
                Swipe or tap to switch boards
                {eliminated ? ` · Eliminated: ${eliminated.name}` : ''}
              </p>
            )}
          </nav>

          {/* Board X leaderboard */}
          <section>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
              Board {safeIndex + 1} leaderboard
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
                        </p>
                        <p className="truncate text-xs text-ink/50">
                          {entry.words.length} words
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
                          <p className="text-xs text-ink/45">No words found</p>
                        ) : (
                          entry.words.map((w) => (
                            <WordChip
                              key={w}
                              word={w}
                              interactive
                              active={previewWord === w}
                              onHighlight={setPreviewWord}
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

          {/* Display grid for board X */}
          {activeBoard && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
                Board {safeIndex + 1} preview
              </h2>
              <p className="mb-3 text-xs text-ink/45">
                Hover or tap a word to see how it connected
              </p>
              <div className="flex min-h-[13.5rem] flex-col items-center gap-4 rounded-xl bg-white/60 p-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
                <MiniBoard
                  board={activeBoard.board}
                  path={previewWord ? previewPath : null}
                  word={previewWord ?? undefined}
                />
                <p className="max-w-[12rem] text-center text-xs text-ink/45 sm:pt-6 sm:text-left">
                  {previewWord
                    ? previewPath
                      ? `${previewWord.toUpperCase()} path on this board`
                      : `${previewWord.toUpperCase()} isn’t on this board`
                    : 'Select a found or missed word to highlight its path.'}
                </p>
              </div>
            </section>
          )}

          {/* Missed words for board X */}
          {missed.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
                Board {safeIndex + 1} missed words
              </h2>
              <p className="mb-3 text-xs text-ink/45">
                Valid words on this board that nobody found
              </p>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3 sm:max-h-48">
                {missed.map((w) => (
                  <WordChip
                    key={w}
                    word={w}
                    interactive
                    active={previewWord === w}
                    onHighlight={setPreviewWord}
                  />
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <div className="mt-auto flex flex-col gap-3 pb-2">
        {isHost ? (
          <button
            type="button"
            onClick={playAgain}
            className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25"
          >
            Play Again
          </button>
        ) : hasHost ? (
          <p className="text-center text-sm text-ink/50">
            Waiting for host to restart…
          </p>
        ) : (
          <p className="text-center text-sm text-danger">
            No host detected — leave and create a new lobby
          </p>
        )}
        <button
          type="button"
          onClick={goHome}
          className="min-h-12 rounded-xl border border-ink/15 bg-white/60 px-4 py-3 text-sm font-semibold text-ink"
        >
          Back to Home
        </button>
      </div>
    </div>
  )
}
