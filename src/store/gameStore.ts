import { create } from 'zustand'
import PartySocket from 'partysocket'
import type {
  ClientMessage,
  RoomState,
  ScorePop,
  ServerMessage,
  TileCoord,
} from '../shared/types'
import {
  playElimination,
  playVictory,
  playWordFail,
  playWordSuccess,
  setMuted,
} from '../lib/audio'

const PARTY_HOST =
  import.meta.env.VITE_PARTYKIT_HOST ?? '127.0.0.1:1999'

const NAME_KEY = 'wordhunt_display_name'
const MUTE_KEY = 'wordhunt_muted'
const POP_TTL_MS = 1600

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveName(name: string) {
  try {
    localStorage.setItem(NAME_KEY, name)
  } catch {
    /* ignore */
  }
}

function loadMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

function clearRoomFromUrl() {
  const url = new URL(window.location.href)
  if (!url.searchParams.has('room')) return
  url.searchParams.delete('room')
  window.history.replaceState({}, '', url.pathname + url.search)
}

function setRoomInUrl(code: string) {
  const url = new URL(window.location.href)
  url.searchParams.set('room', code)
  window.history.replaceState({}, '', url.toString())
}

interface GameStore {
  displayName: string
  setDisplayName: (name: string) => void

  screen: 'home' | 'lobby' | 'match'
  roomCode: string | null
  yourId: string | null
  state: RoomState | null
  connected: boolean
  lastWordResult: {
    ok: boolean
    word: string
    points?: number
    reason?: string
  } | null
  scorePops: ScorePop[]
  muted: boolean
  error: string | null

  socket: PartySocket | null

  createLobby: () => void
  joinLobby: (code: string) => void
  connectToRoom: (code: string) => void
  disconnect: () => void
  send: (msg: ClientMessage) => void
  startMatch: () => void
  submitWord: (word: string, path: TileCoord[]) => void
  playAgain: () => void
  setBoardRefresh: (every: number) => void
  copyInviteLink: () => Promise<void>
  toggleMute: () => void
  clearError: () => void
  pruneScorePops: () => void
  goHome: () => void
}

function randomRoomCode(avoid?: string | null): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ'
  let code = ''
  do {
    code = ''
    for (let i = 0; i < 4; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)]
    }
  } while (avoid && code === avoid)
  return code
}

