import { create } from 'zustand'
import PartySocket from 'partysocket'
import {
  playElimination,
  playVictory,
  playWordFail,
  playWordSuccess,
} from '../lib/audio'
import { fetchDailyStats, submitDailyScore } from '../lib/dailyApi'
import {
  hasCompletedDaily,
  loadDailyResult,
  saveDailyResult,
} from '../lib/dailyStorage'
import type { BoardSnapshot } from '../lib/matchRecap'
import { partyHostMissingMessage, resolvePartyHost } from '../lib/partyHost'
import { clearRoomFromUrl, inviteLink, setRoomInUrl } from '../lib/roomUrl'
import { isPlayableWord, preloadWordBank } from '../lib/wordBank'
import { appendChat, chatMessage, cleanChatText } from '../shared/chat'
import {
  DAILY_PLAYER_ID,
  averageWordLength,
  dailyDateKey,
  dailyShareMessage,
  generateDailyBoard,
  type DailyStatsPayload,
} from '../shared/dailyChallenge'
import type { DealtBoard } from '../shared/board'
import { copyBoard } from '../shared/grid'
import {
  ROOM_CODE_LENGTH,
  createRoomCode,
  normalizeRoomCode,
} from '../shared/roomCode'
import { scoreWord } from '../shared/scoring'
import { COUNTDOWN_MS, DAILY_WAVE_DURATION_MS } from '../shared/types'
import type {
  ChatMessage,
  ClientMessage,
  RoomState,
  ScorePop,
  ServerMessage,
  TileCoord,
} from '../shared/types'
import {
  applyDailyWord,
  beginDailyCountdown,
  beginDailyPlaying,
  dailyLobbyState,
  finishDailyMatchForDate,
  restoreDailyFinishedState,
} from './dailyPlay'

const NAME_KEY = 'wordhunt_display_name'
const POP_TTL_MS = 2200
const CONNECT_TIMEOUT_MS = 10_000

const NAME_REQUIRED = 'Enter a display name first'
const KICKED = 'You were removed from the lobby by the host'
const TIMED_OUT =
  'Lobby timed out — no activity for 5 minutes. Create or join a new lobby.'

interface WordResult {
  ok: boolean
  word: string
  points?: number
  reason?: string
}

interface GameStore {
  displayName: string
  setDisplayName: (name: string) => void

  screen: 'home' | 'lobby' | 'match' | 'dailyLobby' | 'dailyStats'
  roomCode: string | null
  yourId: string | null
  state: RoomState | null
  /** Boards seen this match, for the results screen when the server's round history is thin */
  boardSnapshots: BoardSnapshot[]
  connected: boolean
  connecting: boolean
  /** `nonce` is unique per result, so the same word twice still retriggers the toast */
  lastWordResult: (WordResult & { nonce: number }) | null
  scorePops: ScorePop[]
  chat: ChatMessage[]
  error: string | null
  partyHost: string | null
  /** Server clock minus this device's clock, so the wave timer is right on a skewed phone */
  clockOffsetMs: number
  socket: PartySocket | null
  /** Whether the current connection is creating a room or joining an existing one */
  joinIntent: 'create' | 'join'
  /** Solo board-of-the-day mode (no PartyKit room) */
  dailyMode: boolean
  dailyDate: string | null
  dailyStats: DailyStatsPayload | null
  dailyStatsLoading: boolean
  /** True when the visitor arrived with no saved name (first time playing) */
  needsHowToPlay: boolean
  howToPlayOpen: boolean
  /** True when How to Play paused a fresh daily run until the user clicks Start */
  pendingDailyStart: boolean

  openHowToPlay: () => void
  dismissHowToPlay: () => void

  createLobby: () => void
  joinLobby: (code: string) => void
  connectToRoom: (code: string, intent?: 'create' | 'join') => void
  send: (msg: ClientMessage) => boolean
  startMatch: () => void
  setReady: (ready: boolean) => void
  submitWord: (word: string, path: TileCoord[]) => void
  playAgain: () => void
  returnToLobby: () => void
  kickPlayer: (playerId: string) => void
  sendChat: (text: string) => void
  copyInviteLink: () => Promise<void>
  clearError: () => void
  pruneScorePops: () => void
  goHome: () => void
  retryConnect: () => void
  openDailyChallenge: () => void
  startDailyMatch: () => void
  showDailyHowYouDid: () => void
  refreshDailyStats: () => Promise<void>
  shareDailyResult: () => Promise<boolean>
}

