import { useEffect, useRef, useState, type FormEvent } from 'react'
import { roomFromUrl } from '../lib/roomUrl'
import { ROOM_CODE_LENGTH } from '../shared/roomCode'
import { useGameStore } from '../store/gameStore'
import { LobbyList } from './LobbyList'
import { RoomCodeInput } from './RoomCodeInput'

export function Home() {
  const displayName = useGameStore((s) => s.displayName)
  const setDisplayName = useGameStore((s) => s.setDisplayName)
  const createLobby = useGameStore((s) => s.createLobby)
  const joinLobby = useGameStore((s) => s.joinLobby)
  const error = useGameStore((s) => s.error)
  const clearError = useGameStore((s) => s.clearError)

  const inviteCode = roomFromUrl()
  const [digits, setDigits] = useState(() =>
    inviteCode ? inviteCode.split('') : Array<string>(ROOM_CODE_LENGTH).fill(''),
  )
  const [nameError, setNameError] = useState(false)
  const nameRef = useRef<HTMLInputElement | null>(null)

  // Invite links: prefill the code and focus the name field — never auto-join as "Player"
  useEffect(() => {
    if (!inviteCode) return
    setDigits(inviteCode.split(''))
    const id = window.setTimeout(() => nameRef.current?.focus(), 50)
    return () => clearTimeout(id)
  }, [inviteCode])

  const hasName = displayName.trim().length > 0
  const typedCode = digits.every(Boolean) ? digits.join('') : null
  const isLocalDev = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  const timedOut = error !== null && /timed out/i.test(error)
  const today = new Date()
  const dateline = today.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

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

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    join(typedCode ?? inviteCode)
  }

  return (
    <div className="mx-auto flex min-h-(--app-height) max-w-md flex-col justify-center gap-8 px-5 py-8 sm:gap-10 sm:px-6 sm:py-12">
      <div className="flex flex-1 flex-col justify-center gap-8 sm:gap-10">
        <header className="border-b-4 border-double border-ink pb-3 text-center">
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-3 border-b border-rule pb-3">
            <p className="meta justify-self-start text-left text-[10px] leading-snug whitespace-nowrap">
              Vol. I
              <br />
              {dateline}
              <br />
              {today.getFullYear()}
            </p>
            <h1 className="font-masthead text-[clamp(2rem,9.5vw,2.9rem)] leading-none font-black tracking-tight whitespace-nowrap text-ink">
              Word Hunt
            </h1>
            <p className="meta justify-self-end text-right text-[10px] leading-snug whitespace-nowrap">
              Free
              <br />
              Edition
            </p>
          </div>
          <p className="mt-2 font-headline text-lg italic text-accent sm:text-xl">
            Battle Royale
          </p>
        </header>

        {(inviteCode || isLocalDev) && (
          <div className="-mt-2 flex flex-col gap-3 sm:-mt-4">
            {inviteCode && (
              <p className="drop-cap text-base leading-relaxed text-ink">
                You&apos;ve been invited to room {inviteCode}. Enter a name to join.
              </p>
            )}
            {isLocalDev && (
              <p className="border-l-2 border-rule pl-3 text-xs italic text-muted">
                Phones: open this app via your computer&apos;s Wi‑Fi address (not
                localhost), then share that invite link.
              </p>
            )}
          </div>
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
              enterKeyHint={inviteCode ? 'go' : 'done'}
              autoFocus={!!inviteCode && !hasName}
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
          ) : (
            <div className="flex flex-col gap-4">
              <button type="button" onClick={onCreateLobby} className="btn btn-primary">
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

        {!inviteCode && <LobbyList onJoin={join} />}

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
