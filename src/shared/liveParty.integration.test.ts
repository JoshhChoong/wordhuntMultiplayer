/**
 * Live PartyServer workflow tests. Skips automatically if :8787 is down.
 */
import { describe, expect, it } from 'vitest'
import PartySocket from 'partysocket'
import type { ServerMessage, RoomState, TileCoord } from './types'

const HOST = process.env.VITE_PARTYKIT_HOST ?? '127.0.0.1:8787'

async function partykitUp(): Promise<boolean> {
  try {
    const ws = new PartySocket({ host: HOST, room: '__ping__' })
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => {
        ws.close()
        reject(new Error('timeout'))
      }, 2000)
      ws.addEventListener('open', () => {
        clearTimeout(t)
        ws.close()
        resolve()
      })
      ws.addEventListener('error', () => {
        clearTimeout(t)
        reject(new Error('error'))
      })
    })
    return true
  } catch {
    return false
  }
}

function connect(
  room: string,
  name: string,
  intent: 'create' | 'join' = 'create',
) {
  const socket = new PartySocket({ host: HOST, room })
  let yourId = ''
  let state: RoomState | null = null
  const wordResults: Extract<ServerMessage, { type: 'WORD_RESULT' }>[] = []
  const chats: Extract<ServerMessage, { type: 'CHAT' }>['message'][] = []
  const errors: string[] = []
  const kicked: string[] = []
  const waiters: Array<(s: RoomState) => void> = []
  const chatWaiters: Array<(m: (typeof chats)[number]) => void> = []

  const ready = new Promise<void>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('connect timeout')), 8000)
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'JOIN', name, intent }))
    })
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(String(e.data)) as ServerMessage
      if (msg.type === 'STATE_UPDATE') {
        yourId = msg.yourId
        state = msg.state
        if (msg.state.players.some((p) => p.id === msg.yourId)) {
          clearTimeout(t)
          resolve()
        }
        for (const w of [...waiters]) w(msg.state)
      } else if (msg.type === 'WORD_RESULT') {
        wordResults.push(msg)
      } else if (msg.type === 'CHAT') {
        chats.push(msg.message)
        for (const w of [...chatWaiters]) w(msg.message)
      } else if (msg.type === 'KICKED') {
        kicked.push(msg.reason)
      } else if (msg.type === 'ERROR') {
        errors.push(msg.message)
      }
    })
    socket.addEventListener('error', () => {
      clearTimeout(t)
      reject(new Error('socket error'))
    })
  })

  function waitFor(
    pred: (s: RoomState) => boolean,
    ms = 20000,
  ): Promise<RoomState> {
    return new Promise((resolve, reject) => {
      if (state && pred(state)) {
        resolve(state)
        return
      }
      const t = setTimeout(() => reject(new Error('waitFor timeout')), ms)
      const onState = (s: RoomState) => {
        if (!pred(s)) return
        clearTimeout(t)
        const idx = waiters.indexOf(onState)
        if (idx >= 0) waiters.splice(idx, 1)
        resolve(s)
      }
      waiters.push(onState)
    })
  }

  function waitForChat(
    pred: (m: (typeof chats)[number]) => boolean,
    ms = 8000,
  ): Promise<(typeof chats)[number]> {
    return new Promise((resolve, reject) => {
      const existing = chats.find(pred)
      if (existing) {
        resolve(existing)
        return
      }
      const t = setTimeout(() => reject(new Error('waitForChat timeout')), ms)
      const onChat = (m: (typeof chats)[number]) => {
        if (!pred(m)) return
        clearTimeout(t)
        const idx = chatWaiters.indexOf(onChat)
        if (idx >= 0) chatWaiters.splice(idx, 1)
        resolve(m)
      }
      chatWaiters.push(onChat)
    })
  }

  return {
    socket,
    ready,
    get yourId() {
      return yourId
    },
    get state() {
      return state
    },
    wordResults,
    chats,
    errors,
    kicked,
    waitFor,
    waitForChat,
    send(msg: object) {
      socket.send(JSON.stringify(msg))
    },
    leave() {
      socket.send(JSON.stringify({ type: 'LEAVE' }))
      socket.close()
    },
    close() {
      socket.close()
    },
  }
}