/** How the room fields look when no room is joined. */
const NO_ROOM = {
  screen: 'home' as const,
  socket: null,
  connected: false,
  connecting: false,
  roomCode: null,
  yourId: null,
  state: null,
  boardSnapshots: [],
  scorePops: [],
  chat: [],
  lastWordResult: null,
  dailyMode: false,
  dailyDate: null,
  dailyStats: null,
  dailyStatsLoading: false,
  howToPlayOpen: false,
  pendingDailyStart: false,
} satisfies Partial<GameStore>

/** Goes up with every connection attempt and every exit, so events from an old socket are ignored */
let connectGeneration = 0
let connectTimer: ReturnType<typeof setTimeout> | undefined
let dailyTimer: ReturnType<typeof setTimeout> | undefined
let dailyDealt: DealtBoard | null = null
let dailyDealtDate: string | null = null

function clearDailyTimer() {
  clearTimeout(dailyTimer)
  dailyTimer = undefined
}

/** Today's board only — never reuse a dealt board after Eastern midnight. */
function takeDailyBoard(date: string): DealtBoard {
  if (!dailyDealt || dailyDealtDate !== date) {
    dailyDealt = generateDailyBoard(date)
    dailyDealtDate = date
  }
  return dailyDealt
}

function clearDailyBoardCache() {
  dailyDealt = null
  dailyDealtDate = null
}

/** Words scored locally this match, so a repeat is caught before the server's state arrives */
const acceptedWords = new Set<string>()
/** Accepted words still waiting for the server's WORD_RESULT */
const unconfirmedWords = new Set<string>()

function forgetLocalWords() {
  acceptedWords.clear()
  unconfirmedWords.clear()
}

function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? ''
  } catch {
    return ''
  }
}

function closeQuietly(socket: PartySocket | null) {
  try {
    socket?.close()
  } catch {
    /* already closed */
  }
}

/** Tell the server we are going rather than leave it to notice the socket close. */
function leaveAndClose(socket: PartySocket | null) {
  try {
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify({ type: 'LEAVE' } satisfies ClientMessage))
    }
  } catch {
    /* the close below still ends the session */
  }
  closeQuietly(socket)
}

const isKickedClose = (reason: string) => /kicked/i.test(reason)
const isIdleClose = (reason: string) => /timed out|idle/i.test(reason)

