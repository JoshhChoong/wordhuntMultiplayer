import { afterEach, describe, expect, it, vi } from 'vitest'

describe('resolvePartyHost', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('uses LAN hostname:1999 when page is opened via LAN IP in dev', async () => {
    vi.stubGlobal('window', {
      location: {
        hostname: '192.168.1.71',
        host: '192.168.1.71:5173',
        protocol: 'http:',
      },
    })
    vi.stubEnv('VITE_PARTYKIT_HOST', '127.0.0.1:1999')
    vi.stubEnv('PROD', false)
    const { resolvePartyHost } = await import('./partyHost')
    expect(resolvePartyHost()).toBe('192.168.1.71:1999')
  })

  it('uses partykit page host when served from partykit.dev', async () => {
    vi.stubGlobal('window', {
      location: {
        hostname: 'word-hunt-br.foo.partykit.dev',
        host: 'word-hunt-br.foo.partykit.dev',
        protocol: 'https:',
      },
    })
    vi.stubEnv('VITE_PARTYKIT_HOST', '')
    vi.stubEnv('PROD', true)
    const { resolvePartyHost } = await import('./partyHost')
    expect(resolvePartyHost()).toBe('word-hunt-br.foo.partykit.dev')
  })

  it('uses VITE_PARTYKIT_HOST on Vercel (does NOT use vercel.app)', async () => {
    vi.stubGlobal('window', {
      location: {
        hostname: 'wordhunt-multiplayer.vercel.app',
        host: 'wordhunt-multiplayer.vercel.app',
        protocol: 'https:',
      },
    })
    vi.stubEnv('VITE_PARTYKIT_HOST', 'word-hunt-br.foo.partykit.dev')
    vi.stubEnv('PROD', true)
    const { resolvePartyHost } = await import('./partyHost')
    expect(resolvePartyHost()).toBe('word-hunt-br.foo.partykit.dev')
  })

  it('returns empty on Vercel when PartyKit env is missing', async () => {
    vi.stubGlobal('window', {
      location: {
        hostname: 'wordhunt-multiplayer.vercel.app',
        host: 'wordhunt-multiplayer.vercel.app',
        protocol: 'https:',
      },
    })
    vi.stubEnv('VITE_PARTYKIT_HOST', '127.0.0.1:1999')
    vi.stubEnv('PROD', true)
    const { resolvePartyHost } = await import('./partyHost')
    expect(resolvePartyHost()).toBe('')
  })

  it('keeps localhost for desktop vite', async () => {
    vi.stubGlobal('window', {
      location: {
        hostname: '127.0.0.1',
        host: '127.0.0.1:5173',
        protocol: 'http:',
      },
    })
    vi.stubEnv('VITE_PARTYKIT_HOST', '127.0.0.1:1999')
    vi.stubEnv('PROD', false)
    const { resolvePartyHost } = await import('./partyHost')
    expect(resolvePartyHost()).toBe('127.0.0.1:1999')
  })
})
