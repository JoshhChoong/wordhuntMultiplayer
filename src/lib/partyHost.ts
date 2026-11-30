/**
 * Resolve the PartyKit WebSocket host for the current page.
 *
 * Critical for phones on LAN: if the UI is opened at http://192.168.x.x:5173,
 * we must NOT use 127.0.0.1 (that is the phone itself). Use the page hostname
 * with PartyKit's port instead. On a deployed *.partykit.dev site, use the
 * same host as the page.
 */
export function resolvePartyHost(): string {
  const fromEnv = (import.meta.env.VITE_PARTYKIT_HOST as string | undefined)?.trim()

  if (typeof window === 'undefined') {
    return fromEnv || '127.0.0.1:1999'
  }

  const { hostname, host } = window.location
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1'
  const isPartykitHost =
    hostname.endsWith('.partykit.dev') ||
    hostname.endsWith('.partykit.se') ||
    hostname.includes('partykit')

  // Deployed PartyKit / production site → same origin as the page
  if (isPartykitHost || import.meta.env.PROD) {
    if (
      fromEnv &&
      !fromEnv.includes('127.0.0.1') &&
      !fromEnv.includes('localhost')
    ) {
      return fromEnv
    }
    return host
  }

  // Desktop local vite
  if (isLocalHost) {
    return fromEnv || '127.0.0.1:1999'
  }

  // Phone / other device hitting Vite via LAN IP (e.g. 192.168.1.71:5173)
  // PartyKit listens on :1999 on the same machine.
  if (fromEnv && !fromEnv.includes('127.0.0.1') && !fromEnv.includes('localhost')) {
    return fromEnv
  }
  return `${hostname}:1999`
}

export function partySocketUrl(room: string): string {
  const host = resolvePartyHost()
  const secure =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
  const scheme = secure ? 'wss' : 'ws'
  return `${scheme}://${host}/parties/main/${encodeURIComponent(room)}`
}