export const useGameStore = create<GameStore>((set, get) => ({
  displayName: loadName(),
  setDisplayName: (name) => {
    try {
      localStorage.setItem(NAME_KEY, name)
    } catch {
      /* storage blocked: the name still lasts for this visit */
    }
    set({ displayName: name })
  },

  ...NO_ROOM,
  needsHowToPlay: !loadName().trim(),
  error: null,
  partyHost: null,
  clockOffsetMs: 0,
  joinIntent: 'create',

  openHowToPlay: () => {
    if (!get().needsHowToPlay) return
    set({ howToPlayOpen: true })
  },

  dismissHowToPlay: () => {
    const shouldStartDaily = get().pendingDailyStart
    const date = get().dailyDate ?? dailyDateKey()
    const name = get().displayName.trim() || 'You'
    set({
      howToPlayOpen: false,
      needsHowToPlay: false,
      pendingDailyStart: false,
    })
    if (shouldStartDaily) {
      beginDailyRun(name, date)
    }
  },

  createLobby: () => {
    if (!get().displayName.trim()) return set({ error: NAME_REQUIRED })
    clearDailyTimer()
    clearDailyBoardCache()
    clearRoomFromUrl()
    clearDailyPathFromUrl()
    let code = createRoomCode()
    while (code === get().roomCode) code = createRoomCode()
    get().connectToRoom(code, 'create')
  },

  joinLobby: (code) => {
    if (!get().displayName.trim()) return set({ error: NAME_REQUIRED })
    const clean = normalizeRoomCode(code)
    if (clean.length !== ROOM_CODE_LENGTH) {
      return set({ error: 'Enter a 4-letter room code' })
    }
    clearDailyTimer()
    clearDailyBoardCache()
    clearDailyPathFromUrl()
    get().connectToRoom(clean, 'join')
  },

  connectToRoom: (code, intent = 'join') => {
    clearDailyTimer()
    clearDailyBoardCache()
    closeQuietly(get().socket)
    clearTimeout(connectTimer)

    const roomCode = code.toUpperCase()
    const host = resolvePartyHost()
    const gen = ++connectGeneration
    const isCurrent = () => gen === connectGeneration
    if (!host) return failConnection(partyHostMissingMessage())

    const socket = new PartySocket({
      host,
      room: roomCode,
      // When the server closes on purpose (kick, idle, refused), reconnecting would rejoin
      shouldReconnectOnClose: (event) => {
        const reason = event.reason ?? ''
        const deliberate =
          isKickedClose(reason) ||
          isIdleClose(reason) ||
          reason === 'no-room' ||
          reason === 'full'
        return !deliberate
      },
    })

    connectTimer = setTimeout(() => {
      if (!isCurrent() || get().state) return
      closeQuietly(socket)
      failConnection(
        `Can't reach the game server. Check Wi\u2011Fi / try again.`,
      )
    }, CONNECT_TIMEOUT_MS)

    socket.addEventListener('open', () => {
      if (!isCurrent()) return
      const name = get().displayName.trim()
      if (!name) return leaveRoom(NAME_REQUIRED, socket)
      set({ connected: true, connecting: true, error: null, partyHost: host })
      const join: ClientMessage = { type: 'JOIN', name, intent: get().joinIntent }
      socket.send(JSON.stringify(join))
    })

    socket.addEventListener('message', (event) => {
      if (!isCurrent()) return
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(event.data))
      } catch {
        return
      }
      onServerMessage(msg, socket, host)
    })

    socket.addEventListener('close', (event) => {
      if (!isCurrent() || get().socket !== socket) return
      const reason = event.reason ?? ''
      // KICKED or ROOM_CLOSED normally arrives first. If only the close does, still go home.
      if (get().screen !== 'home') {
        if (isKickedClose(reason)) return leaveRoom(KICKED, socket)
        if (isIdleClose(reason)) return leaveRoom(TIMED_OUT, socket)
      }
      set({ connected: false, connecting: false })
    })

    socket.addEventListener('error', () => {
      if (!isCurrent()) return
      clearTimeout(connectTimer)
      failConnection('Connection failed')
      closeQuietly(socket)
    })

    setRoomInUrl(roomCode)
    forgetLocalWords()
    // No-op once loaded; retries here if the first download failed
    preloadWordBank()

    set({
      ...NO_ROOM,
      screen: 'lobby',
      socket,
      roomCode,
      connecting: true,
      partyHost: host,
      joinIntent: intent,
      error: null,
      howToPlayOpen: get().needsHowToPlay,
    })
  },

  send: (msg) => {
    const socket = get().socket
    if (!socket || socket.readyState !== WebSocket.OPEN) return false
    socket.send(JSON.stringify(msg))
    return true
  },

  startMatch: () => {
    get().setReady(true)
  },

  setReady: (ready) => {
    get().send({ type: 'SET_READY', ready })
  },

  submitWord: (word, path) => {
    if (get().dailyMode) {
      submitDailyWord(word, path)
      return
    }

    const { state, yourId } = get()
    const you = state?.players.find((p) => p.id === yourId)
    const playable = isPlayableWord(word)
    // Without the word bank in memory (or outside live play) the server judges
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
      return showWordResult({ ok: false, word, reason: 'Not a word' })
    }
    if (acceptedWords.has(word) || you.wordsFound.includes(word)) {
      return showWordResult({ ok: false, word, reason: 'Already found' })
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

  returnToLobby: () => {
    get().send({ type: 'RETURN_TO_LOBBY' })
  },

  kickPlayer: (playerId) => {
    if (!get().send({ type: 'KICK', playerId })) {
      set({ error: "Not connected — can't kick" })
    }
  },

  sendChat: (text) => {
    const cleaned = cleanChatText(text)
    if (!cleaned) return
    if (!get().send({ type: 'CHAT', text: cleaned })) {
      return set({ error: "Not connected — can't send chat" })
    }
    // Shown at once; the server's copy replaces it when it arrives
    const { yourId, displayName, chat } = get()
    const echo = chatMessage(
      yourId ?? 'local',
      displayName.trim() || 'You',
      cleaned,
      'local',
    )
    setChat(appendChat(chat, echo))
    set({ error: null })
  },

  copyInviteLink: async () => {
    const code = get().roomCode
    if (!code) return
    const url = inviteLink(code)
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
    clearDailyTimer()
    clearDailyBoardCache()
    leaveAndClose(get().socket)
    clearRoomFromUrl()
    clearDailyPathFromUrl()
    endSession({ error: null })
  },

  retryConnect: () => {
    const code = get().roomCode
    if (!code) return set({ screen: 'home', error: 'No room to reconnect' })
    get().connectToRoom(code, get().joinIntent)
  },

  openDailyChallenge: () => {
    const name = get().displayName.trim()
    if (!name) return set({ error: NAME_REQUIRED })

    clearDailyTimer()
    clearDailyBoardCache()
    leaveAndClose(get().socket)
    clearRoomFromUrl()
    setDailyPathInUrl()
    forgetLocalWords()
    preloadWordBank()

    const date = dailyDateKey()
    // Always deal from today's Eastern date — never reuse a cached board
    takeDailyBoard(date)

    if (hasCompletedDaily(date)) {
      const saved = loadDailyResult(date)
      if (saved) {
        const restored = restoreDailyFinishedState(saved)
        set({
          ...NO_ROOM,
          dailyMode: true,
          dailyDate: date,
          yourId: DAILY_PLAYER_ID,
          state: restored.state,
          boardSnapshots: restored.boardSnapshots,
          // First end screen (board/words); "See how you did" opens stats
          screen: 'match',
          connected: true,
          error: null,
          dailyStatsLoading: true,
        })
        void get().refreshDailyStats()
        return
      }
    }

    // First-time visitor: show How to Play before starting the countdown timer
    if (get().needsHowToPlay) {
      set({
        dailyMode: true,
        dailyDate: date,
        howToPlayOpen: true,
        pendingDailyStart: true,
        error: null,
      })
      return
    }

    // New run: skip the lobby and go straight into countdown
    beginDailyRun(name, date)
  },

  startDailyMatch: () => {
    if (!get().dailyMode) return
    if (hasCompletedDaily(get().dailyDate ?? dailyDateKey())) {
      return get().openDailyChallenge()
    }
    const name = get().displayName.trim() || 'You'
    const date = get().dailyDate ?? dailyDateKey()
    beginDailyRun(name, date)
  },

  showDailyHowYouDid: () => {
    if (!get().dailyMode) return
    set({ screen: 'dailyStats', dailyStatsLoading: true, dailyStats: null })
    void get().refreshDailyStats()
  },

  refreshDailyStats: async () => {
    // Always key the frequency chart to today's Eastern date, even if this
    // tab was left open past midnight with yesterday's dailyDate still set.
    const date = dailyDateKey()
    const saved = loadDailyResult(date)
    const you =
      get().dailyDate === date
        ? get().state?.players.find((p) => p.id === DAILY_PLAYER_ID)
        : undefined
    const score = you?.score ?? saved?.score
    const name = you?.name ?? saved?.name ?? (get().displayName.trim() || undefined)
    const wordsFound = you?.wordsFound ?? saved?.wordsFound
    const avgLen = averageWordLength(wordsFound ?? [])
    const wordCount = wordsFound ? wordsFound.length : undefined
    set((prev) => ({
      dailyDate: date,
      dailyStatsLoading: true,
      dailyStats: prev.dailyStats?.date === date ? prev.dailyStats : null,
    }))
    try {
      const stats = await fetchDailyStats(date, score, name, avgLen, wordCount)
      if (dailyDateKey() !== date) return
      set({ dailyStats: stats, dailyStatsLoading: false })
    } catch {
      if (dailyDateKey() !== date) return
      set({ dailyStatsLoading: false })
    }
  },

  shareDailyResult: async () => {
    const date = get().dailyDate ?? dailyDateKey()
    const saved = loadDailyResult(date)
    const you = get().state?.players.find((p) => p.id === DAILY_PLAYER_ID)
    const text = dailyShareMessage({
      date,
      score: you?.score ?? saved?.score ?? 0,
      wordsFound: you?.wordsFound ?? saved?.wordsFound ?? [],
    })
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      window.prompt('Copy your result:', text)
      return false
    }
  },
}))

