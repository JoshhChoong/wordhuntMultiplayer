/**
 * Resolve the PartyKit WebSocket host for the current page.
 *
 * - Desktop localhost → 127.0.0.1:1999
 * - Phone on LAN (Vite at 192.168.x.x:5173) → 192.168.x.x:1999
 * - Frontend on PartyKit (*.partykit.dev) → same host
 * - Frontend on Vercel/Netlify/etc. → MUST set VITE_PARTYKIT_HOST to the
 *   deployed PartyKit host (e.g. word-hunt-br.<user>.partykit.dev)
 */
export function resolvePartyHost(): string {
  const fromEnv = (import.meta.env.VITE_PARTYKIT_HOST as string | undefined)?.trim()
  const usableEnv =
    fromEnv &&
    !fromEnv.includes('127.0.0.1') &&
    fromEnv !== 'localhost' &&
    !fromEnv.startsWith('localhost:')
      ? fromEnv.replace(/^https?:\/\//, '').replace(/\/$/, '')
      : undefined

  if (typeof window === 'undefined') {
    return usableEnv || fromEnv || '127.0.0.1:1999'
  }

  const { hostname, host } = window.location
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1'
  const isPartykitHost =
    hostname.endsWith('.partykit.dev') || hostname.endsWith('.partykit.se')

  // App is served by PartyKit itself → WebSocket on same origin
  if (isPartykitHost) {
    return usableEnv || host
  }

  // Separate static host (Vercel, etc.) → PartyKit backend from env
  if (usableEnv) {
    return usableEnv
  }

  // Local vite on this machine
  if (isLocalHost) {
    return fromEnv || '127.0.0.1:1999'
  }

  // Dev: phone hitting Vite via LAN IP
  if (!import.meta.env.PROD) {
    return `${hostname}:1999`
  }

  // Production static host with no PartyKit env — cannot use vercel.app as WS host
  return ''
}

export function partyHostMissingMessage(): string {
  return 'Missing VITE_PARTYKIT_HOST. Deploy PartyKit (npx partykit deploy), set VITE_PARTYKIT_HOST to word-hunt-br.<you>.partykit.dev in Vercel, then redeploy the frontend.'
}
