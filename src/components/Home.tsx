import { useEffect, useRef, useState, type FormEvent } from 'react'
import { roomFromUrl } from '../lib/roomUrl'
import { isDailyChallengePath } from '../shared/dailyChallenge'
import { ROOM_CODE_LENGTH } from '../shared/roomCode'
import { useGameStore } from '../store/gameStore'
import { LobbyList } from './LobbyList'
import { RoomCodeInput } from './RoomCodeInput'

export function Home() {
  const displayName = useGameStore((s) => s.displayName)
  const setDisplayName = useGameStore((s) => s.setDisplayName)
  const createLobby = useGameStore((s) => s.createLobby)
  const joinLobby = useGameStore((s) => s.joinLobby)
  const openDailyChallenge = useGameStore((s) => s.openDailyChallenge)
  const error = useGameStore((s) => s.error)
  const clearError = useGameStore((s) => s.clearError)
  const howToPlayOpen = useGameStore((s) => s.howToPlayOpen)

  const inviteCode = roomFromUrl()
  const dailyLink = isDailyChallengePath(window.location.pathname)
  const [digits, setDigits] = useState(() =>
    inviteCode ? inviteCode.split('') : Array<string>(ROOM_CODE_LENGTH).fill(''),
  )
  const [nameError, setNameError] = useState(false)
  const nameRef = useRef<HTMLInputElement | null>(null)

  // Invite / daily links: focus the name field — never auto-continue as "Player"
  useEffect(() => {
    if (inviteCode) setDigits(inviteCode.split(''))
    if ((!inviteCode && !dailyLink) || howToPlayOpen) return
    const id = window.setTimeout(() => nameRef.current?.focus(), 50)
    return () => clearTimeout(id)
  }, [inviteCode, dailyLink, howToPlayOpen])

  const hasName = displayName.trim().length > 0
  const typedCode = digits.every(Boolean) ? digits.join('') : null
  const timedOut = error !== null && /timed out/i.test(error)

  /** Point at the name field if it is still empty. */
  const requireName = () => {
    setNameError(!hasName)
    if (!hasName) nameRef.current?.focus()
    return hasName
  }

  const join = (code: string | null) => {
    if (code?.length !== ROOM_CODE_LENGTH || !requireName()) return
    clearError()
    setDigits(code.split(''))
    joinLobby(code)
  }

  const onCreateLobby = () => {
    if (!requireName()) return
    clearError()
    createLobby()
  }

  const onDailyChallenge = () => {
    if (!requireName()) return
    clearError()
    openDailyChallenge()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (dailyLink && !inviteCode) {
      onDailyChallenge()
      return
    }
    join(typedCode ?? inviteCode)
  }

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-md flex-col justify-center gap-8 px-5 py-8 sm:gap-10 sm:px-6 sm:py-12">
      <div className="flex flex-1 flex-col justify-center gap-8 sm:gap-10">
        <header className="border-b-4 border-double border-ink pb-3 text-center">
          <h1 className="font-masthead text-[clamp(2.75rem,13vw,4rem)] leading-none font-black tracking-tight whitespace-nowrap text-ink">
            Word Hunters
          </h1>
        </header>

        {inviteCode && (
          <p className="drop-cap -mt-2 text-base leading-relaxed text-ink sm:-mt-4">
            You&apos;ve been invited to room {inviteCode}. Enter a name to join.
          </p>
        )}

        {dailyLink && !inviteCode && (
          <p className="drop-cap -mt-2 text-base leading-relaxed text-ink sm:-mt-4">
            Enter a display name to play today&apos;s daily challenge.
          </p>
        )}

        <form className="flex flex-col gap-8" onSubmit={onSubmit}>
          <label className="flex flex-col gap-2">
            <span className="meta">Display name</span>
            <input
              ref={nameRef}
              className={`field min-h-12 py-3 ${
                nameError ? 'border-accent outline-1 outline-accent' : ''
              }`}
              value={displayName}
              maxLength={16}
              placeholder="Your name"
              autoComplete="nickname"
              enterKeyHint={inviteCode || dailyLink ? 'go' : 'done'}
              autoFocus={(!!inviteCode || dailyLink) && !hasName}
              onChange={(e) => {
                setDisplayName(e.target.value)
                if (e.target.value.trim()) setNameError(false)
              }}
            />
            {nameError && (
              <span className="text-sm italic text-accent" role="alert">
                Enter a display name to continue
              </span>
            )}
          </label>

          {inviteCode ? (
            <div className="flex flex-col gap-3">
              <p className="meta text-center">Room {inviteCode}</p>
              <button type="submit" className="btn btn-primary">
                Join Lobby
              </button>
              <button
                type="button"
                onClick={onCreateLobby}
                className="btn-text min-h-11 self-center"
              >
                Or create your own lobby
              </button>
            </div>
          ) : dailyLink ? (
            <div className="flex flex-col gap-3">
              <button type="submit" className="btn btn-primary">
                Play Daily Challenge
              </button>
              <p className="text-center text-sm leading-relaxed text-muted">
                Only one attempt, make it count!
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <button
                type="button"
                onClick={onDailyChallenge}
                className="btn btn-primary"
              >
                Daily Challenge
              </button>
              <button type="button" onClick={onCreateLobby} className="btn btn-ink">
                Create Lobby
              </button>

              <div className="relative flex items-center gap-3">
                <div className="h-px flex-1 bg-rule" />
                <span className="font-headline text-sm italic text-muted">or join</span>
                <div className="h-px flex-1 bg-rule" />
              </div>

              <RoomCodeInput digits={digits} onChange={setDigits} onComplete={join} />

              {hasName && typedCode && (
                <button type="submit" className="btn btn-ink">
                  Join {typedCode}
                </button>
              )}
            </div>
          )}
        </form>

        {!inviteCode && !dailyLink && <LobbyList onJoin={join} />}

        {error && (
          <div
            className={`border-y px-4 py-3 text-center ${
              timedOut ? 'border-y-2 border-accent' : 'border-accent'
            }`}
            role="alert"
          >
            <p
              className={
                timedOut
                  ? 'font-headline text-xl font-semibold text-accent'
                  : 'text-sm font-semibold text-accent'
              }
            >
              {timedOut ? 'Lobby timed out' : error}
            </p>
            {timedOut && (
              <p className="mt-1 text-sm italic text-muted">
                No activity for 5 minutes. Create a new lobby or join with a fresh
                code.
              </p>
            )}
          </div>
        )}
      </div>

      <footer className="border-t border-rule pt-4 text-center text-sm italic text-muted">
        Find a lobby or leave feedback:{' '}
        <a
          href="https://discord.gg/bpuXcGk5n"
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs not-italic break-all text-ink underline decoration-rule underline-offset-4 hover:text-accent hover:decoration-accent"
        >
          https://discord.gg/bpuXcGk5n
        </a>
      </footer>
    </div>
  )
}