const { getState: get, setState: set } = useGameStore

// Leaving the page: tell the server, so it can drop us and promote a new host
if (typeof window !== 'undefined') {
  const onPageExit = () => {
    const { socket, screen } = get()
    if (screen !== 'home') leaveAndClose(socket)
  }
  window.addEventListener('pagehide', onPageExit)
  window.addEventListener('beforeunload', onPageExit)
}

/** Stop listening to the current socket and show the home screen. */
function endSession(patch: Partial<GameStore>) {
  connectGeneration++
  clearTimeout(connectTimer)
  clearDailyTimer()
  clearDailyBoardCache()
  set({ ...NO_ROOM, ...patch })
}

function setDailyPathInUrl() {
  const url = new URL(window.location.href)
  if (url.pathname.replace(/\/+$/, '') === '/daily-challenge') return
  url.pathname = '/daily-challenge'
  url.searchParams.delete('room')
  window.history.replaceState({}, '', url.pathname + url.search)
}

function clearDailyPathFromUrl() {
  const url = new URL(window.location.href)
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (path !== '/daily-challenge') return
  url.pathname = '/'
  window.history.replaceState({}, '', url.pathname + url.search)
}

/** Countdown → timed board → finish. Used when starting a fresh daily run. */
function beginDailyRun(name: string, date: string) {
  const dealt = takeDailyBoard(date)
  forgetLocalWords()

  const lobby = dailyLobbyState(name)
  const countdown = beginDailyCountdown(lobby, dealt)
  set({
    ...NO_ROOM,
    dailyMode: true,
    dailyDate: date,
    yourId: DAILY_PLAYER_ID,
    state: countdown,
    screen: 'match',
    connected: true,
    boardSnapshots: [],
    scorePops: [],
    lastWordResult: null,
    error: null,
  })

  clearDailyTimer()
  dailyTimer = setTimeout(() => {
    if (!get().dailyMode || get().dailyDate !== date) return
    const board = takeDailyBoard(date)
    const playing = beginDailyPlaying(get().state ?? countdown, board)
    set({
      state: playing,
      boardSnapshots: [{ wave: 1, board: copyBoard(board.board) }],
    })
    dailyTimer = setTimeout(() => finishDailyRun(), DAILY_WAVE_DURATION_MS)
  }, COUNTDOWN_MS)
}

