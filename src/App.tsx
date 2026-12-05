import { Analytics } from '@vercel/analytics/react'
import { Home } from './components/Home'
import { Lobby } from './components/Lobby'
import { Board } from './components/Board'
import { EliminationHud } from './components/EliminationHud'
import { MatchResults } from './components/MatchResults'
import { useGameStore } from './store/gameStore'

function MatchView() {
  const phase = useGameStore((s) => s.state?.phase)

  if (phase === 'finished') {
    return <MatchResults />
  }

  return (
    <div className="mx-auto flex h-full min-h-0 w-full max-w-lg flex-col gap-2 overflow-hidden px-3 py-2 sm:gap-4 sm:px-4 sm:py-6">
      <div className="relative z-10 shrink-0 overflow-x-clip">
        <EliminationHud />
      </div>
      {phase === 'countdown' ? (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-10">
          <p className="font-display text-5xl text-ember sm:text-6xl">Ready</p>
          <p className="mt-2 text-ink/60">Board drops in…</p>
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center overflow-x-clip pt-1 pb-1">
          <Board />
        </div>
      )}
    </div>
  )
}

export default function App() {
  const screen = useGameStore((s) => s.screen)

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col">
        {screen === 'home' ? <Home /> : screen === 'lobby' ? <Lobby /> : <MatchView />}
      </div>
      <Analytics />
    </>
  )
}
