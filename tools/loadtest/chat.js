// Many users chat at the same time. Run it next to loadtest.js to see whether chat slows down the live feed.
// It creates real accounts and messages, so after a run against the live site, remove them with scripts/clean-test-data.sh.
//
//   node chat.js <url> [users=20] [seconds=60]
//
// Every user sends one message every 2.2 seconds, just below the limit of 5 in 10 seconds. A listener on the
// WebSocket must get every message once, and a listener on the other match must get none.
//
// The exit code is 1 if a message is refused, lost or repeated.

import WebSocket from 'ws'

const [url, usersArg = '20', secondsArg = '60'] = process.argv.slice(2)
const userCount = Number(usersArg)
const seconds = Number(secondsArg)
if (!url || !(userCount >= 1) || !(seconds >= 1)) {
  console.error('Usage: node chat.js <url> [users=20] [seconds=60]')
  process.exit(1)
}

const EVERY_MS = 2200
const LINES = ['What a shot', 'Good over', 'Need a wicket here', 'Kya shot maara', 'Lovely line and length', 'Run rate is climbing']
const runId = Date.now() // So that every run uses new email addresses.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const sentAt = new Map() // text -> when it was sent
const accepted = []
const times = []
const delays = []
const received = new Map() // text -> how often it arrived
let onOtherMatch = 0
let failed = 0

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

function listen(matchId, onChat) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?matchId=${matchId}`)
    socket.on('message', (data) => {
      const message = JSON.parse(data)
      if (message.type === 'hello') resolve(socket)
      if (message.type === 'chat') onChat(message)
    })
    socket.on('error', reject)
  })
}

async function talk(token, user) {
  await sleep((user * EVERY_MS) / userCount) // Not all in the same moment.
  const end = performance.now() + seconds * 1000
  for (let i = 0; performance.now() < end; i++) {
    const text = `${LINES[(user + i) % LINES.length]} ${user}-${i}-${runId}`
    const start = performance.now()
    sentAt.set(text, start)
    const { status, body } = await post('/api/matches/demo/chat', { text }, token)
    times.push(performance.now() - start)
    if (status === 201) accepted.push(text)
    else {
      failed++
      console.error(`FAIL user ${user}: status ${status} ${body.error}`)
    }
    await sleep(Math.max(0, start + EVERY_MS - performance.now()))
  }
}

const tokens = []
for (let i = 0; i < userCount; i++) {
  const account = { email: `chat-${runId}-${i}@example.com`, password: `load-test-${runId}`, name: `Load ${i}` }
  const { status, body } = await post('/api/auth/signup', account)
  if (status !== 201) throw new Error(`signup: status ${status}`)
  tokens.push(body.token)
}
console.log(`${userCount} users are signed up and start to chat.`)

const listeners = [
  await listen('demo', ({ text }) => {
    if (!sentAt.has(text)) return // Somebody else is chatting too.
    received.set(text, (received.get(text) ?? 0) + 1)
    delays.push(performance.now() - sentAt.get(text))
  }),
  await listen('sandbox', ({ text }) => {
    if (sentAt.has(text)) onOtherMatch++
  }),
]
await Promise.all(tokens.map(talk))
await sleep(1000)
listeners.forEach((socket) => socket.close())

const notOnce = accepted.filter((text) => received.get(text) !== 1).length
const summary = (list) => {
  list.sort((a, b) => a - b)
  return `median ${Math.round(list[Math.floor(list.length / 2)])} ms, slowest ${Math.round(list.at(-1))} ms`
}
console.log(`${accepted.length} of ${times.length} messages accepted: ${summary(times)}`)
console.log(`From sending to arriving over the WebSocket: ${summary(delays)}`)
console.log(`Lost or repeated: ${notOnce}. Seen on the other match: ${onOtherMatch}.`)
const good = failed === 0 && notOnce === 0 && onOtherMatch === 0
console.log(good ? 'PASSED' : 'FAILED')
process.exitCode = good ? 0 : 1
