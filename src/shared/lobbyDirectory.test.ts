import { describe, expect, it } from 'vitest'
import {
  pruneOpenLobbies,
  removeOpenLobby,
  upsertOpenLobby,
} from './lobbyDirectory'

describe('lobby directory helpers', () => {
  it('upserts by room code', () => {
    const a = {
      code: 'ABCD',
      hostName: 'Ada',
      playerCount: 1,
      updatedAt: 1,
    }
    const b = { ...a, playerCount: 2, updatedAt: 2 }
    expect(upsertOpenLobby([a], b)).toEqual([b])
  })

  it('removes by code', () => {
    const list = [
      { code: 'AAAA', hostName: 'A', playerCount: 1, updatedAt: 1 },
      { code: 'BBBB', hostName: 'B', playerCount: 1, updatedAt: 1 },
    ]
    expect(removeOpenLobby(list, 'AAAA').map((l) => l.code)).toEqual(['BBBB'])
  })

  it('prunes stale entries', () => {
    const now = 10_000
    const list = [
      { code: 'NEW', hostName: 'N', playerCount: 1, updatedAt: now - 1000 },
      { code: 'OLD', hostName: 'O', playerCount: 1, updatedAt: now - 999_999 },
    ]
    expect(pruneOpenLobbies(list, now, 5000).map((l) => l.code)).toEqual([
      'NEW',
    ])
  })
})
