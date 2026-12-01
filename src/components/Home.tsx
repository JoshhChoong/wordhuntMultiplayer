import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react'
import { fetchOpenLobbies } from '../lib/lobbiesApi'
import type { OpenLobbyInfo } from '../shared/lobbyDirectory'
import { useGameStore } from '../store/gameStore'

const CODE_LEN = 4

function extractRoomCode(raw: string): string {
  const trimmed = raw.trim()
  try {
    const url = new URL(trimmed)
    const room = url.searchParams.get('room')
    if (room) return room.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LEN)
  } catch {
    // not a URL
  }
  const match = trimmed.match(/[?&]room=([A-Za-z]{4})/i)
  if (match) return match[1].toUpperCase()
  return trimmed.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LEN)
}

function roomFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search)
  const room = params.get('room')
  if (!room) return null
  const code = room.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LEN)
  return code.length === CODE_LEN ? code : null
}

export function Home() {
  const displayName = useGameStore((s) => s.displayName)
  const setDisplayName = useGameStore((s) => s.setDisplayName)
  const createLobby = useGameStore((s) => s.createLobby)
  const joinLobby = useGameStore((s) => s.joinLobby)
  const error = useGameStore((s) => s.error)
  const clearError = useGameStore((s) => s.clearError)

  const inviteCode = roomFromUrl()
  const [digits, setDigits] = useState(() =>
    inviteCode ? inviteCode.split('') : ['', '', '', ''],
  )
  const [nameError, setNameError] = useState(false)
  const [showLobbies, setShowLobbies] = useState(false)
  const [lobbies, setLobbies] = useState<OpenLobbyInfo[]>([])
  const [lobbiesLoading, setLobbiesLoading] = useState(false)
  const [lobbiesError, setLobbiesError] = useState<string | null>(null)
  const nameRef = useRef<HTMLInputElement | null>(null)
  const inputsRef = useRef<(HTMLInputElement | null)[]>([])

  // Invite links: prefill the code and focus the name field — never auto-join as "Player"
  useEffect(() => {
    if (!inviteCode) return
    setDigits(inviteCode.split(''))
    const id = window.setTimeout(() => nameRef.current?.focus(), 50)
    return () => clearTimeout(id)
  }, [inviteCode])

  const loadLobbies = useCallback(async () => {
    setLobbiesLoading(true)
    setLobbiesError(null)
    try {
      const list = await fetchOpenLobbies()
      setLobbies(list)
    } catch {
      setLobbiesError('Could not load open lobbies')
      setLobbies([])
    } finally {
      setLobbiesLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!showLobbies) return
    void loadLobbies()
    const id = window.setInterval(() => void loadLobbies(), 8000)
    return () => clearInterval(id)
  }, [showLobbies, loadLobbies])

  const requireName = useCallback(() => {
    if (displayName.trim().length > 0) {
      setNameError(false)
      return true
    }
    setNameError(true)
    nameRef.current?.focus()
    return false
  }, [displayName])

  const tryJoin = useCallback(
    (code: string) => {
      if (code.length !== CODE_LEN) return
      if (!requireName()) return
      clearError()
      joinLobby(code)
    },
    [requireName, clearError, joinLobby],
  )

  const onDigitChange = (index: number, value: string) => {
    clearError()
    if (value.length > 1) {
      const code = extractRoomCode(value)
      const next = code
        .padEnd(CODE_LEN, ' ')
        .slice(0, CODE_LEN)
        .split('')
        .map((c) => (c === ' ' ? '' : c))
      setDigits(next)
      if (code.length === CODE_LEN) tryJoin(code)
      return
    }

    const ch = value.toUpperCase().replace(/[^A-Z]/g, '')
    const next = [...digits]
    next[index] = ch
    setDigits(next)
    if (ch && index < CODE_LEN - 1) {
      inputsRef.current[index + 1]?.focus()
    }
    const code = next.join('')
    if (code.length === CODE_LEN && next.every(Boolean)) tryJoin(code)
  }

  const onKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus()
    }
  }

  const onPaste = (e: ClipboardEvent) => {
    const text = e.clipboardData.getData('text')
    const code = extractRoomCode(text)
    if (code.length > 0) {
      e.preventDefault()
      const next = code
        .padEnd(CODE_LEN, ' ')
        .slice(0, CODE_LEN)
        .split('')
        .map((c) => (c === ' ' ? '' : c))
      setDigits(next)
      if (code.length === CODE_LEN) tryJoin(code)
    }
  }

  const canAct = displayName.trim().length > 0
  const pendingCode = digits.every(Boolean) ? digits.join('') : inviteCode

  const onCreateLobby = () => {
    if (!requireName()) return
    clearError()
    createLobby()
  }

  const onJoinInvite = (e?: FormEvent) => {
    e?.preventDefault()
    if (!pendingCode || pendingCode.length !== CODE_LEN) return
    tryJoin(pendingCode)
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-8 px-5 py-10 sm:gap-10 sm:px-6 sm:py-12">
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
        {(typeof window !== 'undefined' &&
          (window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1')) && (
          <p className="mx-auto mt-2 max-w-sm text-xs text-ink/45">
            Phones: open this app via your computer&apos;s Wi‑Fi address (not
            localhost), then share that invite link.
          </p>
        )}
      </header>

      <form className="flex flex-col gap-8" onSubmit={onJoinInvite}>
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
            autoFocus={!!inviteCode && !displayName.trim()}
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

            <div
              className="flex justify-center gap-2 sm:gap-2.5"
              onPaste={onPaste}
            >
              {digits.map((d, i) => (
                <input
                  key={i}
                  ref={(el) => {
                    inputsRef.current[i] = el
                  }}
                  className="h-14 w-12 rounded-xl border border-ink/15 bg-white/80 text-center font-code text-2xl uppercase text-ink outline-none ring-ember/40 focus:ring-2 sm:h-14 sm:w-14"
                  value={d}
                  maxLength={1}
                  inputMode="text"
                  autoComplete="off"
                  autoCapitalize="characters"
                  onChange={(e) => onDigitChange(i, e.target.value)}
                  onKeyDown={(e) => onKeyDown(i, e)}
                  aria-label={`Room code digit ${i + 1}`}
                />
              ))}
            </div>

            {canAct && digits.every(Boolean) && (
              <button
                type="submit"
                className="min-h-12 rounded-xl bg-ember px-4 py-3.5 text-base font-semibold text-white"
              >
                Join {digits.join('')}
              </button>
            )}
          </div>
        )}
      </form>

      {!inviteCode && (
        <section className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => setShowLobbies((o) => !o)}
            className="min-h-11 rounded-xl border border-ink/15 bg-white/60 px-4 text-sm font-semibold text-ink hover:bg-white"
            aria-expanded={showLobbies}
          >
            {showLobbies ? 'Hide open lobbies' : 'View open lobbies'}
          </button>

          {showLobbies && (
            <div className="rounded-xl border border-ink/10 bg-white/50 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-widest text-ink/45">
                  Open lobbies
                </p>
                <button
                  type="button"
                  onClick={() => void loadLobbies()}
                  disabled={lobbiesLoading}
                  className="text-xs font-semibold text-ink/50 hover:text-ink disabled:opacity-40"
                >
                  {lobbiesLoading ? 'Refreshing…' : 'Refresh'}
                </button>
              </div>
              {lobbiesError && (
                <p className="text-sm text-danger" role="alert">
                  {lobbiesError}
                </p>
              )}
              {!lobbiesError && !lobbiesLoading && lobbies.length === 0 && (
                <p className="text-sm text-ink/50">No open lobbies right now.</p>
              )}
              {lobbies.length > 0 && (
                <ul className="flex flex-col gap-2">
                  {lobbies.map((lobby) => (
                    <li key={lobby.code}>
                      <button
                        type="button"
                        onClick={() => {
                          if (!requireName()) return
                          clearError()
                          setDigits(lobby.code.split(''))
                          joinLobby(lobby.code)
                        }}
                        className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-white/80 px-3 py-2 text-left ring-1 ring-ink/10 hover:ring-ember/40"
                      >
                        <span className="min-w-0">
                          <span className="block font-code text-lg uppercase text-ink">
                            {lobby.code}
                          </span>
                          <span className="block truncate text-xs text-ink/50">
                            Host {lobby.hostName}
                            {lobby.phase && lobby.phase !== 'lobby'
                              ? ` · ${
                                  lobby.phase === 'finished'
                                    ? 'results'
                                    : 'in match'
                                }`
                              : ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-ink/60">
                          {lobby.playerCount}{' '}
                          {lobby.playerCount === 1 ? 'player' : 'players'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      )}

      {error && (
        <div
          className={`rounded-xl px-4 py-3 text-center ${
            /timed out/i.test(error)
              ? 'bg-danger/15 ring-2 ring-danger/40'
              : 'bg-danger/10'
          }`}
          role="alert"
        >
          <p
            className={`font-semibold text-danger ${
              /timed out/i.test(error) ? 'text-base sm:text-lg' : 'text-sm'
            }`}
          >
            {/timed out/i.test(error) ? 'Lobby timed out' : error}
          </p>
          {/timed out/i.test(error) && (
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
