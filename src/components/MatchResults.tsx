import { useGameStore } from '../store/gameStore'
import { scoreWord } from '../shared/scoring'

export function MatchResults() {
  const state = useGameStore((s) => s.state)
  const yourId = useGameStore((s) => s.yourId)
  const playAgain = useGameStore((s) => s.playAgain)
  const goHome = useGameStore((s) => s.goHome)

  if (!state || state.phase !== 'finished') return null

  const winner = state.players.find((p) => p.id === state.winnerId)
  const isHost = yourId === state.hostId
  const ranked = [...state.players].sort((a, b) => b.score - a.score)

  const missed = state.missedWordsRecap.slice(0, 40)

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

      <section>
        <h2 className="mb-3 text-xs font-semibold uppercase tracking-widest text-ink/50">
          Leaderboard
        </h2>
        <ol className="flex flex-col gap-2">
          {ranked.map((p, i) => (
            <li
              key={p.id}
              className="flex min-h-12 items-center gap-3 rounded-xl bg-white/70 px-3 py-3 sm:px-4"
            >
              <span className="w-5 shrink-0 font-display text-lg text-ink/40 sm:w-6">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-ink">
                  {p.name}
                  {p.id === yourId ? ' (you)' : ''}
                </p>
                <p className="truncate text-xs text-ink/50">
                  {p.wordsFound.length} words
                  {p.longestWord
                    ? ` · longest ${p.longestWord.toUpperCase()}`
                    : ''}
                </p>
              </div>
              <span className="shrink-0 font-display text-lg tabular-nums text-ink sm:text-xl">
                {p.score}
              </span>
            </li>
          ))}
        </ol>
      </section>

      {missed.length > 0 && (
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-widest text-ink/50">
            Missed words (solver)
          </h2>
          <p className="mb-3 text-xs text-ink/45">
            Valid words left on the board(s) that nobody found
          </p>
          <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto overscroll-contain rounded-xl bg-white/50 p-3 sm:max-h-48">
            {missed.map((w) => (
              <span
                key={w}
                className="rounded-md bg-ink/5 px-2 py-0.5 text-xs font-medium uppercase text-ink/70"
                title={`+${scoreWord(w)}`}
              >
                {w}
              </span>
            ))}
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
        ) : (
          <p className="text-center text-sm text-ink/50">
            Waiting for host to restart…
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
