import { useRef } from 'react'
import { extractRoomCode } from '../lib/roomUrl'
import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../shared/roomCode'
import { useGameStore } from '../store/gameStore'

/** One box per letter of the room code. Also accepts a pasted code or invite link. */
export function RoomCodeInput({
  digits,
  onChange,
  onComplete,
}: {
  digits: string[]
  onChange: (digits: string[]) => void
  /** Called with the code as soon as every box is filled */
  onComplete: (code: string) => void
}) {
  const clearError = useGameStore((s) => s.clearError)
  const inputs = useRef<(HTMLInputElement | null)[]>([])

  /** Spread a whole code (or the start of one) across the boxes. */
  const fill = (code: string) => {
    onChange(Array.from({ length: ROOM_CODE_LENGTH }, (_, i) => code[i] ?? ''))
    if (code.length === ROOM_CODE_LENGTH) onComplete(code)
  }

  const onType = (index: number, value: string) => {
    clearError()
    // More than one character landed in a single box: autofill, or a paste
    if (value.length > 1) return fill(extractRoomCode(value))

    const letter = normalizeRoomCode(value)
    const next = [...digits]
    next[index] = letter
    onChange(next)
    if (letter) inputs.current[index + 1]?.focus()
    if (next.every(Boolean)) onComplete(next.join(''))
  }

  return (
    <div
      className="flex justify-center gap-2 sm:gap-2.5"
      onPaste={(e) => {
        const code = extractRoomCode(e.clipboardData.getData('text'))
        if (!code) return
        e.preventDefault()
        fill(code)
      }}
    >
      {digits.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            inputs.current[i] = el
          }}
          className="h-14 w-12 rounded-xl border border-ink/15 bg-white/80 text-center font-code text-2xl uppercase text-ink outline-none ring-ember/40 focus:ring-2 sm:h-14 sm:w-14"
          value={digit}
          maxLength={1}
          inputMode="text"
          autoComplete="off"
          autoCapitalize="characters"
          onChange={(e) => onType(i, e.target.value)}
          onKeyDown={(e) => {
            // Backspace in an empty box steps back to the previous one
            if (e.key === 'Backspace' && !digit) inputs.current[i - 1]?.focus()
          }}
          aria-label={`Room code digit ${i + 1}`}
        />
      ))}
    </div>
  )
}
