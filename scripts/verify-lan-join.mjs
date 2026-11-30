/**
 * Simulates a phone on LAN: page host 192.168.1.71:5173 must talk to :1999 on that IP,
 * never 127.0.0.1. Then joins a real PartyKit room through the machine's LAN address.
 */
import os from 'os'
import PartySocket from 'partysocket'

function lanIPv4() {
  const nets = os.networkInterfaces()
  for (const entries of Object.values(nets)) {
    for (const net of entries ?? []) {
      if (net.family === 'IPv4' && !net.internal) return net.address
    }
  }
  return null
}

function resolvePartyHost(pageHostname, envHost, prod = false) {
  const fromEnv = envHost?.trim()
  const isLocalHost = pageHostname === 'localhost' || pageHostname === '127.0.0.1'
  const isPartykitHost =
    pageHostname.endsWith('.partykit.dev') ||
    pageHostname.endsWith('.partykit.se') ||
    pageHostname.includes('partykit')

  if (isPartykitHost || prod) {
    if (fromEnv && !fromEnv.includes('127.0.0.1') && !fromEnv.includes('localhost')) {
      return fromEnv
    }
    return pageHostname
  }
  if (isLocalHost) return fromEnv || '127.0.0.1:1999'
  if (fromEnv && !fromEnv.includes('127.0.0.1') && !fromEnv.includes('localhost')) {
    return fromEnv
  }
  return `${pageHostname}:1999`
}

// Unit-style assertions (mirror partyHost.ts)
const cases = [
  ['192.168.1.71', '127.0.0.1:1999', false, '192.168.1.71:1999'],
  ['127.0.0.1', '127.0.0.1:1999', false, '127.0.0.1:1999'],
  ['word-hunt-br.x.partykit.dev', '127.0.0.1:1999', true, 'word-hunt-br.x.partykit.dev'],
]
for (const [host, env, prod, want] of cases) {
  const got = resolvePartyHost(host, env, prod)
  if (got !== want) throw new Error(`resolve ${host} => ${got}, want ${want}`)
}
console.log('ok host resolution cases')

const lan = lanIPv4()
if (!lan) {
  console.log('SKIP live LAN join (no LAN IPv4)')
  process.exit(0)
}

const partyHost = `${lan}:1999`
const room = 'LANX'
console.log('trying PartyKit via', partyHost)

const hostSock = await new Promise((resolve, reject) => {
  const s = new PartySocket({ host: partyHost, room })
  const t = setTimeout(() => reject(new Error('host timeout via LAN IP')), 8000)
  s.addEventListener('open', () => {
    s.send(JSON.stringify({ type: 'JOIN', name: 'LanHost' }))
  })
  s.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.type === 'STATE_UPDATE' && m.state.players.some((p) => p.id === m.yourId)) {
      clearTimeout(t)
      resolve({ s, m })
    }
  })
  s.addEventListener('error', () => {
    clearTimeout(t)
    reject(new Error('host socket error via ' + partyHost))
  })
})

const guestSock = await new Promise((resolve, reject) => {
  const s = new PartySocket({ host: partyHost, room })
  const t = setTimeout(() => reject(new Error('guest timeout via LAN IP')), 8000)
  s.addEventListener('open', () => {
    s.send(JSON.stringify({ type: 'JOIN', name: 'LanPhone' }))
  })
  s.addEventListener('message', (e) => {
    const m = JSON.parse(e.data)
    if (m.type === 'STATE_UPDATE' && m.state.players.some((p) => p.name === 'LanPhone')) {
      clearTimeout(t)
      resolve({ s, m })
    }
  })
  s.addEventListener('error', () => {
    clearTimeout(t)
    reject(new Error('guest socket error via ' + partyHost))
  })
})

const names = guestSock.m.state.players.map((p) => p.name)
if (!names.includes('LanHost') || !names.includes('LanPhone')) {
  throw new Error('missing players: ' + names.join(','))
}
console.log('ok LAN join via', partyHost, '→', names.join(', '))
hostSock.s.close()
guestSock.s.close()
console.log('PASS phone/LAN join path')