function submitDailyWord(word: string, path: TileCoord[]) {
  const state = get().state
  if (!state || state.phase !== 'playing') return

  const outcome = applyDailyWord(state, word, path, isPlayableWord)
  if (!outcome.ok) {
    showWordResult({
      ok: false,
      word: outcome.word,
      reason: outcome.reason,
    })
    return
  }

  acceptedWords.add(outcome.word)
  const points = outcome.points ?? 0
  showWordResult({ ok: true, word: outcome.word, points })
  set({
    state: outcome.state,
    scorePops: [
      ...get().scorePops,
      {
        id: `${Date.now()}-${outcome.word}`,
        playerId: DAILY_PLAYER_ID,
        word: outcome.word,
        points,
        wordLen: outcome.word.length,
        at: Date.now(),
      },
    ],
  })
}

async function finishDailyRun() {
  if (!get().dailyMode) return
  const state = get().state
  if (!state || state.phase !== 'playing') return

  const date = get().dailyDate ?? dailyDateKey()
  const { state: finished, result } = finishDailyMatchForDate(state, date)
  saveDailyResult(result)
  playVictory()
  set({
    state: finished,
    screen: 'match',
    scorePops: [],
    lastWordResult: null,
  })

  try {
    const avgLen = averageWordLength(result.wordsFound)
    const stats = await submitDailyScore(
      result.score,
      result.date,
      result.name,
      avgLen,
      result.wordsFound.length,
    )
    if (get().dailyMode && get().dailyDate === result.date) {
      set({ dailyStats: stats, dailyStatsLoading: false })
    }
  } catch {
    /* chart can still load later from DailyStats */
  }
}

/**
 * Leave the room for good (kicked, timed out, refused) and say why.
 * Closing from this side also stops PartySocket reconnecting and rejoining.
 */
function leaveRoom(error: string, socket: PartySocket) {
  closeQuietly(socket)
  clearRoomFromUrl()
  endSession({ error })
}

/** The server could not be reached. The room code is kept so Retry can use it. */
function failConnection(error: string) {
  set({ screen: 'home', socket: null, connected: false, connecting: false, error })
}

/** Show the result toast and play its sound. */
function showWordResult({ ok, word, points, reason }: WordResult) {
  set({
    lastWordResult: { ok, word, points, reason, nonce: Date.now() + Math.random() },
  })
  if (ok && points != null) playWordSuccess(points)
  else playWordFail()
}

/** The chat is held both on its own and inside the room state: keep the two in step. */
function setChat(chat: ChatMessage[]) {
  const room = get().state
  set({ chat, state: room && { ...room, chat } })
}

