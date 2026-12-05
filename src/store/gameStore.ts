import { create } from 'zustand'
import PartySocket from 'partysocket'
import type {
  ChatMessage,
  ClientMessage,
  RoomState,
  ScorePop,
  ServerMessage,
  TileCoord,
} from '../shared/types'
import { partyHostMissingMessage, resolvePartyHost } from '../lib/partyHost'
import { isPlayableWord, preloadWordBank } from '../lib/wordBank'
import { scoreWord } from '../shared/scoring'
import {
  playElimination,
  playVictory,
  playWordFail,
  playWordSuccess,
  setMuted,
} from '../lib/audio'

const NAME_KEY = 'wordhunt_display_name'
const POP_TTL_MS = 2200
const CONNECT_TIMEOUT_MS = 10_000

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

/** Client-side board snapshots collected during a match for the end-screen recap. */
export interface BoardSnapshot {
  wave: number
  board: string[][]
}

interface GameStore {
  displayName: string
  setDisplayName: (name: string) => void

  screen: 'home' | 'lobby' | 'match'
  roomCode: string | null
  yourId: string | null
  state: RoomState | null
  /** Boards seen this match (wave → grid), used when server roundHistory is thin */
  boardSnapshots: BoardSnapshot[]
  connected: boolean
  connecting: boolean
  lastWordResult: {
    ok: boolean
    word: string
    points?: number
    reason?: string
    /** Unique per result so rapid submits always retrigger feedback */
    nonce: number
  } | null
  scorePops: ScorePop[]
  chat: ChatMessage[]
  error: string | null
  partyHost: string | null
  /** serverNow - Date.now() at last STATE_UPDATE — aligns wave timer on mobile clocks */
  clockOffsetMs: number

  socket: PartySocket | null

  /** Whether the current connection is creating a room or joining an existing one */
  joinIntent: 'create' | 'join'

  createLobby: () => void
  joinLobby: (code: string) => void
  connectToRoom: (code: string, intent?: 'create' | 'join') => void
  disconnect: () => void
  send: (msg: ClientMessage) => boolean
  startMatch: () => void
  submitWord: (word: string, path: TileCoord[]) => void
  playAgain: () => void
  kickPlayer: (playerId: string) => void
  sendChat: (text: string) => void
  copyInviteLink: () => Promise<void>
  clearError: () => void
  pruneScorePops: () => void
  goHome: () => void
  retryConnect: () => void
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

let connectGeneration = 0
let connectTimer: ReturnType<typeof setTimeout> | null = null

/** Words scored locally this match, so a repeat is caught before the server's state arrives */
const acceptedWords = new Set<string>()
/** Accepted words still waiting for the server's WORD_RESULT */
const unconfirmedWords = new Set<string>()

function forgetLocalWords() {
  acceptedWords.clear()
  unconfirmedWords.clear()
}

/** Show the result toast and play its sound. */
function showWordResult(result: {
  ok: boolean
  word: string
  points?: number
  reason?: string
}) {
  useGameStore.setState({
    lastWordResult: {
      ok: result.ok,
      word: result.word,
      points: result.points,
      reason: result.reason,
      nonce: Date.now() + Math.random(),
    },
  })
  if (result.ok && result.points != null) playWordSuccess(result.points)
  else playWordFail()
}

function clearConnectTimer() {
  if (connectTimer) {
    clearTimeout(connectTimer)
    connectTimer = null
  }
}

/** Best-effort leave on tab close so the server can drop us + promote host. */
function sendLeaveAndCloseSocket(socket: PartySocket | null | undefined) {
  if (!socket) return
  try {
    if (socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'LEAVE' } satisfies ClientMessage))
    }
  } catch {
    /* ignore */
  }
  try {
    socket.close()
  } catch {
    /* ignore */
  }
}

if (typeof window !== 'undefined') {
  const onPageExit = () => {
    const { socket, screen } = useGameStore.getState()
    if (screen === 'home' || !socket) return
    sendLeaveAndCloseSocket(socket)
  }
  window.addEventListener('pagehide', onPageExit)
  window.addEventListener('beforeunload', onPageExit)
}

