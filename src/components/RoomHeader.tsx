import { useGameStore } from '../store/gameStore'

/** Masthead of the lobby and results screens: the way out, the title, and the code to share. */
export function RoomHeader({
  code,
  title = 'Word Hunters',
}: {
  code?: string
  title?: string
}) {
  const goHome = useGameStore((s) => s.goHome)
  return (
    <header className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 border-b-4 border-double border-ink pb-3">
      <button
        type="button"
        onClick={goHome}
        className="btn-text min-h-11 justify-self-start text-left"
      >
        ← Leave
      </button>
      <p className="font-masthead text-[clamp(1.5rem,7vw,2.5rem)] leading-none font-black tracking-tight whitespace-nowrap text-ink">
        {title}
      </p>
      {code ? (
        <div className="shrink-0 justify-self-end text-right">
          <p className="meta text-[10px]">Room code</p>
          <p className="font-code text-xl uppercase text-ink sm:text-2xl">{code}</p>
        </div>
      ) : (
        <div />
      )}
    </header>
  )
}
