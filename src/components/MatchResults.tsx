import { useMemo, useState } from 'react'
import { useGameStore } from '../store/gameStore'
import { findRoundForWord } from '../shared/roundHistory'
import { findWordPath } from '../shared/trie'
import type { RoundRecap } from '../shared/types'
import { WordChip, sortWordsLongestFirst } from './WordChip'
import { MiniBoard } from './MiniBoard'

type ResultsView = 'leaderboard' | 'rounds'

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const playAgain = useGameStore((s) => s.playAgain)
  const goHome = useGameStore((s) => s.goHome)
  const [openId, setOpenId] = useState<string | null>(null)
  const [previewWord, setPreviewWord] = useState<string | null>(null)
  const [view, setView] = useState<ResultsView>('leaderboard')
  const [roundIndex, setRoundIndex] = useState(0)

  const roundHistory = state?.roundHistory ?? []
  const showRoundOption =
    Boolean(state && state.players.length > 3 && roundHistory.length > 0)

  const activeRound: RoundRecap | null =
    showRoundOption && view === 'rounds'
      ? (roundHistory[Math.min(roundIndex, roundHistory.length - 1)] ?? null)
      : null

  const previewBoard = useMemo(() => {
    if (!state || state.phase !== 'finished') return null
    if (activeRound) return activeRound.board
    if (previewWord && roundHistory.length > 0) {
      const match = findRoundForWord(roundHistory, previewWord, (board, word) =>
        Boolean(findWordPath(board, word)),
      )
      if (match) return match.board
    }
    return state.board
  }, [state, activeRound, previewWord, roundHistory])

  const previewPath = useMemo(() => {
    if (!previewBoard || !previewWord) return null
    return findWordPath(previewBoard, previewWord)
  }, [previewBoard, previewWord])

  if (!state || state.phase !== 'finished') return null

  const winner = state.players.find((p) => p.id === state.winnerId)
  const host = state.players.find((p) => p.id === state.hostId)
  const hasHost = Boolean(state.hostId && host)
  const isHost = yourId === state.hostId && hasHost
  const ranked = [...state.players].sort((a, b) => b.score - a.score)
  const missed = sortWordsLongestFirst(state.missedWordsRecap).slice(0, 60)
  const board = previewBoard

  const switchView = (next: ResultsView) => {
    setView(next)
    setPreviewWord(null)
    if (next === 'rounds') setRoundIndex(Math.max(0, roundHistory.length - 1))
  }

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

      {showRoundOption && (
        <div
          className="grid grid-cols-2 gap-1 rounded-xl bg-ink/5 p-1"
          role="tablist"
          aria-label="Results view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'leaderboard'}
            onClick={() => switchView('leaderboard')}
            className={`min-h-11 rounded-lg text-sm font-semibold transition ${
              view === 'leaderboard'
                ? 'bg-white text-ink shadow-sm'
                : 'text-ink/50 hover:text-ink'
            }`}
          >
            Leaderboard
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'rounds'}
            onClick={() => switchView('rounds')}
            className={`min-h-11 rounded-lg text-sm font-semibold transition ${
              view === 'rounds'
                ? 'bg-white text-ink shadow-sm'
                : 'text-ink/50 hover:text-ink'
            }`}
          >
            Round preview
          </button>
        </div>
      )}

      {view === 'rounds' && activeRound ? (
        <RoundPreview
          round={activeRound}
          roundIndex={roundIndex}
          roundCount={roundHistory.length}
          yourId={yourId}
          hostId={state.hostId}
          players={state.players}
          previewWord={previewWord}
          onPreviewWord={setPreviewWord}
          onRoundIndex={(i) => {
            setRoundIndex(i)
            setPreviewWord(null)
          }}
        />
      ) : (
        <>
          <section>
            <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
              Leaderboard
            </h2>
            <p className="mb-2 text-xs text-ink/45">Tap a name to see their words</p>
            <ol className="flex flex-col gap-2">
              {ranked.map((p, i) => {
                const expanded = openId === p.id
                const words = sortWordsLongestFirst(p.wordsFound)
                return (
                  <li
                    key={p.id}
                    className="rounded-xl bg-white/70 px-3 py-3 sm:px-4"
                  >
                    <button
                      type="button"
                      className="flex w-full min-h-12 items-center gap-3 text-left"
                      onClick={() =>
                        setOpenId((id) => (id === p.id ? null : p.id))
                      }
                      aria-expanded={expanded}
                    >
                      <span className="w-5 shrink-0 font-display text-lg text-ink/40 sm:w-6">
                        {i + 1}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-ink underline-offset-2 hover:underline">
                          {p.name}
                          {p.id === yourId ? ' (you)' : ''}
                          {p.id === state.hostId ? (
                            <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-ember">
                              Host
                            </span>
                          ) : null}
                        </p>
                        <p className="truncate text-xs text-ink/50">
                          {p.wordsFound.length} words
                          {p.longestWord
                            ? ` · longest ${p.longestWord.toUpperCase()}`
                            : ''}
                          {expanded ? ' · hide' : ' · show words'}
                        </p>
                      </div>
                      <span className="shrink-0 font-display text-lg tabular-nums text-ink sm:text-xl">
                        {p.score}
                      </span>
                    </button>
                    {expanded && (
                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-ink/10 pt-3">
                        {words.length === 0 ? (
                          <p className="text-xs text-ink/45">No words found</p>
                        ) : (
                          words.map((w) => (
                            <WordChip
                              key={w}
                              word={w}
                              interactive={Boolean(board)}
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

          {missed.length > 0 && (
            <section>
              <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
                Missed words (solver)
              </h2>
              <p className="mb-3 text-xs text-ink/45">
                Valid words left on the board(s) that nobody found — hover to
                preview a path
              </p>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3 sm:max-h-48">
                {missed.map((w) => (
                  <WordChip
                    key={w}
                    word={w}
                    interactive={Boolean(board)}
                    active={previewWord === w}
                    onHighlight={setPreviewWord}
                  />
                ))}
              </div>
            </section>
          )}
        </>
      )}

      {board && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
            {activeRound ? `Round ${activeRound.wave} board` : 'Board preview'}
          </h2>
          <p className="mb-3 text-xs text-ink/45">
            Hover or tap a word above to see how it connected
          </p>
          <div className="flex min-h-[13.5rem] flex-col items-center gap-4 rounded-xl bg-white/60 p-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
            <MiniBoard
              board={board}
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

function RoundPreview({
  round,
  roundIndex,
  roundCount,
  yourId,
  hostId,
  players,
  previewWord,
  onPreviewWord,
  onRoundIndex,
}: {
  round: RoundRecap
  roundIndex: number
  roundCount: number
  yourId: string | null
  hostId: string
  players: Array<{ id: string; name: string }>
  previewWord: string | null
  onPreviewWord: (word: string | null) => void
  onRoundIndex: (index: number) => void
}) {
  const eliminated = players.find((p) => p.id === round.eliminatedPlayerId)
  const missed = sortWordsLongestFirst(round.missedWords).slice(0, 40)

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          disabled={roundIndex <= 0}
          onClick={() => onRoundIndex(roundIndex - 1)}
          className="min-h-11 rounded-lg px-3 text-sm font-semibold text-ink/60 hover:text-ink disabled:opacity-30"
        >
          ← Prev
        </button>
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-ink/45">
            Round {round.wave} of {roundCount}
          </p>
          {eliminated && (
            <p className="mt-1 text-xs text-ink/50">
              Eliminated: {eliminated.name}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={roundIndex >= roundCount - 1}
          onClick={() => onRoundIndex(roundIndex + 1)}
          className="min-h-11 rounded-lg px-3 text-sm font-semibold text-ink/60 hover:text-ink disabled:opacity-30"
        >
          Next →
        </button>
      </div>

      <div className="flex flex-col gap-2">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-ink/50">
          Words this round
        </h2>
        {round.playerWords.map((entry) => {
          const words = sortWordsLongestFirst(entry.words)
          return (
            <div
              key={entry.playerId}
              className="rounded-xl bg-white/70 px-3 py-3 sm:px-4"
            >
              <p className="font-semibold text-ink">
                {entry.name}
                {entry.playerId === yourId ? ' (you)' : ''}
                {entry.playerId === hostId ? (
                  <span className="ml-2 text-[10px] font-bold uppercase tracking-wide text-ember">
                    Host
                  </span>
                ) : null}
              </p>
              <p className="mb-2 text-xs text-ink/50">
                {words.length} word{words.length === 1 ? '' : 's'}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {words.length === 0 ? (
                  <p className="text-xs text-ink/45">No words found</p>
                ) : (
                  words.map((w) => (
                    <WordChip
                      key={w}
                      word={w}
                      interactive
                      active={previewWord === w}
                      onHighlight={onPreviewWord}
                    />
                  ))
                )}
              </div>
            </div>
          )
        })}
      </div>

      {missed.length > 0 && (
        <div>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
            Missed this round
          </h2>
          <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3">
            {missed.map((w) => (
              <WordChip
                key={w}
                word={w}
                interactive
                active={previewWord === w}
                onHighlight={onPreviewWord}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