/** Permanently leave a room (kick / idle / forced). Stops PartySocket reconnect+rejoin. */
function forceLeaveRoom(
  error: string,
  socket?: PartySocket | null,
) {
  connectGeneration++
  clearConnectTimer()
  clearRoomFromUrl()
  const active = socket ?? useGameStore.getState().socket
  if (active) {
    try {
      // Client-initiated close stops ReconnectingWebSocket retries
      active.close()
    } catch {
      /* ignore */
    }
  }
  useGameStore.setState({
    error,
    connecting: false,
    connected: false,
    screen: 'home',
    socket: null,
    state: null,
    boardSnapshots: [],
    yourId: null,
    roomCode: null,
    scorePops: [],
    chat: [],
    lastWordResult: null,
  })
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
  boardSnapshots: [],
  connected: false,
  connecting: false,
  lastWordResult: null,
  scorePops: [],
  chat: [],
  error: null,
  partyHost: null,
  clockOffsetMs: 0,
  socket: null,
  joinIntent: 'create',

  createLobby: () => {
    if (!get().displayName.trim()) {
      set({ error: 'Enter a display name first' })
      return
    }
    get().socket?.close()
    set({
      socket: null,
      connected: false,
      connecting: false,
      state: null,
      boardSnapshots: [],
      yourId: null,
      error: null,
      scorePops: [],
      lastWordResult: null,
    })
    clearRoomFromUrl()
    const code = randomRoomCode(get().roomCode)
    get().connectToRoom(code, 'create')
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
    get().connectToRoom(clean, 'join')
  },

  connectToRoom: (code: string, intent = 'join') => {
    const prev = get().socket
    if (prev) {
      try {
        prev.close()
      } catch {
        /* ignore */
      }
    }
    clearConnectTimer()

    const roomCode = code.toUpperCase()
    const host = resolvePartyHost()
    const gen = ++connectGeneration

    if (!host) {
      set({
        screen: 'home',
        connecting: false,
        connected: false,
        socket: null,
        error: partyHostMissingMessage(),
      })
      return
    }

    const socket = new PartySocket({
      host,
      room: roomCode,
      // Server closes (kick / idle) must not auto-reJOIN the lobby
      shouldReconnectOnClose: (event) => {
        const reason = event.reason ?? ''
        if (reason === 'kicked' || /kicked/i.test(reason)) return false
        if (reason === 'idle' || /timed out|idle/i.test(reason)) return false
        if (reason === 'no-room' || reason === 'full') return false
        return true
      },
    })

    connectTimer = setTimeout(() => {
      if (gen !== connectGeneration) return
      if (get().state) return
      try {
        socket.close()
      } catch {
        /* ignore */
      }
      set({
        connecting: false,
        connected: false,
        error: `Can't reach game server at ${host}. Check Wi‑Fi / try again.`,
        screen: 'home',
        socket: null,
      })
    }, CONNECT_TIMEOUT_MS)

    socket.addEventListener('open', () => {
      if (gen !== connectGeneration) return
      const name = get().displayName.trim()
      if (!name) {
        clearConnectTimer()
        socket.close()
        clearRoomFromUrl()
        set({
          screen: 'home',
          socket: null,
          connected: false,
          connecting: false,
          roomCode: null,
          error: 'Enter a display name first',
        })
        return
      }
      set({ connected: true, connecting: true, error: null, partyHost: host })
      const joinIntent = get().joinIntent
      socket.send(
        JSON.stringify({
          type: 'JOIN',
          name,
          intent: joinIntent,
        } satisfies ClientMessage),
      )
    })

    socket.addEventListener('message', (event) => {
      if (gen !== connectGeneration) return
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(event.data)) as ServerMessage
      } catch {
        return
      }

      if (msg.type === 'STATE_UPDATE') {
        clearConnectTimer()
        const next = msg.state
        const youInRoom = next.players.some((p) => p.id === msg.yourId)
        // onConnect sends a snapshot before JOIN — ignore until we're in the roster
        if (!youInRoom) {
          const prevState = get().state
          const wasInRoom = Boolean(
            prevState?.players.some((p) => p.id === msg.yourId),
          )
          // Host kicked us: roster dropped us while we still thought we were in
          if (wasInRoom) {
            forceLeaveRoom(
              'You were removed from the lobby by the host',
              socket,
            )
            return
          }
          set({
            yourId: msg.yourId,
            connected: true,
            connecting: true,
            partyHost: host,
          })
          return
        }

        const prevState = get().state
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

        let boardSnapshots = get().boardSnapshots
        if (next.phase === 'lobby' || next.phase === 'countdown') {
          boardSnapshots = []
        } else if (next.board && (next.phase === 'playing' || next.phase === 'finished')) {
          const wave = Math.max(1, next.wave)
          const already = boardSnapshots.some((s) => s.wave === wave)
          if (!already) {
            boardSnapshots = [
              ...boardSnapshots,
              {
                wave,
                board: next.board.map((row) => [...row]),
              },
            ]
          }
        }

        // Drop prior-match toasts/pops so a new game never flashes old results
        const resetMatchFx =
          next.phase === 'lobby' ||
          next.phase === 'countdown' ||
          (next.phase === 'playing' &&
            prevState != null &&
            prevState.phase !== 'playing')
        if (resetMatchFx) forgetLocalWords()
        // Clear word toast on wave change so it doesn't overlap the new-board banner
        const waveAdvanced =
          prevState != null &&
          next.phase === 'playing' &&
          prevState.phase === 'playing' &&
          next.wave > prevState.wave

        set({
          state: next,
          boardSnapshots,
          yourId: msg.yourId,
          roomCode: next.code,
          chat: next.chat ?? [],
          screen: next.phase === 'lobby' ? 'lobby' : 'match',
          error: null,
          connecting: false,
          connected: true,
          clockOffsetMs:
            typeof msg.serverNow === 'number'
              ? msg.serverNow - Date.now()
              : get().clockOffsetMs,
          ...(resetMatchFx
            ? { lastWordResult: null, scorePops: [] }
            : waveAdvanced
              ? { lastWordResult: null }
              : {}),
        })
      } else if (msg.type === 'WORD_RESULT') {
        // A word judged locally already showed its result; only a server rejection is news
        if (unconfirmedWords.delete(msg.word)) {
          if (msg.ok) return
          acceptedWords.delete(msg.word)
        }
        showWordResult(msg)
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
        // Prune by each pop's own timestamp — do not clear newer pops early
        window.setTimeout(() => get().pruneScorePops(), POP_TTL_MS + 50)
      } else if (msg.type === 'CHAT') {
        const existing = get().chat
        if (existing.some((m) => m.id === msg.message.id)) return
        // Replace optimistic local echo with the server message
        const withoutOptimistic = existing.filter(
          (m) =>
            !(
              m.id.startsWith('local-') &&
              m.text === msg.message.text &&
              (m.playerId === msg.message.playerId ||
                m.playerId === get().yourId)
            ),
        )
        const nextChat = [...withoutOptimistic, msg.message].slice(-80)
        const room = get().state
        set({
          chat: nextChat,
          state: room ? { ...room, chat: nextChat } : room,
        })
      } else if (msg.type === 'ROOM_CLOSED') {
        clearConnectTimer()
        clearRoomFromUrl()
        try {
          socket.close()
        } catch {
          /* ignore */
        }
        const timedOut = /timed out|no activity|idle/i.test(msg.reason)
        set({
          error: timedOut
            ? 'Lobby timed out — no activity for 5 minutes. Create or join a new lobby.'
            : msg.reason,
          connecting: false,
          connected: false,
          screen: 'home',
          socket: null,
          state: null,
          boardSnapshots: [],
          yourId: null,
          roomCode: null,
          scorePops: [],
          chat: [],
          lastWordResult: null,
        })
      } else if (msg.type === 'KICKED') {
        forceLeaveRoom(
          msg.reason || 'You were removed from the lobby by the host',
          socket,
        )
      } else if (msg.type === 'ERROR') {
        const youId = get().yourId
        const joined = Boolean(
          youId && get().state?.players.some((p) => p.id === youId),
        )
        set({ error: msg.message, connecting: false })
        if (!joined) {
          clearConnectTimer()
          try {
            socket.close()
          } catch {
            /* ignore */
          }
          clearRoomFromUrl()
          set({
            screen: 'home',
            socket: null,
            connected: false,
            connecting: false,
            roomCode: null,
            yourId: null,
            state: null,
            boardSnapshots: [],
            chat: [],
          })
        }
      }
    })

    socket.addEventListener('close', (event) => {
      if (gen !== connectGeneration) return
      if (get().socket !== socket) return
      const reason = event.reason ?? ''
      const idleClose =
        reason === 'idle' || /timed out|idle/i.test(reason)
      const kickedClose = reason === 'kicked' || /kicked/i.test(reason)
      // Server close otherwise triggers PartySocket auto-reconnect + re-JOIN
      if (kickedClose && get().screen !== 'home') {
        forceLeaveRoom(
          'You were removed from the lobby by the host',
          socket,
        )
        return
      }
      // ROOM_CLOSED usually arrives first; if the socket drops as idle alone, still send home
      if (idleClose && get().screen !== 'home') {
        forceLeaveRoom(
          'Lobby timed out — no activity for 5 minutes. Create or join a new lobby.',
          socket,
        )
        return
      }
      set({ connected: false, connecting: false })
    })

    socket.addEventListener('error', () => {
      if (gen !== connectGeneration) return
      clearConnectTimer()
      set({
        error: 'Connection failed',
        connecting: false,
        connected: false,
        screen: 'home',
        socket: null,
      })
      try {
        socket.close()
      } catch {
        /* ignore */
      }
    })

    setRoomInUrl(roomCode)
    forgetLocalWords()
    // No-op once loaded; retries here if the first download failed
    preloadWordBank()

    set({
      socket,
      roomCode,
      partyHost: host,
      joinIntent: intent,
      screen: 'lobby',
      state: null,
      boardSnapshots: [],
      lastWordResult: null,
      scorePops: [],
      chat: [],
      error: null,
      connected: false,
      connecting: true,
    })
  },

  disconnect: () => {
    const socket = get().socket
    // Tell the server immediately — don't wait for websocket close delivery
    sendLeaveAndCloseSocket(socket)
    connectGeneration++
    clearConnectTimer()
    set({
      socket: null,
      connected: false,
      connecting: false,
      state: null,
      boardSnapshots: [],
      roomCode: null,
      yourId: null,
      screen: 'home',
      scorePops: [],
      chat: [],
      lastWordResult: null,
    })
  },

  send: (msg) => {
    const socket = get().socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(msg))
    return true
  },

  startMatch: () => {
    get().send({ type: 'START_MATCH' })
  },
  submitWord: (word, path) => {
    const { state, yourId } = get()
    const you = state?.players.find((p) => p.id === yourId)
    const playable = isPlayableWord(word)
    // Without the word bank in memory (or outside live play) the server judges, as before
    if (
      playable === null ||
      state?.phase !== 'playing' ||
      you?.status !== 'active'
    ) {
      get().send({ type: 'SUBMIT_WORD', word, path })
      return
    }

    // Judge on this device so the result shows the instant the finger lifts
    if (!playable) {
      showWordResult({ ok: false, word, reason: 'Not a word' })
      return
    }
    if (acceptedWords.has(word) || you.wordsFound.includes(word)) {
      showWordResult({ ok: false, word, reason: 'Already found' })
      return
    }
    // The server still validates and owns the score; it only answers back visibly if it disagrees
    if (!get().send({ type: 'SUBMIT_WORD', word, path })) return
    acceptedWords.add(word)
    unconfirmedWords.add(word)
    showWordResult({ ok: true, word, points: scoreWord(word) })
  },
  playAgain: () => {
    get().send({ type: 'PLAY_AGAIN' })
  },
  kickPlayer: (playerId) => {
    const ok = get().send({ type: 'KICK', playerId })
    if (!ok) set({ error: "Not connected — can't kick" })
  },

  sendChat: (text) => {
    const cleaned = text.replace(/\s+/g, ' ').trim().slice(0, 160)
    if (!cleaned) return
    const socket = get().socket
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      set({ error: "Not connected — can't send chat" })
      return
    }
    const yourId = get().yourId ?? 'local'
    const name = get().displayName.trim() || 'You'
    const optimistic: ChatMessage = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      playerId: yourId,
      name,
      text: cleaned,
      at: Date.now(),
    }
    const nextChat = [...get().chat, optimistic].slice(-80)
    const room = get().state
    set({
      chat: nextChat,
      state: room ? { ...room, chat: nextChat } : room,
      error: null,
    })
    socket.send(
      JSON.stringify({ type: 'CHAT', text: cleaned } satisfies ClientMessage),
    )
  },

  copyInviteLink: async () => {
    const code = get().roomCode
    if (!code) return
    // Prefer current page origin so phone invites keep the LAN/deployed host
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`
    try {
      await navigator.clipboard.writeText(url)
    } catch {
      window.prompt('Copy invite link:', url)
    }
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

  retryConnect: () => {
    const code = get().roomCode
    if (!code) {
      set({ screen: 'home', error: 'No room to reconnect' })
      return
    }
    get().connectToRoom(code, get().joinIntent)
  },
}))

// Sound is always on
setMuted(false)
try {
  localStorage.removeItem('wordhunt_muted')
} catch {
  /* ignore */
}
