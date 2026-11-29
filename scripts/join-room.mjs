import PartySocket from 'partysocket'

const room = process.argv[2] || 'TEST'
const name = process.argv[3] || 'Bob'
const host = '127.0.0.1:1999'

const socket = new PartySocket({ host, room })
socket.addEventListener('open', () => {
  socket.send(JSON.stringify({ type: 'JOIN', name }))
  console.log('joined', room, 'as', name)
})
socket.addEventListener('message', (e) => {
  const msg = JSON.parse(e.data)
  if (msg.type === 'STATE_UPDATE') {
    console.log(
      'phase',
      msg.state.phase,
      'players',
      msg.state.players.map((p) => p.name).join(','),
    )
  }
})
socket.addEventListener('error', (e) => {
  console.error('error', e)
  process.exit(1)
})

// Keep alive so guest stays in lobby/match
setInterval(() => {}, 1000)