function onServerMessage(msg: ServerMessage, socket: PartySocket, host: string) {
  switch (msg.type) {
    case 'STATE_UPDATE':
      return onStateUpdate(msg, socket, host)

    case 'WORD_RESULT':
      // A word judged locally already showed its result: only a server rejection is news
      if (unconfirmedWords.delete(msg.word)) {
        if (msg.ok) return
        acceptedWords.delete(msg.word)
      }
      return showWordResult(msg)

    case 'SCORE_POP': {
      const { playerId, word, points, wordLen } = msg
      const at = Date.now()
      const id = `${playerId}-${at}-${Math.random().toString(36).slice(2, 6)}`
      set({
        scorePops: [...get().scorePops, { id, playerId, word, points, wordLen, at }],
      })
      // Each pop expires on its own clock, so a newer one is never cleared early
      window.setTimeout(() => get().pruneScorePops(), POP_TTL_MS + 50)
      return
    }

    case 'CHAT': {
      const { message } = msg
      const { chat, yourId } = get()
      if (chat.some((m) => m.id === message.id)) return
      // The server's copy replaces our own instant echo of the same text
      const isEcho = (m: ChatMessage) =>
        m.id.startsWith('local-') &&
        m.text === message.text &&
        (m.playerId === message.playerId || m.playerId === yourId)
      return setChat(appendChat(chat.filter((m) => !isEcho(m)), message))
    }

    case 'ROOM_CLOSED':
      return leaveRoom(
        /timed out|no activity|idle/i.test(msg.reason) ? TIMED_OUT : msg.reason,
        socket,
      )

    case 'KICKED':
      return leaveRoom(msg.reason || KICKED, socket)

    case 'ERROR': {
      const { state, yourId } = get()
      const joined = state?.players.some((p) => p.id === yourId)
      // Refused at the door (no such room, room full): back to the home screen
      if (!joined) return leaveRoom(msg.message, socket)
      return set({ error: msg.message, connecting: false })
    }
  }
}

function onStateUpdate(
  msg: Extract<ServerMessage, { type: 'STATE_UPDATE' }>,
  socket: PartySocket,
  host: string,
) {
  clearTimeout(connectTimer)
  const { state: next, yourId } = msg
  const prev = get().state
  const you = (room: RoomState | null) =>
    room?.players.find((p) => p.id === yourId)

  // The server sends a snapshot on connect, before it has answered JOIN
  if (!you(next)) {
    // On the roster a moment ago and gone now: the host removed us
    if (you(prev)) return leaveRoom(KICKED, socket)
    return set({ yourId, connected: true, connecting: true, partyHost: host })
  }

  // The server shows who went out on the old board, before the wave number changes
  const knockedOut =
    next.phase === 'playing' &&
    you(prev)?.status === 'active' &&
    you(next)?.status === 'eliminated'
  if (knockedOut) playElimination()
  if (next.phase === 'finished' && prev?.phase !== 'finished') playVictory()

  const waveAdvanced =
    prev?.phase === 'playing' &&
    next.phase === 'playing' &&
    next.wave > prev.wave

  // A new match must never flash the last one's toasts and score pops
  const newMatch =
    next.phase === 'lobby' ||
    next.phase === 'countdown' ||
    (next.phase === 'playing' && prev != null && prev.phase !== 'playing')
  if (newMatch) forgetLocalWords()

  const returnedToLobby =
    next.phase === 'finished' &&
    (next.lobbyPlayerIds ?? []).includes(yourId)

  set({
    state: next,
    boardSnapshots: snapshotsWith(get().boardSnapshots, next),
    yourId,
    roomCode: next.code,
    chat: next.chat ?? [],
    screen: next.phase === 'lobby' || returnedToLobby ? 'lobby' : 'match',
    error: null,
    connecting: false,
    connected: true,
    clockOffsetMs:
      typeof msg.serverNow === 'number'
        ? msg.serverNow - Date.now()
        : get().clockOffsetMs,
    ...(newMatch ? { lastWordResult: null, scorePops: [] } : {}),
    // A lingering word toast would overlap the new-board banner
    ...(waveAdvanced ? { lastWordResult: null } : {}),
  })
}

/** The match's board snapshots, with `next`'s board added if its wave is new. */
function snapshotsWith(
  snapshots: BoardSnapshot[],
  next: RoomState,
): BoardSnapshot[] {
  if (next.phase === 'lobby' || next.phase === 'countdown') return []
  const wave = Math.max(1, next.wave)
  if (!next.board || snapshots.some((s) => s.wave === wave)) return snapshots
  return [...snapshots, { wave, board: copyBoard(next.board) }]
}
