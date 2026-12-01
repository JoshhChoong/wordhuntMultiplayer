import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useGameStore } from '../store/gameStore'

export function LobbyChat() {
  // Use store.chat — never `state?.chat ?? []` (new [] each select → React #185)
  const chat = useGameStore((s) => s.chat)
  const yourId = useGameStore((s) => s.yourId)
  const connected = useGameStore((s) => s.connected)
  const sendChat = useGameStore((s) => s.sendChat)
  const [text, setText] = useState('')
  const bottomRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [chat.length])

  const submit = () => {
    const trimmed = text.trim()
    if (!trimmed) return
    sendChat(trimmed)
    setText('')
    inputRef.current?.focus()
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    submit()
  }

  return (
    <section className="flex min-h-[12rem] flex-col rounded-xl border border-ink/10 bg-white/60">
      <div className="border-b border-ink/10 px-3 py-2">
        <h2 className="text-xs font-semibold uppercase tracking-widest text-ink/50">
          Lobby chat
        </h2>
      </div>
      <div className="flex max-h-48 min-h-[8rem] flex-1 flex-col gap-2 overflow-y-auto overscroll-contain px-3 py-2">
        {chat.length === 0 ? (
          <p className="text-xs text-ink/40">
            {connected ? 'Say hi while you wait…' : 'Connecting…'}
          </p>
        ) : (
          chat.map((m) =>
            m.playerId === 'system' ? (
              <div
                key={m.id}
                className="text-center text-xs font-semibold uppercase tracking-wide text-ink/50"
              >
                {m.text}
              </div>
            ) : (
              <div key={m.id} className="text-sm leading-snug">
                <span
                  className={`font-semibold ${
                    m.playerId === yourId ? 'text-ember' : 'text-ink'
                  }`}
                >
                  {m.name}
                  {m.playerId === yourId ? ' (you)' : ''}
                </span>
                <span className="text-ink/70">: {m.text}</span>
              </div>
            ),
          )
        )}
        <div ref={bottomRef} />
      </div>
      <form
        onSubmit={onSubmit}
        className="flex gap-2 border-t border-ink/10 p-2"
      >
        <input
          ref={inputRef}
          className="min-h-11 flex-1 rounded-lg border border-ink/15 bg-white px-3 text-base text-ink outline-none ring-ember/40 focus:ring-2"
          value={text}
          maxLength={160}
          placeholder={connected ? 'Type a message…' : 'Connecting…'}
          enterKeyHint="send"
          disabled={!connected}
          onChange={(e) => setText(e.target.value)}
        />
        <button
          type="submit"
          disabled={!connected || !text.trim()}
          onClick={(e) => {
            e.preventDefault()
            submit()
          }}
          className="min-h-11 shrink-0 rounded-lg bg-ink px-3 text-sm font-semibold text-cream disabled:opacity-40"
        >
          Send
        </button>
      </form>
    </section>
  )
}
