import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useGameStore } from '../store/gameStore'

export function LobbyChat() {
  // Use store.chat — never `state?.chat ?? []` (new [] each select → React #185)
  const chat = useGameStore((s) => s.chat)
  const yourId = useGameStore((s) => s.yourId)
  const connected = useGameStore((s) => s.connected)
  const sendChat = useGameStore((s) => s.sendChat)
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Scroll only the message list — scrollIntoView walks ancestors and pulls the
  // whole mobile page down when a message arrives.
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    list.scrollTop = list.scrollHeight
  }, [chat.length])

  const submit = () => {
    const trimmed = text.trim()
    if (!trimmed) return
    sendChat(trimmed)
    setText('')
    // preventScroll: keep the keyboard up without jumping the lobby layout
    inputRef.current?.focus({ preventScroll: true })
  }

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    e.stopPropagation()
    submit()
  }

  return (
    <section className="flex min-h-[12rem] flex-col">
      <h2 className="section-head border-b border-b-rule pb-2">Lobby chat</h2>
      <div
        ref={listRef}
        className="flex max-h-48 min-h-[8rem] flex-1 flex-col gap-2 overflow-y-auto overscroll-y-contain py-3 [overflow-anchor:none]"
      >
        {chat.length === 0 ? (
          <p className="text-sm italic text-muted">
            {connected ? 'Say hi while you wait…' : 'Connecting…'}
          </p>
        ) : (
          chat.map((m) =>
            m.playerId === 'system' ? (
              <div key={m.id} className="meta text-center">
                — {m.text} —
              </div>
            ) : (
              <div key={m.id} className="text-sm leading-snug">
                <span
                  className={`font-semibold ${
                    m.playerId === yourId ? 'text-accent' : 'text-ink'
                  }`}
                >
                  {m.name}
                  {m.playerId === yourId ? ' (you)' : ''}
                </span>
                <span className="text-ink">: {m.text}</span>
              </div>
            ),
          )
        )}
      </div>
      <form onSubmit={onSubmit} className="flex gap-2 border-t border-rule pt-3">
        <input
          ref={inputRef}
          className="field min-h-11 min-w-0 flex-1"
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
          className="btn btn-ink min-h-11 shrink-0 px-3"
        >
          Send
        </button>
      </form>
    </section>
  )
}
