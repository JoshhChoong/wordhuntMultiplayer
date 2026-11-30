import { describe, expect, it } from 'vitest'
import { shouldCloseIdleLobby } from './idleLobby'
import { LOBBY_IDLE_MS } from './types'

describe('lobby idle close', () => {
  it('closes lobby after 5 minutes of inactivity', () => {
    const start = 1_000_000
    expect(
      shouldCloseIdleLobby('lobby', start, start + LOBBY_IDLE_MS),
    ).toBe(true)
  })

  it('does not close before 5 minutes', () => {
    const start = 1_000_000
    expect(
      shouldCloseIdleLobby('lobby', start, start + LOBBY_IDLE_MS - 1),
    ).toBe(false)
  })

  it('closes finished rooms after idle', () => {
    const start = 1_000_000
    expect(
      shouldCloseIdleLobby('finished', start, start + LOBBY_IDLE_MS),
    ).toBe(true)
  })

  it('never closes during countdown or playing', () => {
    const start = 1_000_000
    const later = start + LOBBY_IDLE_MS * 2
    expect(shouldCloseIdleLobby('countdown', start, later)).toBe(false)
    expect(shouldCloseIdleLobby('playing', start, later)).toBe(false)
  })
})
