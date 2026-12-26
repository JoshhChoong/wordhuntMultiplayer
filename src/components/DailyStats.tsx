import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { recapBoards } from '../lib/matchRecap'
import { useDefinition } from '../lib/wordBank'
import {
  DAILY_PLAYER_ID,
  averageWordLength,
  countWordsByShareTier,
  wordCountDiff,
  wordLengthDiff,
  type DailyLeaderboardEntry,
} from '../shared/dailyChallenge'
import { scorePopColor, scorePopColorCss } from '../shared/scorePopColor'
import { findWordPath } from '../shared/solver'
import { sortLongestFirst } from '../shared/words'
import { useGameStore } from '../store/gameStore'
import { MiniBoard } from './MiniBoard'
import { RoomHeader } from './RoomHeader'
import { ScoreHistogram } from './ScoreHistogram'
import { WordChip } from './WordChip'

const MAX_MISSED_SHOWN = 60
const SWIPE_MIN_PX = 48

const END_SCREENS = [
  { id: 'words', label: 'Your Words' },
  { id: 'wordLength', label: 'Word Length' },
  { id: 'totalWords', label: 'Total Words' },
  { id: 'distribution', label: 'Score Distribution' },
  { id: 'hallOfFame', label: 'Hall of Fame' },
] as const

const LENGTH_TIERS = [
  { label: '3 letters', len: 3 },
  { label: '4 letters', len: 4 },
  { label: '5 letters', len: 5 },
  { label: '6 letters', len: 6 },
  { label: '7+ letters', len: 7 },
] as const

function ArrowIcon({ direction }: { direction: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-5 w-5"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
    >
      {direction === 'left' ? (
        <path d="M19 12H5M11 6l-6 6 6 6" />
      ) : (
        <path d="M5 12h14M13 6l6 6-6 6" />
      )}
    </svg>
  )
}

