import PartySocket from 'partysocket'

const host = '127.0.0.1:1999'
const room = 'TEST'

function connect(name) {
  return new Promise((resolve, reject) => {
    const socket = new PartySocket({ host, room })
    const timer = setTimeout(() => reject(new Error('timeout ' + name)), 60000)
    socket.addEventListener('open', () => {
      socket.send(JSON.stringify({ type: 'JOIN', name }))
    })
    socket.addEventListener('message', (e) => {
      const msg = JSON.parse(e.data)
      if (msg.type === 'STATE_UPDATE' && msg.state.players.some((p) => p.name === name)) {
        clearTimeout(timer)
        resolve({ socket, msg })
      }
    })
    socket.addEventListener('error', reject)
  })
}

const a = await connect('Host')
const b = await connect('Guest')
console.log('joined', a.msg.state.players.map((p) => p.name))

const startPromise = new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error('start timeout')), 90000)
  a.socket.addEventListener('message', (e) => {
    const msg = JSON.parse(e.data)
    if (msg.type === 'STATE_UPDATE' && msg.state.phase === 'playing' && msg.state.board) {
      clearTimeout(timer)
      resolve(msg.state)
    }
  })
})

a.socket.send(JSON.stringify({ type: 'START_MATCH' }))
console.log('started countdown… waiting for board (trie warm-up may take a bit)')
const state = await startPromise
console.log('wave', state.wave, 'board row0', state.board[0].join(' '))
console.log('players', state.players.length)
a.socket.close()
b.socket.close()
process.exit(0)
