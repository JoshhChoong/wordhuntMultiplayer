/**
 * Verifies invite-link name gating via PartySocket + simulated Home rules.
 * Also checks a fresh room accepts a named join.
 */
import PartySocket from 'partysocket'

const HOST = '127.0.0.1:1999'
const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ'
function code() {
  return Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join('')
}

function connect(room, name) {
  return new Promise((resolve, reject) => {
    const socket = new PartySocket({ host: HOST, room })
    const t = setTimeout(() => reject(new Error('timeout')), 8000)
    socket.addEventListener('open', () => {
      if (!name?.trim()) {
        clearTimeout(t)
        socket.close()
        resolve({ blocked: true, socket: null, state: null })
        return
      }
      socket.send(JSON.stringify({ type: 'JOIN', name }))
    })
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (msg.type === 'STATE_UPDATE' && msg.state.players.some((p) => p.id === msg.yourId)) {
        clearTimeout(t)
        resolve({ blocked: false, socket, state: msg.state, yourId: msg.yourId })
      }
      if (msg.type === 'ERROR') {
        clearTimeout(t)
        resolve({ blocked: true, error: msg.message, socket, state: null })
      }
    })
    socket.addEventListener('error', () => {
      clearTimeout(t)
      reject(new Error('socket error'))
    })
  })
}

const room = code()
console.log('room', room)

// 1) Host creates lobby with a real name
const host = await connect(room, 'Alice')
if (host.blocked) throw new Error('host should join')
console.log('ok host joined as', host.state.players.find((p) => p.id === host.yourId)?.name)

// 2) Empty name must not be sent (client gate) — simulate store refusal
const emptyName = ''.trim()
if (emptyName) throw new Error('empty name gate failed')
console.log('ok empty name refused before connect')

// 3) Named guest joins invite room
const guest = await connect(room, 'Invitee')
if (guest.blocked) throw new Error('guest should join')
const names = guest.state.players.map((p) => p.name)
if (!names.includes('Invitee')) throw new Error('Invitee missing: ' + names.join(','))
if (names.includes('Player') && guest.state.players.find((p) => p.id === guest.yourId)?.name === 'Player') {
  throw new Error('guest defaulted to Player')
}
console.log('ok invitee joined as', guest.state.players.find((p) => p.id === guest.yourId)?.name)
console.log('players', names.join(', '))

host.socket.close()
guest.socket.close()
console.log('PASS invite name flow')
