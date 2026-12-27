// Fans that come back by themselves, like the UI does. Use it to check two app instances, and to measure how
// long the match pauses while an instance is stopped, killed or replaced.
//
//   node two-instances.js <url>[,<second url>] [clients=50] [seconds=60]
//   node two-instances.js https://dugout-cricket.duckdns.org 50 60          during a deploy
//   node two-instances.js http://localhost:18081,http://localhost:18082     half of the clients on each instance
//
// 1. Every client must get every ball of demo in order, with no gap and no duplicate, also over a reconnect.
// 2. All clients must get the same balls. Only the commentary may differ, because a live line can replace it.
// 3. At the end, the number of fans must be the number of all clients.
// 4. With two urls: a chat message sent through the first one must reach the clients on both. This makes an
//    account and a message, so after a run against the live site, use scripts/clean-test-data.sh.
//
// The exit code is 1 if any of this fails. The pauses are only printed.

import WebSocket from 'ws'

const [urlsArg, clientsArg = '50', secondsArg = '60'] = process.argv.slice(2)
const clientCount = Number(clientsArg)
const seconds = Number(secondsArg)
if (!urlsArg || !(clientCount >= 1) || !(seconds >= 1)) {
  console.error('Usage: node two-instances.js <url>[,<second url>] [clients=50] [seconds=60]')
  process.exit(1)
}

const urls = urlsArg.split(',')
const clients = Array.from({ length: clientCount }, (_, i) => ({ id: i + 1, url: urls[i % urls.length], failedTries: 0 }))
const balls = new Map() // seq -> the ball as the first client got it, and when that was
const failures = []
let presence = 0 // the newest number of fans that any client was shown
let reconnects = 0
let chatText = null
let chatArrivals = 0
let over = false

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function fail(text) {
  failures.push(text)
  if (failures.length <= 20) console.error('FAIL ' + text)
}

function connect(client) {
  const since = client.lastSeq === undefined ? '' : `&since=${client.lastSeq}`
  client.socket = new WebSocket(`${client.url.replace(/^http/, 'ws')}/ws?matchId=demo${since}`)
  client.socket.on('message', (data) => onMessage(client, JSON.parse(data)))
  client.socket.on('error', () => {}) // "close" always follows.
  client.socket.on('close', () => {
    if (over) return
    // The same waiting times as in the UI (useMatchSocket.ts).
    const wait = Math.min(8000, 500 * 2 ** client.failedTries)
    client.failedTries++
    reconnects++
    setTimeout(() => !over && connect(client), wait + Math.random() * wait * 0.5)
  })
}

function onMessage(client, message) {
  if (message.type === 'hello') {
    client.failedTries = 0
    client.lastSeq ??= message.latestSeq
  } else if (message.type === 'presence') {
    presence = message.count
  } else if (message.type === 'chat' && message.text === chatText) {
    chatArrivals++
  } else if (message.type === 'reset') {
    fail(`client ${client.id}: got a reset`)
  } else if (message.type === 'ball') {
    onBall(client, message)
  }
}

function onBall(client, ball) {
  if (ball.seq !== client.lastSeq + 1) fail(`client ${client.id}: expected ball ${client.lastSeq + 1} but got ${ball.seq}`)
  client.lastSeq = ball.seq
  const now = performance.now()
  if (client.lastBallAt !== undefined) client.longestWait = Math.max(client.longestWait ?? 0, now - client.lastBallAt)
  client.lastBallAt = now

  const content = JSON.stringify({ ...ball, commentary: null })
  if (!balls.has(ball.seq)) balls.set(ball.seq, { content, at: now })
  if (balls.get(ball.seq).content !== content) fail(`client ${client.id}: ball ${ball.seq} is not the same as for others`)
}

async function sendChat() {
  const post = async (path, body, token) => {
    const headers = { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }
    return (await fetch(urls[0] + path, { method: 'POST', headers, body: JSON.stringify(body) })).json()
  }
  const id = `${Date.now()}-1`
  const fan = await post('/api/auth/signup', { email: `two-${id}@example.com`, password: 'two-instances', name: 'Two Test' })
  chatText = `Good over ${id}`
  await post('/api/matches/demo/chat', { text: chatText }, fan.token)
  await sleep(1000)
  console.log(`Chat sent through ${urls[0]}: ${chatArrivals} of ${clientCount} clients got it.`)
  if (chatArrivals !== clientCount) fail('the chat message did not reach every client exactly once')
}

clients.forEach(connect)
await sleep((seconds / 2) * 1000)
if (urls.length === 2) await sendChat()
await sleep((seconds / 2) * 1000)

// Nobody may be left behind. The last ball gets a second to arrive everywhere.
const newest = Math.max(...clients.map((client) => client.lastSeq))
await sleep(1000)
over = true
for (const client of clients) {
  client.socket.terminate()
  if (!(client.lastSeq >= newest)) fail(`client ${client.id}: stopped at ball ${client.lastSeq} of ${newest}`)
}

const sorted = [...balls.entries()].sort((a, b) => a[0] - b[0])
const pauses = sorted.slice(1).map(([seq, ball], i) => ({ seq, ms: Math.round(ball.at - sorted[i][1].at) })).sort((a, b) => b.ms - a.ms)
const waits = clients.map((client) => client.longestWait).sort((a, b) => a - b)
console.log(`Balls ${sorted[0]?.[0]} to ${sorted.at(-1)?.[0]}, ${sorted.length} different ones. Reconnects: ${reconnects}. `
  + `Fans shown at the end: ${presence}`)
// By our own clock and not by ts, because the clock of a server can jump.
console.log('Longest pauses between two balls, as seen by the client that got each one first: '
  + pauses.slice(0, 4).map((pause) => `${pause.ms} ms before ball ${pause.seq}`).join(', '))
console.log(`Longest wait of a client for a ball: half of them up to ${Math.round(waits[Math.floor(waits.length / 2)])} ms, `
  + `all up to ${Math.round(waits.at(-1))} ms`)
if (presence !== clientCount) fail(`the number of fans shown at the end was ${presence}, not ${clientCount}`)

console.log(failures.length === 0 ? 'PASSED' : `FAILED with ${failures.length} problems`)
process.exitCode = failures.length === 0 ? 0 : 1
