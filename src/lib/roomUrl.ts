import { ROOM_CODE_LENGTH, normalizeRoomCode } from '../shared/roomCode'

/** The room code in pasted text, which may be an invite link. May come back shorter than a full code. */
export function extractRoomCode(raw: string): string {
  const trimmed = raw.trim()
  try {
    const room = new URL(trimmed).searchParams.get('room')
    if (room) return normalizeRoomCode(room)
  } catch {
    // not a URL
  }
  const match = trimmed.match(/[?&]room=([A-Za-z]{4})/i)
  return match ? match[1].toUpperCase() : normalizeRoomCode(trimmed)
}

/** The room this page was opened to join (its ?room= parameter), if it holds a full code. */
export function roomFromUrl(): string | null {
  const code = normalizeRoomCode(
    new URLSearchParams(window.location.search).get('room') ?? '',
  )
  return code.length === ROOM_CODE_LENGTH ? code : null
}

export function setRoomInUrl(code: string) {
  const url = new URL(window.location.href)
  url.searchParams.set('room', code)
  window.history.replaceState({}, '', url.toString())
}

export function clearRoomFromUrl() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('room')) return
  url.searchParams.delete('room')
  window.history.replaceState({}, '', url.pathname + url.search)
}

/** Built on this page's own origin, so a phone invited over the LAN gets a link it can reach. */
export function inviteLink(code: string): string {
  return `${window.location.origin}${window.location.pathname}?room=${code}`
}