function HallOfFameList({
  entries,
  loading,
}: {
  entries: DailyLeaderboardEntry[]
  loading: boolean
}) {
  if (loading && entries.length === 0) {
    return <p className="text-sm italic text-muted">Loading Hall of Fame…</p>
  }
  if (entries.length === 0) {
    return (
      <p className="text-sm italic text-muted">
        No scores for today yet. Check back as more hunters finish.
      </p>
    )
  }

  return (
    <ol className="divide-y divide-rule border-b border-rule">
      {entries.slice(0, 5).map((entry, idx) => {
        const place = entry.rank || idx + 1
        return (
          <li
            key={`${place}-${entry.name}-${entry.score}-${idx}`}
            className={`flex items-center gap-3 py-3 ${
              entry.isYou ? 'border-l-2 border-accent bg-accent/10 pl-3 pr-2' : 'px-1'
            }`}
          >
            <span
              className={`w-7 shrink-0 font-masthead text-2xl font-black tabular-nums ${
                place === 1 ? 'text-accent' : 'text-muted'
              }`}
            >
              {place}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate font-headline text-lg font-semibold text-ink">
                {entry.name}
                {entry.isYou && (
                  <span className="ml-2 inline-block bg-accent px-1.5 py-0.5 align-middle font-mono text-[10px] leading-none font-semibold tracking-[0.08em] text-paper uppercase">
                    You
                  </span>
                )}
              </p>
            </div>
            <span className="shrink-0 font-headline text-xl font-semibold tabular-nums text-ink sm:text-2xl">
              {entry.score.toLocaleString('en-US')}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

export function DailyStats() {
  const state = useGameStore((s) => s.state)
  const boardSnapshots = useGameStore((s) => s.boardSnapshots)
  const dailyStats = useGameStore((s) => s.dailyStats)
  const dailyStatsLoading = useGameStore((s) => s.dailyStatsLoading)
  const dailyDate = useGameStore((s) => s.dailyDate)
  const refreshDailyStats = useGameStore((s) => s.refreshDailyStats)
  const shareDailyResult = useGameStore((s) => s.shareDailyResult)

  const [copied, setCopied] = useState(false)
  const [screenIndex, setScreenIndex] = useState(0)
  const [previewWord, setPreviewWord] = useState<string | null>(null)
  const swipeStartX = useRef<number | null>(null)

  useEffect(() => {
    void refreshDailyStats()
  }, [refreshDailyStats])

  // Refetch when returning to the tab after Eastern midnight
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshDailyStats()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [refreshDailyStats])

  const canGoPrev = screenIndex > 0
  const canGoNext = screenIndex < END_SCREENS.length - 1
  const prevScreen = canGoPrev ? END_SCREENS[screenIndex - 1] : null
  const nextScreen = canGoNext ? END_SCREENS[screenIndex + 1] : null

  const goPrev = useCallback(() => {
    setScreenIndex((i) => Math.max(0, i - 1))
  }, [])

  const goNext = useCallback(() => {
    setScreenIndex((i) => Math.min(END_SCREENS.length - 1, i + 1))
  }, [])

  // Keyboard arrow navigation between end screens
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goPrev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goNext()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [goPrev, goNext])

  const player = state?.players.find((p) => p.id === DAILY_PLAYER_ID) ?? null
  const score = player?.score ?? 0
  const wordsFound = useMemo(
    () => sortLongestFirst(player?.wordsFound ?? []),
    [player?.wordsFound],
  )

  const boards = useMemo(
    () => (state?.phase === 'finished' ? recapBoards(state, boardSnapshots) : []),
    [state, boardSnapshots],
  )
  const board = boards[0] ?? null
  const missed = useMemo(
    () => (board ? sortLongestFirst(board.missedWords).slice(0, MAX_MISSED_SHOWN) : []),
    [board],
  )

  const previewPath = useMemo(
    () => (board && previewWord ? findWordPath(board.board, previewWord) : null),
    [board, previewWord],
  )
  const shownWord = previewWord && previewPath ? previewWord : null
  const shownDefinition = useDefinition(shownWord)

  const selectWord = (word: string | null) => {
    const onBoard = word && board && findWordPath(board.board, word)
    setPreviewWord(onBoard ? word : null)
  }

  // Ignore a stale payload from a previous Eastern day
  const statsForToday =
    dailyStats && dailyDate && dailyStats.date === dailyDate ? dailyStats : null
  const buckets = statsForToday?.buckets ?? []
  const leaderboard = statsForToday?.leaderboard ?? []
  const yourAvgWordLength = useMemo(
    () => averageWordLength(wordsFound),
    [wordsFound],
  )
  const wordLengthTierCounts = useMemo(
    () => countWordsByShareTier(wordsFound),
    [wordsFound],
  )
  const fieldAvgWordLength = statsForToday?.averageWordLength ?? null
  const fieldWordLengthCount = statsForToday?.wordLengthPlayerCount ?? 0
  const lengthComparison = useMemo(
    () =>
      yourAvgWordLength != null &&
      fieldAvgWordLength != null &&
      fieldWordLengthCount >= 2
        ? wordLengthDiff(yourAvgWordLength, fieldAvgWordLength)
        : null,
    [yourAvgWordLength, fieldAvgWordLength, fieldWordLengthCount],
  )
  const fieldAvgWordCount = statsForToday?.averageWordCount ?? null
  const fieldWordCountPlayers = statsForToday?.wordCountPlayerCount ?? 0
  const wordCountComparison = useMemo(
    () =>
      fieldAvgWordCount != null && fieldWordCountPlayers >= 2
        ? wordCountDiff(wordsFound.length, fieldAvgWordCount)
        : null,
    [wordsFound.length, fieldAvgWordCount, fieldWordCountPlayers],
  )
  const totalPossibleWords = state?.allPossibleWords.length ?? 0
  const activeScreen = END_SCREENS[screenIndex]!

  const onShare = async () => {
    const ok = await shareDailyResult()
    if (!ok) return
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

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

  return (
    <div
      className="relative mx-auto flex min-h-(--app-height) max-w-3xl flex-col gap-6 px-5 py-8 sm:gap-8 sm:px-6 sm:py-10 md:px-20"
      onTouchStart={(e) => {
        swipeStartX.current = e.changedTouches[0]?.clientX ?? null
      }}
      onTouchEnd={(e) => {
        const start = swipeStartX.current
        const end = e.changedTouches[0]?.clientX
        swipeStartX.current = null
        if (start == null || end == null) return
        const delta = end - start
        if (Math.abs(delta) < SWIPE_MIN_PX) return
        if (delta < 0) goNext()
        else goPrev()
      }}
    >
      {/* Desktop side navigation buttons */}
      <button
        type="button"
        onClick={goPrev}
        disabled={!canGoPrev}
        aria-label={prevScreen ? `Previous screen: ${prevScreen.label}` : 'Previous end screen'}
        className="fixed top-1/2 left-4 z-20 hidden min-h-12 min-w-12 -translate-y-1/2 cursor-pointer flex-col items-center justify-center gap-1 border border-ink bg-ink px-3 py-2.5 text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper disabled:text-rule disabled:hover:bg-paper md:flex lg:left-6 lg:min-w-28"
      >
        <ArrowIcon direction="left" />
        <span className="hidden font-mono text-[10px] leading-tight font-semibold tracking-[0.06em] uppercase lg:block">
          {prevScreen ? prevScreen.label : 'Start'}
        </span>
      </button>

      <button
        type="button"
        onClick={goNext}
        disabled={!canGoNext}
        aria-label={nextScreen ? `Next screen: ${nextScreen.label}` : 'Next end screen'}
        className="fixed top-1/2 right-4 z-20 hidden min-h-12 min-w-12 -translate-y-1/2 cursor-pointer flex-col items-center justify-center gap-1 border border-ink bg-ink px-3 py-2.5 text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper disabled:text-rule disabled:hover:bg-paper md:flex lg:right-6 lg:min-w-28"
      >
        <ArrowIcon direction="right" />
        <span className="hidden font-mono text-[10px] leading-tight font-semibold tracking-[0.06em] uppercase lg:block">
          {nextScreen ? nextScreen.label : 'End'}
        </span>
      </button>

      {/* Constant scoring report header */}
      <div className="mx-auto flex w-full max-w-lg flex-col gap-6 sm:gap-7">
        <RoomHeader title="How you did" />

        <header className="border-b border-rule pb-5">
          <p className="meta text-center">{dailyDate}</p>
          <div className="mt-3 grid grid-cols-2 items-center gap-4 divide-x divide-rule">
            <div className="text-center">
              <p className="font-headline text-lg italic text-ink sm:text-xl">
                Your score
              </p>
              <p className="mt-1 font-masthead text-4xl font-black tabular-nums text-ink sm:text-5xl">
                {score}
              </p>
              <p className="mt-1 font-headline text-lg italic text-ink sm:text-xl">
                points
              </p>
            </div>
            <div className="px-2 text-center sm:px-3">
              <p className="font-headline text-lg italic text-ink sm:text-xl">
                You ranked
              </p>
              <p className="mt-1 font-masthead text-4xl font-black tabular-nums text-ink sm:text-5xl">
                {statsForToday?.rank != null ? `#${statsForToday.rank}` : '—'}
              </p>
              <p className="mt-1 font-headline text-base italic leading-snug text-ink sm:text-lg">
                {statsForToday?.rank != null && statsForToday.total > 0
                  ? `of ${statsForToday.total} player${statsForToday.total === 1 ? '' : 's'} today`
                  : dailyStatsLoading
                    ? 'Ranking…'
                    : 'today'}
              </p>
            </div>
          </div>
        </header>

        <button
          type="button"
          onClick={() => void onShare()}
          className={`btn ${copied ? 'btn-ink' : 'btn-primary'}`}
        >
          {copied ? 'Copied!' : 'Share your result'}
        </button>
      </div>

      {/* Active end screen content */}
      <main className="w-full flex-1">
        {activeScreen.id === 'words' && board && (
          <div className="flex flex-col gap-6 md:grid md:grid-cols-2 md:gap-x-0">
            <section className="md:border-r md:border-rule md:pr-6">
              <div className="mb-3 flex items-baseline justify-between border-t-2 border-ink pt-2">
                <h2 className="font-headline text-xl leading-tight font-semibold text-ink">
                  Your words
                </h2>
                <span className="meta">
                  {wordsFound.length} {wordsFound.length === 1 ? 'word' : 'words'}
                </span>
              </div>
              {wordsFound.length === 0 ? (
                <p className="border-b border-rule pb-4 text-sm italic text-muted">
                  No words found
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5 border-b border-rule pb-4">
                  {chips(wordsFound)}
                </div>
              )}
            </section>

            <div className="flex flex-col gap-6 md:pl-6">
              <section>
                <h2 className="section-head mb-2">Preview</h2>
                <div className="flex min-h-[13.5rem] flex-col items-center gap-4 border-b border-rule py-4 sm:flex-row sm:items-start sm:justify-center sm:gap-6">
                  <MiniBoard
                    board={board.board}
                    path={shownWord ? previewPath : null}
                    word={shownWord ?? undefined}
                  />
                  <div className="h-24 w-full overflow-y-auto text-center sm:h-auto sm:max-h-44 sm:w-56 sm:text-left">
                    {shownWord ? (
                      <>
                        <p className="font-headline text-xl font-semibold uppercase tracking-wide text-ink">
                          {shownWord}
                        </p>
                        {shownDefinition && (
                          <p className="mt-1 text-sm leading-snug text-ink">
                            {shownDefinition}
                          </p>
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
                  <h2 className="section-head mb-2">Missed words</h2>
                  <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain border-b border-rule pt-1 pb-3 sm:max-h-48">
                    {chips(missed)}
                  </div>
                </section>
              )}
            </div>
          </div>
        )}

        {activeScreen.id === 'wordLength' && (
          <section className="mx-auto max-w-lg">
            <h2 className="section-head mb-3">Word length</h2>
            <div className="border border-rule bg-paper px-5 py-6 text-center sm:px-6">
              {yourAvgWordLength == null ? (
                <p className="font-headline text-lg italic text-muted">
                  You didn&apos;t find any words this round.
                </p>
              ) : (
                <>
                  <p className="font-headline text-lg italic text-ink sm:text-xl">
                    Your average word length was
                  </p>
                  <p className="mt-1 font-masthead text-5xl font-black tabular-nums text-ink sm:text-6xl">
                    {yourAvgWordLength.toFixed(2)}
                  </p>
                  <p className="mt-1 font-headline text-lg italic text-ink sm:text-xl">
                    letters long
                  </p>

                  <div className="my-5 border-t border-rule" />

                  {lengthComparison && fieldAvgWordLength != null ? (
                    lengthComparison.direction === 'same' ? (
                      <>
                        <p className="font-headline text-base italic text-muted sm:text-lg">
                          That&apos;s right on par with the average player&apos;s
                        </p>
                        <p className="mt-1 font-masthead text-3xl font-black tabular-nums text-ink sm:text-4xl">
                          {fieldAvgWordLength.toFixed(2)}{' '}
                          <span className="font-headline text-lg font-normal italic">
                            letters long
                          </span>
                        </p>
                      </>
                    ) : (
                      <>
                        <p className="font-headline text-base italic text-muted sm:text-lg">
                          That&apos;s
                        </p>
                        <p
                          className={`mt-1 font-masthead text-3xl font-black tabular-nums sm:text-4xl ${
                            lengthComparison.direction === 'longer'
                              ? 'text-accent'
                              : 'text-ink'
                          }`}
                        >
                          {lengthComparison.percent}% {lengthComparison.direction}
                        </p>
                        <p className="mt-1 font-headline text-base italic text-ink sm:text-lg">
                          than the average player&apos;s average word of{' '}
                          <span className="font-masthead text-xl font-black not-italic tabular-nums text-ink sm:text-2xl">
                            {fieldAvgWordLength.toFixed(2)}
                          </span>{' '}
                          letters long
                        </p>
                      </>
                    )
                  ) : dailyStatsLoading ? (
                    <p className="font-headline text-base italic text-muted">
                      Comparing with today&apos;s players…
                    </p>
                  ) : (
                    <p className="font-headline text-base italic text-muted">
                      Check back as more players finish to see how you compare.
                    </p>
                  )}
                </>
              )}
            </div>

            {wordsFound.length > 0 && (
              <div className="mt-5">
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="meta">Your breakdown</p>
                  {player?.longestWord && (
                    <p className="meta flex items-center gap-1.5">
                      <span>Longest:</span>
                      <span
                        className="px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-[0.08em] uppercase"
                        style={scorePopColorCss(player.longestWord.length)}
                      >
                        {player.longestWord}
                      </span>
                    </p>
                  )}
                </div>
                <ul className="space-y-2 border border-rule bg-paper px-4 py-3.5 sm:px-5">
                  {LENGTH_TIERS.map((tier, idx) => {
                    const count = wordLengthTierCounts[idx] ?? 0
                    const maxCount = Math.max(1, ...wordLengthTierCounts)
                    const pct = Math.round((count / maxCount) * 100)
                    return (
                      <li
                        key={tier.label}
                        className="grid grid-cols-[5.5rem_1fr_2.5rem] items-center gap-3"
                      >
                        <span className="meta text-ink">{tier.label}</span>
                        <div className="h-3 border border-rule bg-paper">
                          {count > 0 && (
                            <div
                              className="h-full"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: scorePopColor(tier.len),
                              }}
                            />
                          )}
                        </div>
                        <span className="text-right font-mono text-xs font-semibold tabular-nums text-ink">
                          {count}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </section>
        )}

        {activeScreen.id === 'totalWords' && (
          <section className="mx-auto max-w-lg">
            <h2 className="section-head mb-3">Total words</h2>
            <div className="border border-rule bg-paper px-5 py-6 text-center sm:px-6">
              <p className="font-headline text-lg italic text-ink sm:text-xl">
                You got
              </p>
              <p className="mt-1 font-masthead text-5xl font-black tabular-nums text-ink sm:text-6xl">
                {wordsFound.length}
              </p>
              <p className="mt-1 font-headline text-lg italic text-ink sm:text-xl">
                {wordsFound.length === 1 ? 'word' : 'words'}
              </p>

              <div className="my-5 border-t border-rule" />

              {wordCountComparison && fieldAvgWordCount != null ? (
                wordCountComparison.direction === 'same' ? (
                  <>
                    <p className="font-headline text-base italic text-muted sm:text-lg">
                      That&apos;s right on par with the average person
                    </p>
                    <p className="mt-1 font-masthead text-3xl font-black tabular-nums text-ink sm:text-4xl">
                      {fieldAvgWordCount}{' '}
                      <span className="font-headline text-lg font-normal italic">
                        {fieldAvgWordCount === 1 ? 'word' : 'words'}
                      </span>
                    </p>
                  </>
                ) : (
                  <>
                    <p className="font-headline text-base italic text-muted sm:text-lg">
                      That&apos;s
                    </p>
                    <p
                      className={`mt-1 font-masthead text-3xl font-black tabular-nums sm:text-4xl ${
                        wordCountComparison.direction === 'more'
                          ? 'text-accent'
                          : 'text-ink'
                      }`}
                    >
                      {wordCountComparison.diff} {wordCountComparison.direction}
                    </p>
                    <p className="mt-1 font-headline text-base italic text-ink sm:text-lg">
                      than the average person&apos;s{' '}
                      <span className="font-masthead text-xl font-black not-italic tabular-nums text-ink sm:text-2xl">
                        {fieldAvgWordCount}
                      </span>{' '}
                      {fieldAvgWordCount === 1 ? 'word' : 'words'}
                    </p>
                  </>
                )
              ) : dailyStatsLoading ? (
                <p className="font-headline text-base italic text-muted">
                  Comparing with today&apos;s players…
                </p>
              ) : (
                <p className="font-headline text-base italic text-muted">
                  Check back as more players finish to see how you compare.
                </p>
              )}
            </div>

            {totalPossibleWords > 0 && (
              <div className="mt-5">
                <div className="mb-2 flex items-baseline justify-between">
                  <p className="meta">Board coverage</p>
                  <p className="meta">
                    <span className="text-ink">{wordsFound.length}</span> of{' '}
                    <span className="text-ink">{totalPossibleWords}</span> possible
                  </p>
                </div>
                <div className="border border-rule bg-paper px-4 py-3.5 sm:px-5">
                  <div className="h-3 border border-rule bg-paper">
                    {wordsFound.length > 0 && (
                      <div
                        className="h-full bg-accent"
                        style={{
                          width: `${Math.min(
                            100,
                            Math.max(
                              2,
                              Math.round((wordsFound.length / totalPossibleWords) * 100),
                            ),
                          )}%`,
                        }}
                      />
                    )}
                  </div>
                  <p className="meta mt-2 text-right text-ink">
                    {Math.round((wordsFound.length / totalPossibleWords) * 100)}% of today&apos;s board
                  </p>
                </div>
              </div>
            )}
          </section>
        )}

        {activeScreen.id === 'distribution' && (
          <section className="mx-auto max-w-lg">
            <h2 className="section-head mb-3">Score distribution</h2>
            {dailyStatsLoading && buckets.length === 0 ? (
              <p className="text-sm italic text-muted">Loading results…</p>
            ) : buckets.length === 0 ? (
              <p className="text-sm italic text-muted">
                No scores for today yet. Check back as more hunters finish.
              </p>
            ) : (
              <div className="border border-rule bg-paper px-3 py-4 sm:px-4">
                {statsForToday?.rank != null && statsForToday.total > 0 && (
                  <div className="mb-3">
                    {statsForToday.betterThanPercent != null ? (
                      <p className="font-headline text-base italic text-accent sm:text-lg">
                        Better than {statsForToday.betterThanPercent}% of players
                      </p>
                    ) : (
                      <p className="font-headline text-base italic text-muted sm:text-lg">
                        First player today
                      </p>
                    )}
                  </div>
                )}
                <ScoreHistogram
                  buckets={buckets}
                  yourScore={score}
                  average={statsForToday?.average ?? null}
                />
              </div>
            )}
          </section>
        )}

        {activeScreen.id === 'hallOfFame' && (
          <section className="mx-auto max-w-lg">
            <div className="mb-3 flex items-baseline justify-between border-t-2 border-ink pt-2">
              <h2 className="font-headline text-xl leading-tight font-semibold text-ink">
                Hall of Fame
              </h2>
              <span className="meta">Top 5 today</span>
            </div>
            <HallOfFameList
              entries={leaderboard}
              loading={dailyStatsLoading}
            />
          </section>
        )}
      </main>

      {/* Bottom screen indicator + mobile navigation */}
      <nav
        aria-label="End screen navigation"
        className="sticky bottom-4 z-10 mt-auto flex justify-center pt-2"
      >
        <div className="inline-flex items-center gap-3 border-2 border-ink bg-paper px-3 py-2">
          <button
            type="button"
            onClick={goPrev}
            disabled={!canGoPrev}
            aria-label={prevScreen ? `Previous screen: ${prevScreen.label}` : 'Previous end screen'}
            className="flex h-9 w-9 items-center justify-center border border-ink bg-ink text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper disabled:text-rule disabled:hover:bg-paper md:hidden"
          >
            <ArrowIcon direction="left" />
          </button>

          <div className="flex flex-col items-center gap-1.5 px-1">
            <div className="flex items-center gap-2" role="tablist" aria-label="End screens">
              {END_SCREENS.map((item, i) => {
                const active = i === screenIndex
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-label={`Go to ${item.label} (${i + 1} of ${END_SCREENS.length})`}
                    onClick={() => setScreenIndex(i)}
                    className={`h-3 cursor-pointer border transition-all ${
                      active
                        ? 'w-6 border-ink bg-accent'
                        : 'w-3 border-ink bg-paper hover:bg-ink'
                    }`}
                  />
                )
              })}
            </div>
            <p className="meta text-[10px] text-ink" aria-live="polite">
              {activeScreen.label} · Screen {screenIndex + 1} of {END_SCREENS.length}
            </p>
          </div>

          <button
            type="button"
            onClick={goNext}
            disabled={!canGoNext}
            aria-label={nextScreen ? `Next screen: ${nextScreen.label}` : 'Next end screen'}
            className="flex h-9 w-9 items-center justify-center border border-ink bg-ink text-paper transition-colors hover:bg-accent disabled:cursor-not-allowed disabled:border-rule disabled:bg-paper disabled:text-rule disabled:hover:bg-paper md:hidden"
          >
            <ArrowIcon direction="right" />
          </button>
        </div>
      </nav>
    </div>
  )
}
