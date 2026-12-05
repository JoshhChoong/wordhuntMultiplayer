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
    <div className="mx-auto flex min-h-(--app-height) max-w-md flex-col justify-center gap-8 px-5 py-10 sm:gap-10 sm:px-6 sm:py-12">
      <div className="flex flex-1 flex-col justify-center gap-8 sm:gap-10">
        <header className="text-center">
          <p className="font-display text-[clamp(2.5rem,10vw,3.75rem)] leading-none tracking-tight text-ink">
            Word Hunt
          </p>
          <p className="mt-2 font-display text-lg text-ember sm:text-xl">
            Battle Royale
          </p>
          {inviteCode && (
            <p className="mx-auto mt-3 max-w-xs text-sm text-ink/60 sm:mt-4">
              You&apos;ve been invited to room {inviteCode}. Enter a name to join.
            </p>
          )}
          {isLocalDev && (
            <p className="mx-auto mt-2 max-w-sm text-xs text-ink/45">
              Phones: open this app via your computer&apos;s Wi‑Fi address (not
              localhost), then share that invite link.
            </p>
          )}
        </header>

        <form className="flex flex-col gap-8" onSubmit={onSubmit}>
          <label className="flex flex-col gap-2">
            <span className="text-xs font-semibold uppercase tracking-widest text-ink/50">
              Display name
            </span>
            <input
              ref={nameRef}
              className={`min-h-12 rounded-xl border bg-white/80 px-4 py-3 text-base text-ink outline-none ring-ember/40 focus:ring-2 ${
                nameError ? 'border-danger ring-2 ring-danger/30' : 'border-ink/15'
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
              <span className="text-sm text-danger" role="alert">
                Enter a display name to continue
              </span>
            )}
          </label>

          {inviteCode ? (
            <div className="flex flex-col gap-3">
              <p className="text-center text-xs font-semibold uppercase tracking-widest text-ink/45">
                Room {inviteCode}
              </p>
              <button
                type="submit"
                className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white shadow-lg shadow-ember/25 transition hover:brightness-110"
              >
                Join Lobby
              </button>
              <button
                type="button"
                onClick={onCreateLobby}
                className="min-h-11 text-sm font-semibold text-ink/50 hover:text-ink"
              >
                Or create your own lobby
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <button
                type="button"
                onClick={onCreateLobby}
                className="min-h-12 rounded-xl bg-ink px-4 py-3.5 text-base font-semibold text-cream transition hover:bg-ink/90"
              >
                Create Lobby
              </button>

              <div className="relative flex items-center gap-3">
                <div className="h-px flex-1 bg-ink/10" />
                <span className="text-xs uppercase tracking-widest text-ink/40">
                  or join
                </span>
                <div className="h-px flex-1 bg-ink/10" />
              </div>

              <RoomCodeInput digits={digits} onChange={setDigits} onComplete={join} />

              {hasName && typedCode && (
                <button
                  type="submit"
                  className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white"
                >
                  Join {typedCode}
                </button>
              )}
            </div>
          )}
        </form>

        {!inviteCode && <LobbyList onJoin={join} />}

        {error && (
          <div
            className={`rounded-xl px-4 py-3 text-center ${
              timedOut ? 'bg-danger/15 ring-2 ring-danger/40' : 'bg-danger/10'
            }`}
            role="alert"
          >
            <p
              className={`font-semibold text-danger ${
                timedOut ? 'text-base sm:text-lg' : 'text-sm'
              }`}
            >
              {timedOut ? 'Lobby timed out' : error}
            </p>
            {timedOut && (
              <p className="mt-1 text-sm text-danger/80">
                No activity for 5 minutes. Create a new lobby or join with a fresh
                code.
              </p>
            )}
          </div>
        )}
      </div>

      <footer className="pt-6 text-center text-sm text-ink/50">
        Find a lobby or leave feedback:{' '}
        <a
          href="https://discord.gg/bpuXcGk5n"
          target="_blank"
          rel="noopener noreferrer"
          className="font-semibold break-all underline-offset-2 hover:text-ink hover:underline"
        >
          https://discord.gg/bpuXcGk5n
        </a>
      </footer>
    </div>
  )
}
