import { useMemo, useRef, useState, type ReactNode } from 'react'
import { rankBoard, recapBoards, type RankedEntry } from '../lib/matchRecap'
import { useDefinition } from '../lib/wordBank'
import { findWordPath } from '../shared/solver'
import { sortLongestFirst } from '../shared/words'
import { useGameStore } from '../store/gameStore'
import { MiniBoard } from './MiniBoard'
import { RoomHeader } from './RoomHeader'
import { WordChip } from './WordChip'

const MAX_MISSED_SHOWN = 60
const SWIPE_MIN_PX = 48

function Heading({ children, gap = 'mb-2' }: { children: ReactNode; gap?: string }) {
  return (
    <h2 className={`${gap} text-xs font-semibold uppercase tracking-widest text-ink/50`}>
      {children}
    </h2>
  )
}

function Tag({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span className={`ml-2 text-[10px] font-bold uppercase tracking-wide ${color}`}>
      {children}
    </span>
  )
}

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const boardSnapshots = useGameStore((s) => s.boardSnapshots)
  const yourId = useGameStore((s) => s.yourId)
  const playAgain = useGameStore((s) => s.playAgain)
  /** "board:player" keys of the leaderboard rows whose words are hidden */
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [previewWord, setPreviewWord] = useState<string | null>(null)
  const [boardIndex, setBoardIndex] = useState(0)
  const swipeStartX = useRef<number | null>(null)

  const boards = useMemo(
    () => (state?.phase === 'finished' ? recapBoards(state, boardSnapshots) : []),
    [state, boardSnapshots],
  )
  const index = Math.min(Math.max(0, boardIndex), Math.max(0, boards.length - 1))
  const board = boards[index] ?? null

  const previewPath = useMemo(
    () => (board && previewWord ? findWordPath(board.board, previewWord) : null),
    [board, previewWord],
  )
  const shownWord = previewWord && previewPath ? previewWord : null
  const shownDefinition = useDefinition(shownWord)

  if (!state || state.phase !== 'finished') return null

  const winner = state.players.find((p) => p.id === state.winnerId)
  const host = state.players.find((p) => p.id === state.hostId)
  const ranked = board ? rankBoard(board, state.players) : []
  const missed = board
    ? sortLongestFirst(board.missedWords).slice(0, MAX_MISSED_SHOWN)
    : []
  const singleBoard = boards.length === 1
  const boardLabel = (suffix: string) =>
    singleBoard ? suffix : `Board ${index + 1} ${suffix}`

  const selectBoard = (next: number) => {
    if (next < 0 || next >= boards.length) return
    setBoardIndex(next)
    setPreviewWord(null)
  }

  /** Preview a word, as long as it is on the selected board. */
  const selectWord = (word: string | null) => {
    const onBoard = word && board && findWordPath(board.board, word)
    setPreviewWord(onBoard ? word : null)
  }

  const toggleWords = (key: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (!next.delete(key)) next.add(key)
      return next
    })

  const chips = (words: string[]) =>
    words.map((w) => (
      <WordChip
        key={w}
        word={w}
        interactive
        active={previewWord === w}
        onHighlight={selectWord}
      />
    ))

  const leaderboardRow = (entry: RankedEntry, place: number) => {
    const key = `${index}:${entry.playerId}`
    const expanded = !collapsed.has(key)
    return (
      <li key={entry.playerId} className="rounded-xl bg-white/70 px-3 py-3 sm:px-4">
        <button
          type="button"
          className="flex w-full min-h-12 items-center gap-3 text-left"
          onClick={() => toggleWords(key)}
          aria-expanded={expanded}
        >
          <span className="w-5 shrink-0 font-display text-lg text-ink/40 sm:w-6">
            {place}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold text-ink underline-offset-2 hover:underline">
              {entry.name}
              {entry.playerId === yourId ? ' (you)' : ''}
              {entry.playerId === state.hostId && <Tag color="text-ember">Host</Tag>}
              {entry.eliminated && <Tag color="text-danger">Eliminated</Tag>}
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
              chips(entry.words)
            )}
          </div>
        )}
      </li>
    )
  }

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10">
      <RoomHeader code={state.code} />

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
        {!host ? (
          <p className="rounded-xl bg-danger/10 px-4 py-3 text-center text-sm text-danger">
            No host detected. Please leave and create a new lobby
          </p>
        ) : host.id === yourId ? (
          <button
            type="button"
            onClick={playAgain}
            className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25"
          >
            Return to lobby
          </button>
        ) : (
          <p className="rounded-xl bg-ink/5 px-4 py-3 text-center text-sm text-ink/50">
            Waiting for host to starta new game
          </p>
        )}
      </div>

      {board && (
        <div
          className="flex flex-col gap-6"
          // Swipe sideways to move between boards
          onTouchStart={(e) => {
            swipeStartX.current = e.changedTouches[0]?.clientX ?? null
          }}
          onTouchEnd={(e) => {
            const start = swipeStartX.current
            const end = e.changedTouches[0]?.clientX
            swipeStartX.current = null
            if (start == null || end == null || boards.length < 2) return
            const delta = end - start
            if (Math.abs(delta) < SWIPE_MIN_PX) return
            selectBoard(delta < 0 ? index + 1 : index - 1)
          }}
        >
          {!singleBoard && (
            <nav aria-label="Board selector">
              <div className="flex gap-2 overflow-x-auto overscroll-x-contain pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {boards.map((b, i) => (
                  <button
                    key={`${b.wave}-${i}`}
                    type="button"
                    onClick={() => selectBoard(i)}
                    aria-pressed={i === index}
                    className={`min-h-11 shrink-0 rounded-xl px-4 text-sm font-semibold transition ${
                      i === index
                        ? 'bg-ink text-cream shadow-sm'
                        : 'bg-white/70 text-ink/55 ring-1 ring-ink/10 hover:text-ink'
                    }`}
                  >
                    Board {i + 1}
                  </button>
                ))}
              </div>
            </nav>
          )}

          <section>
            <Heading gap="mb-3">{boardLabel('leaderboard')}</Heading>
            <p className="mb-2 text-xs text-ink/45">
              Words found on this board · tap a name to hide or show
            </p>
            <ol className="flex flex-col gap-2">
              {ranked.map((entry, i) => leaderboardRow(entry, i + 1))}
            </ol>
          </section>

          <section>
            <Heading>{boardLabel('preview')}</Heading>
            <div className="flex min-h-[13.5rem] flex-col items-center gap-4 rounded-xl bg-white/60 p-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
              <MiniBoard
                board={board.board}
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
                      <p className="mt-1 text-xs text-ink/60">{shownDefinition}</p>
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

          {missed.length > 0 && (
            <section>
              <Heading>{boardLabel('missed words')}</Heading>
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3 sm:max-h-48">
                {chips(missed)}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
