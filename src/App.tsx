import { useEffect } from 'react'
import { Analytics } from '@vercel/analytics/react'
import { DailyLobby } from './components/DailyLobby'
import { DailyStats } from './components/DailyStats'
import { Home } from './components/Home'
import { HowToPlayModal } from './components/HowToPlayModal'
import { Lobby } from './components/Lobby'
import { Board } from './components/Board'
import { EliminationHud } from './components/EliminationHud'
import { MatchResults } from './components/MatchResults'
import { roomFromUrl } from './lib/roomUrl'
import { isDailyChallengePath } from './shared/dailyChallenge'
import { useGameStore } from './store/gameStore'

function MatchView() {
  const phase = useGameStore((s) => s.state?.phase)
  const dailyMode = useGameStore((s) => s.dailyMode)

  if (phase === 'finished') {
    return dailyMode ? <DailyStats /> : <MatchResults />
  }

  return (
    // Exactly one screen tall and never scrolls: the board takes whatever room the
    // standings leave, and once it is at its minimum the standings list scrolls
    <div className="mx-auto flex h-(--app-height) max-w-lg flex-col gap-2 overflow-hidden px-3 py-2 sm:gap-4 sm:px-4 sm:py-6 short:max-w-3xl short:flex-row short:items-center short:gap-6 short:py-3">
      <div className="relative z-10 flex min-h-0 flex-col overflow-x-clip short:max-h-full short:w-[min(20rem,42%)] short:shrink-0">
        <EliminationHud />
      </div>
      {/* A size container, so the board can measure the room it has (see Board).
          Stacked, it keeps room for the word strip plus a 14rem board. */}
      <div className="flex shrink-0 grow basis-[19rem] flex-col items-center justify-center py-1 [container-type:size] short:min-w-0 short:basis-0 short:self-stretch">
        {phase === 'countdown' ? (
          <>
            <p className="font-masthead text-5xl font-black tracking-tight text-accent sm:text-6xl">
              Ready
            </p>
            <p className="mt-3 border-t border-rule pt-2 font-headline text-lg italic text-muted">
              Board drops in…
            </p>
          </>
        ) : (
          <Board />
        )}
      </div>
    </div>
  )
}

export default function App() {
  const screen = useGameStore((s) => s.screen)
  const openDailyChallenge = useGameStore((s) => s.openDailyChallenge)
  const howToPlayOpen = useGameStore((s) => s.howToPlayOpen)
  const openHowToPlay = useGameStore((s) => s.openHowToPlay)
  const dismissHowToPlay = useGameStore((s) => s.dismissHowToPlay)

  // First-time visitor opening a shared lobby invite link: show How to Play right away.
  useEffect(() => {
    if (!roomFromUrl()) return
    openHowToPlay()
  }, [openHowToPlay])

  // Shared links: if a name is already cached, skip Home and open daily.
  // Otherwise Home prompts for a name and continues on submit (don't open mid-typing).
  useEffect(() => {
    if (!isDailyChallengePath(window.location.pathname)) return
    const { screen: current, displayName } = useGameStore.getState()
    if (current !== 'home') return
    if (!displayName.trim()) return
    openDailyChallenge()
  }, [openDailyChallenge])

  return (
    <>
      {screen === 'home' ? (
        <Home />
      ) : screen === 'lobby' ? (
        <Lobby />
      ) : screen === 'dailyLobby' ? (
        <DailyLobby />
      ) : screen === 'dailyStats' ? (
        <DailyStats />
      ) : (
        <MatchView />
      )}
      {howToPlayOpen && <HowToPlayModal onStart={dismissHowToPlay} />}
      <Analytics />
    </>
  )
}