export const useGameStore = create<GameStore>((set, get) => ({
  displayName: loadName(),
  setDisplayName: (name) => {
    saveName(name)
    set({ displayName: name })
  },

  screen: 'home',
  roomCode: null,
  yourId: null,
  state: null,
  connected: false,
  lastWordResult: null,
  scorePops: [],
  muted: loadMuted(),
  error: null,
  socket: null,

  createLobby: () => {
    if (!get().displayName.trim()) {
      set({ error: 'Enter a display name first' })
      return
    }
    // Always start a brand-new room — never reuse a stale in-progress match
    get().socket?.close()
    set({
      socket: null,
      connected: false,
      state: null,
      yourId: null,
      error: null,
      scorePops: [],
      lastWordResult: null,
    })
    clearRoomFromUrl()
    const code = randomRoomCode(get().roomCode)
    get().connectToRoom(code)
  },

  joinLobby: (code: string) => {
    if (!get().displayName.trim()) {
      set({ error: 'Enter a display name first' })
      return
    }
    const clean = code
      .toUpperCase()
      .replace(/[^A-Z]/g, '')
      .slice(0, 4)
    if (clean.length !== 4) {
      set({ error: 'Enter a 4-letter room code' })
      return
    }
    get().connectToRoom(clean)
  },

  connectToRoom: (code: string) => {
    const prev = get().socket
    if (prev) prev.close()

    const roomCode = code.toUpperCase()
    const socket = new PartySocket({
      host: PARTY_HOST,
      room: roomCode,
    })

    socket.addEventListener('open', () => {
      const name = get().displayName.trim()
      if (!name) {
        socket.close()
        clearRoomFromUrl()
        set({
          screen: 'home',
          socket: null,
          connected: false,
          roomCode: null,
          error: 'Enter a display name first',
        })
        return
      }
      set({ connected: true, error: null })
      socket.send(
        JSON.stringify({ type: 'JOIN', name } satisfies ClientMessage),
      )
    })

    socket.addEventListener('message', (event) => {
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage
      } catch {
        return
      }

      if (msg.type === 'STATE_UPDATE') {
        const prevState = get().state
        const next = msg.state

        if (
          prevState &&
          next.phase === 'playing' &&
          prevState.phase === 'playing' &&
          next.wave > prevState.wave
        ) {
          const wasActive =
            prevState.players.find((p) => p.id === msg.yourId)?.status ===
            'active'
          const nowElim =
            next.players.find((p) => p.id === msg.yourId)?.status ===
            'eliminated'
          if (wasActive && nowElim) playElimination()
        }
        if (next.phase === 'finished' && prevState?.phase !== 'finished') {
          playVictory()
        }

        set({
          state: next,
          yourId: msg.yourId,
          roomCode: next.code,
          screen: next.phase === 'lobby' ? 'lobby' : 'match',
          error: null,
        })
      } else if (msg.type === 'WORD_RESULT') {
        set({ lastWordResult: msg })
        if (msg.ok && msg.points != null) playWordSuccess(msg.points)
        else playWordFail()
      } else if (msg.type === 'SCORE_POP') {
        const pop: ScorePop = {
          id: `${msg.playerId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          playerId: msg.playerId,
          word: msg.word,
          points: msg.points,
          wordLen: msg.wordLen,
          at: Date.now(),
        }
        set({ scorePops: [...get().scorePops, pop] })
        window.setTimeout(() => get().pruneScorePops(), POP_TTL_MS + 50)
      } else if (msg.type === 'ERROR') {
        // Failed join before we ever got into a room — bounce home so Create Lobby stays usable
        const neverJoined = get().state === null
        set({ error: msg.message })
        if (neverJoined) {
          socket.close()
          clearRoomFromUrl()
          set({
            screen: 'home',
            socket: null,
            connected: false,
            roomCode: null,
            yourId: null,
          })
        }
      }
    })

    socket.addEventListener('close', () => {
      if (get().socket === socket) {
        set({ connected: false })
      }
    })

    socket.addEventListener('error', () => {
      set({ error: 'Connection failed — is PartyKit running on :1999?' })
    })

    setRoomInUrl(roomCode)

    set({
      socket,
      roomCode,
      screen: 'lobby',
      state: null,
      lastWordResult: null,
      scorePops: [],
      error: null,
    })
  },

  disconnect: () => {
    get().socket?.close()
    set({
      socket: null,
      connected: false,
      state: null,
      roomCode: null,
      yourId: null,
      screen: 'home',
      scorePops: [],
    })
  },

  send: (msg) => {
    get().socket?.send(JSON.stringify(msg))
  },

  startMatch: () => get().send({ type: 'START_MATCH' }),
  submitWord: (word, path) => get().send({ type: 'SUBMIT_WORD', word, path }),
  playAgain: () => get().send({ type: 'PLAY_AGAIN' }),
  setBoardRefresh: (every) =>
    get().send({ type: 'SET_BOARD_REFRESH', every }),

  copyInviteLink: async () => {
    const code = get().roomCode
    if (!code) return
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy invite link:', url)
    }
  },

  toggleMute: () => {
    const next = !get().muted
    try {
      localStorage.setItem(MUTE_KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
    setMuted(next)
    set({ muted: next })
  },

  clearError: () => set({ error: null }),

  pruneScorePops: () => {
    const cutoff = Date.now() - POP_TTL_MS
    set({ scorePops: get().scorePops.filter((p) => p.at >= cutoff) })
  },

  goHome: () => {
    get().disconnect()
    clearRoomFromUrl()
    set({ error: null })
  },
}))

setMuted(useGameStore.getState().muted)
