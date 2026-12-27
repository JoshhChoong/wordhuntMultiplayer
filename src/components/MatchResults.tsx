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
  return <h2 className={`${gap} section-head first-letter:uppercase`}>{children}</h2>
}

function Tag({ children, color }: { children: ReactNode; color: string }) {
  return (
    <span
      className={`ml-2 inline-block px-1.5 py-0.5 align-middle font-mono text-[10px] leading-none font-semibold tracking-[0.08em] uppercase ${color}`}
    >
      {children}
    </span>
  )
}

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const boardSnapshots = useGameStore((s) => s.boardSnapshots)
  const yourId = useGameStore((s) => s.yourId)
  const dailyMode = useGameStore((s) => s.dailyMode)
  const playAgain = useGameStore((s) => s.playAgain)
  const returnToLobby = useGameStore((s) => s.returnToLobby)
  const showDailyHowYouDid = useGameStore((s) => s.showDailyHowYouDid)
  const shareDailyResult = useGameStore((s) => s.shareDailyResult)
  /** "board:player" keys of the leaderboard rows whose words are hidden */
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())
  const [previewWord, setPreviewWord] = useState<string | null | undefined>(undefined)
  const [boardIndex, setBoardIndex] = useState(0)
  const [shareCopied, setShareCopied] = useState(false)
  const swipeStartX = useRef<number | null>(null)

  const onShareDaily = async () => {
    const ok = await shareDailyResult()
    if (!ok) return
    setShareCopied(true)
    window.setTimeout(() => setShareCopied(false), 1600)
  }

  const boards = useMemo(
    () => (state?.phase === 'finished' ? recapBoards(state, boardSnapshots) : []),
    [state, boardSnapshots],
  )
  const index = Math.min(Math.max(0, boardIndex), Math.max(0, boards.length - 1))
  const board = boards[index] ?? null

  const ranked = useMemo(
    () => (board && state ? rankBoard(board, state.players) : []),
    [board, state],
  )
  const defaultPreviewWord = useMemo(() => {
    if (!board) return null
    const yourWords = ranked.find((entry) => entry.playerId === yourId)?.words ?? []
    return yourWords.find((w) => findWordPath(board.board, w) !== null) ?? null
  }, [board, ranked, yourId])
  const activePreviewWord = previewWord === undefined ? defaultPreviewWord : previewWord
  const previewPath = useMemo(
    () => (board && activePreviewWord ? findWordPath(board.board, activePreviewWord) : null),
    [board, activePreviewWord],
  )
  const shownWord = activePreviewWord && previewPath ? activePreviewWord : null
  const shownDefinition = useDefinition(shownWord)

  if (!state || state.phase !== 'finished') return null

  const winner = state.players.find((p) => p.id === state.winnerId)
  const readyIds = state.readyPlayerIds ?? []
  const lobbyIds = state.lobbyPlayerIds ?? []
  const playerCount = state.players.length
  const readyCount = readyIds.filter((id) =>
    state.players.some((p) => p.id === id),
  ).length
  const lobbyCount = lobbyIds.filter((id) =>
    state.players.some((p) => p.id === id),
  ).length
  const missed = board
    ? sortLongestFirst(board.missedWords).slice(0, MAX_MISSED_SHOWN)
    : []
  const singleBoard = boards.length === 1
  const useTwoCol = !dailyMode && playerCount >= 2
  const boardLabel = (suffix: string) =>
    singleBoard ? suffix : `Board ${index + 1} ${suffix}`

  const selectBoard = (next: number) => {
    if (next < 0 || next >= boards.length) return
    setBoardIndex(next)
    setPreviewWord(undefined)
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
        active={shownWord === w}
        onHighlight={selectWord}
      />
    ))

  const leaderboardRow = (entry: RankedEntry, place: number) => {
    const key = `${index}:${entry.playerId}`
    const expanded = !collapsed.has(key)
    return (
      <li key={entry.playerId} className="py-3">
        <button
          type="button"
          className="group flex w-full min-h-12 items-center gap-3 text-left"
          onClick={() => toggleWords(key)}
          aria-expanded={expanded}
        >
          <span className="w-6 shrink-0 font-masthead text-2xl font-black text-muted sm:w-7">
            {place}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-headline text-lg font-semibold text-ink decoration-accent underline-offset-4 group-hover:underline">
              {entry.name}
              {entry.playerId === yourId ? ' (you)' : ''}
              {!dailyMode && entry.playerId === state.hostId && (
                <Tag color="bg-accent text-paper">Host</Tag>
              )}
              {!dailyMode && entry.eliminated && (
                <Tag color="border border-accent text-accent">Eliminated</Tag>
              )}
            </p>
            <p className="meta truncate">
              {entry.eliminated && entry.words.length === 0
                ? 'Eliminated'
                : `${entry.words.length} words`}
              {expanded ? ' · hide' : ' · show words'}
            </p>
          </div>
          <span className="shrink-0 font-headline text-xl font-semibold tabular-nums text-ink sm:text-2xl">
            {entry.score}
          </span>
        </button>
        {expanded && (
          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-dashed border-rule pt-3">
            {entry.words.length === 0 ? (
              <p className="text-xs italic text-muted">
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
    <div
      className={`mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10 ${
        useTwoCol ? 'md:max-w-4xl' : ''
      }`}
    >
      <RoomHeader
        code={dailyMode ? undefined : state.code}
        title={dailyMode ? 'Daily Challenge' : 'Victory!'}
      />

      <header className="border-b border-rule pb-5">
        <p className="mx-auto max-w-xl text-center font-headline text-xl italic text-ink sm:text-2xl">
          {dailyMode ? (
            <>
              You scored{' '}
              <span className="font-semibold not-italic tabular-nums">
                {state.players.find((p) => p.id === yourId)?.score ?? 0}
              </span>
            </>
          ) : winner ? (
            <>
              <span className="font-semibold not-italic">{winner.name}</span> takes the crown
            </>
          ) : (
            'No survivors'
          )}
        </p>
      </header>

      <div className="mx-auto flex w-full max-w-xl flex-col gap-2">
        {dailyMode ? (
          <>
            <button
              type="button"
              onClick={showDailyHowYouDid}
              className="btn btn-primary"
            >
              See how you compare to others
            </button>
            <button
              type="button"
              onClick={() => void onShareDaily()}
              className={`btn ${shareCopied ? 'btn-ink' : 'btn-outline'}`}
            >
              {shareCopied ? 'Copied!' : 'Share your result'}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={playAgain} className="btn btn-primary">
              Play again
            </button>
            <button
              type="button"
              onClick={returnToLobby}
              className="btn btn-outline"
            >
              Return to lobby
            </button>
            {(readyCount > 0 || lobbyCount > 0) && (
              <p
                className="border-y border-rule px-4 py-3 text-center text-sm italic text-muted"
                aria-live="polite"
              >
                {readyCount > 0
                  ? `${readyCount}/${playerCount} players ready to play again`
                  : `${lobbyCount}/${playerCount} players returned to lobby`}
              </p>
            )}
          </>
        )}
      </div>

      {board && (
        <div
          className={`flex flex-col gap-6 ${
            useTwoCol ? 'md:grid md:grid-cols-2 md:gap-x-0' : ''
          }`}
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
            <nav
              aria-label="Board selector"
              className={useTwoCol ? 'md:col-span-2' : ''}
            >
              <div className="flex overflow-x-auto overscroll-x-contain border-y border-ink [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {boards.map((b, i) => (
                  <button
                    key={`${b.wave}-${i}`}
                    type="button"
                    onClick={() => selectBoard(i)}
                    aria-pressed={i === index}
                    className={`min-h-11 shrink-0 border-r border-rule px-4 font-mono text-xs font-semibold tracking-[0.08em] uppercase transition-colors last:border-r-0 ${
                      i === index
                        ? 'bg-accent text-paper'
                        : 'text-muted hover:bg-accent hover:text-paper'
                    }`}
                  >
                    Board {i + 1}
                  </button>
                ))}
              </div>
            </nav>
          )}

          <section className={useTwoCol ? 'md:border-r md:border-rule md:pr-6' : ''}>
            <Heading gap="mb-1">
              {dailyMode ? 'Your words' : boardLabel('leaderboard')}
            </Heading>
            <ol className="divide-y divide-rule border-b border-rule">
              {ranked.map((entry, i) => leaderboardRow(entry, i + 1))}
            </ol>
          </section>

          <div className={`flex flex-col gap-6 ${useTwoCol ? 'md:pl-6' : ''}`}>
            <section>
              <Heading>{boardLabel('preview')}</Heading>
              <div className="flex min-h-[13.5rem] flex-col items-center gap-4 border-b border-rule py-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
                <MiniBoard
                  board={board.board}
                  path={shownWord ? previewPath : null}
                  word={shownWord ?? undefined}
                />
                {/* Fixed height on phones so picking a word never shifts the lists below */}
                <div className="h-24 w-full overflow-y-auto text-center sm:h-auto sm:max-h-44 sm:w-56 sm:text-left">
                  {shownWord ? (
                    <>
                      <p className="font-headline text-xl font-semibold uppercase tracking-wide text-ink">
                        {shownWord}
                      </p>
                      {shownDefinition && (
                        <p className="mt-1 text-sm leading-snug text-ink">{shownDefinition}</p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm italic text-muted">
                      Tap a word to view it on the board
                    </p>
                  )}
                </div>
              </div>
            </section>

            {missed.length > 0 && (
              <section>
                <Heading>{boardLabel('missed words')}</Heading>
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain border-b border-rule pt-1 pb-3 sm:max-h-48">
                  {chips(missed)}
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
