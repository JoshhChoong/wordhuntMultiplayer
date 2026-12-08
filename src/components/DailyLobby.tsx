import { useGameStore } from '../store/gameStore'
import { dailyDateKey } from '../shared/dailyChallenge'
import { RoomHeader } from './RoomHeader'

export function DailyLobby() {
  const displayName = useGameStore((s) => s.displayName)
  const dailyDate = useGameStore((s) => s.dailyDate)
  const startDailyMatch = useGameStore((s) => s.startDailyMatch)
  const error = useGameStore((s) => s.error)

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-lg flex-col gap-5 px-5 py-8 sm:gap-6 sm:px-6 sm:py-10">
      <RoomHeader title="Daily Challenge" />

      <header className="border-b border-rule pb-4 text-center">
        <p className="meta">{dailyDate ?? dailyDateKey()}</p>
      </header>

      <p className="text-center text-sm leading-relaxed text-muted">
        Only one attempt, make it count!
      </p>

      <p className="text-center font-medium text-ink">
        Playing as {displayName.trim() || 'You'}
      </p>

      <button
        type="button"
        onClick={startDailyMatch}
        className="btn btn-primary mt-auto"
      >
        Start Challenge
      </button>

      {error && (
        <p className="text-center text-sm italic text-accent" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
