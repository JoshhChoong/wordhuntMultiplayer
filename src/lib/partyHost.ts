/**
 * Resolve the PartyServer / PartySocket host for the current page.
 *
 * - Desktop localhost → 127.0.0.1:8787 (wrangler dev)
 * - Phone on LAN (Vite at 192.168.x.x:5173) → 192.168.x.x:8787
 * - Frontend on *.workers.dev / *.partykit.dev → same host
 * - Frontend on Vercel/Netlify → MUST set VITE_PARTYKIT_HOST to your
 *   deployed Worker host (e.g. word-hunt-br.<subdomain>.workers.dev)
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
    return usableEnv || fromEnv || '127.0.0.1:8787'
  }

  const { hostname, host } = window.location
  const isLocalHost = hostname === 'localhost' || hostname === '127.0.0.1'
  const isPartyHost =
    hostname.endsWith('.partykit.dev') ||
    hostname.endsWith('.partykit.se') ||
    hostname.endsWith('.workers.dev')

  // App is served by the Worker itself → WebSocket on same origin
  if (isPartyHost) {
    return usableEnv || host
  }

  // Separate static host (Vercel, etc.) → Worker backend from env
  if (usableEnv) {
    return usableEnv
  }

  // Local vite on this machine
  if (isLocalHost) {
    return fromEnv || '127.0.0.1:8787'
  }

  // Dev: phone hitting Vite via LAN IP
  if (!import.meta.env.PROD) {
    return `${hostname}:8787`
  }

  // Production static host with no Worker env
  return ''
}

export function partyHostMissingMessage(): string {
  return 'Missing VITE_PARTYKIT_HOST. Run `npx wrangler deploy`, set VITE_PARTYKIT_HOST in Vercel to your *.workers.dev host, then redeploy the frontend.'
}