const online = await partykitUp()

describe.runIf(online)('live PartyKit workflow', () => {
  it('runs lobby → match → disconnect victory', async () => {
    const room = `T${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)

    host.send({ type: 'START_MATCH' })
    guest.send({ type: 'START_MATCH' })
    const playing = await host.waitFor(
      (s) => s.phase === 'playing' && !!s.board,
      60000,
    )
    expect(playing.board).toHaveLength(4)
    expect(playing.wave).toBe(1)

    guest.close()
    const finished = await host.waitFor((s) => s.phase === 'finished', 10000)
    expect(finished.winnerId).toBe(host.yourId)

    host.close()
  }, 90000)

  it('broadcasts lobby chat to every connected player', async () => {
    const room = `C${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)

    host.send({ type: 'CHAT', text: 'hello from host' })
    const guestSaw = await guest.waitForChat((m) => m.text === 'hello from host')
    const hostSaw = await host.waitForChat((m) => m.text === 'hello from host')
    expect(guestSaw.name).toBe('Host')
    expect(hostSaw.playerId).toBe(host.yourId)

    guest.send({ type: 'CHAT', text: 'hi back' })
    const hostSawReply = await host.waitForChat((m) => m.text === 'hi back')
    expect(hostSawReply.name).toBe('Guest')
    expect(guest.chats.some((m) => m.text === 'hi back')).toBe(true)

    host.close()
    guest.close()
  }, 20000)

  it('kicks a lobby member and keeps them out', async () => {
    const room = `K${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)

    host.send({ type: 'KICK', playerId: guest.yourId })
    const afterKick = await host.waitFor(
      (s) => !s.players.some((p) => p.id === guest.yourId),
      8000,
    )
    expect(afterKick.players.map((p) => p.id)).toEqual([host.yourId])
    await new Promise((r) => setTimeout(r, 200))
    expect(guest.kicked.length).toBeGreaterThan(0)

    host.close()
    guest.close()
  }, 20000)

  it('removes a player on LEAVE and promotes a new host', async () => {
    const room = `L${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)
    expect(host.state?.hostId).toBe(host.yourId)

    host.leave()
    const afterLeave = await guest.waitFor(
      (s) =>
        s.players.length === 1 &&
        s.players[0]?.id === guest.yourId &&
        s.hostId === guest.yourId,
      8000,
    )
    expect(afterLeave.hostId).toBe(guest.yourId)
    expect(afterLeave.players).toHaveLength(1)

    guest.close()
  }, 20000)

  it('rejects join to an empty / missing lobby', async () => {
    const room = `Z${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const ghost = connect(room, 'Ghost', 'join')
    await new Promise((r) => setTimeout(r, 1500))
    expect(ghost.errors.some((e) => /no lobby found/i.test(e))).toBe(true)
    ghost.close()
  }, 10000)

  it('starts by ready consensus and returns WORD_RESULT for a submit', async () => {
    const room = `W${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)

    guest.send({ type: 'START_MATCH' })
    const guestReady = await host.waitFor(
      (s) => (s.readyPlayerIds ?? []).includes(guest.yourId!),
      8000,
    )
    expect(guestReady.phase).toBe('lobby')

    host.send({ type: 'START_MATCH' })
    const playing = await host.waitFor(
      (s) => s.phase === 'playing' && !!s.board,
      60000,
    )
    const board = playing.board!
    const word = board[0]
      .slice(0, 3)
      .map((c) => c.toLowerCase())
      .join('')
    const path: TileCoord[] = [
      [0, 0],
      [0, 1],
      [0, 2],
    ]
    host.send({ type: 'SUBMIT_WORD', word, path })
    await new Promise((r) => setTimeout(r, 600))
    expect(host.wordResults.length).toBeGreaterThan(0)

    host.close()
    guest.close()
  }, 90000)
})

describe.runIf(!online)('live PartyKit workflow (offline skip)', () => {
  it('skips when PartyKit is not reachable', () => {
    expect(online).toBe(false)
  })
})
