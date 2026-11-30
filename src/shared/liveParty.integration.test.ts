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
  const errors: string[] = []
  const waiters: Array<(s: RoomState) => void> = []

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
    errors,
    waitFor,
    send(msg: object) {
      socket.send(JSON.stringify(msg))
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

  it('rejects join to an empty / missing lobby', async () => {
    const room = `Z${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const ghost = connect(room, 'Ghost', 'join')
    await new Promise((r) => setTimeout(r, 1500))
    expect(ghost.errors.some((e) => /no lobby found/i.test(e))).toBe(true)
    ghost.close()
  }, 10000)

  it('rejects non-host start and returns WORD_RESULT for a submit', async () => {
    const room = `W${Math.random().toString(36).slice(2, 6).toUpperCase()}`
    const host = connect(room, 'Host', 'create')
    await host.ready
    const guest = connect(room, 'Guest', 'join')
    await guest.ready
    await host.waitFor((s) => s.players.length >= 2, 8000)

    guest.send({ type: 'START_MATCH' })
    await new Promise((r) => setTimeout(r, 400))
    expect(guest.errors.some((e) => /host/i.test(e))).toBe(true)

    host.send({ type: 'START_MATCH' })
    const playing = await host.waitFor(
      (s) => s.phase === 'playing' && !!s.board,
      60000,
    )
    const board = playing.board!
    const word = board[0]
      .slice(0, 3)
      .map((c) => (c === 'Qu' ? 'qu' : c.toLowerCase()))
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
