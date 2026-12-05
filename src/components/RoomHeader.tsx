import { useGameStore } from '../store/gameStore'

/** Top row of the lobby and results screens: the way out, and the code to share. */
export function RoomHeader({ code }: { code: string }) {
  const goHome = useGameStore((s) => s.goHome)
  return (
    <div className="flex items-start justify-between gap-4">
      <button
        type="button"
        onClick={goHome}
        className="min-h-11 min-w-11 -ml-2 rounded-lg px-2 text-sm text-ink/50 hover:text-ink"
      >
        ← Leave
      </button>
      <div className="shrink-0 text-right">
        <p className="text-xs uppercase tracking-widest text-ink/45">Room code</p>
        <p className="font-code text-3xl uppercase text-ink sm:text-4xl">{code}</p>
      </div>
    </div>
  )
}
