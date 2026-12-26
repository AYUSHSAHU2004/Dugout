// Checks the live feed with many fans at once.
//
//   npm ci
//   node loadtest.js <url> <matchId> [clients=50] [seconds=60]
//   node loadtest.js http://localhost:8080 demo 50 60
//
// 1. Every client must get every ball, in order, with no gap and no duplicate.
// 2. Then 10 random clients lose their connection for 15 seconds. After they reconnect with
//    since=<last seq> they must get every ball they missed, before any live ball.
// 3. No live ball may take longer than 1000 ms from its ts to its arrival here.
// 4. No client may wait longer than 3000 ms between two live balls. So use it on demo, not on sandbox.
//
// The exit code is 1 if anything fails.

import WebSocket from 'ws'

const MAX_DELAY_MS = 1000
const MAX_GAP_MS = 3000
const OFFLINE_CLIENTS = 10
const OFFLINE_SECONDS = 15
const WATCH_AFTER_RECONNECT_SECONDS = 10

const [url, matchId, clientsArg = '50', secondsArg = '60'] = process.argv.slice(2)
const clientCount = Number(clientsArg)
const seconds = Number(secondsArg)
if (!url || !matchId || !(clientCount >= 1) || !(seconds >= 1)) {
  console.error('Usage: node loadtest.js <url> <matchId> [clients=50] [seconds=60]')
  process.exit(1)
}

const clients = Array.from({ length: clientCount }, (_, i) => ({ id: i + 1 }))
const failures = []
const delays = []
let clockOffset = 0 // server clock minus our clock, in ms
let largestGap = 0 // longest wait of any client between two live balls, in ms

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function fail(text) {
  failures.push(text)
  if (failures.length <= 20) console.error('FAIL ' + text)
}

/**
 * The HTTP Date header has whole seconds only, so one answer says little: the server's time was
 * somewhere between Date and Date + 1 s, at some moment between sending and receiving. Asking again
 * and again for 2.5 seconds catches the moment when the second changes, which narrows it down.
 * Returns the offset (server clock minus ours) and how far off it can be, both in ms.
 */
async function measureClockOffset() {
  let lowest = -Infinity
  let highest = Infinity
  const end = Date.now() + 2500
  while (Date.now() < end) {
    const sent = Date.now()
    const response = await fetch(url + '/api/health')
    const received = Date.now()
    await response.text()
    const date = Date.parse(response.headers.get('date'))
    lowest = Math.max(lowest, date - received)
    highest = Math.min(highest, date + 1000 - sent)
  }
  // If a clock is running slow or fast, lowest ends up a little above highest. abs() covers that too.
  return { offset: Math.round((lowest + highest) / 2), accuracy: Math.ceil(Math.abs(highest - lowest) / 2) + 1 }
}

/** Connects and waits for hello. Without since, the client starts at the latest ball. */
function connect(client, since) {
  return new Promise((resolve, reject) => {
    const query = `matchId=${matchId}` + (since === undefined ? '' : `&since=${since}`)
    const socket = new WebSocket(`${url.replace(/^http/, 'ws')}/ws?${query}`)
    client.socket = socket
    client.latestAtConnect = null
    client.missedBalls = 0
    client.lastSeq = since
    client.lastLiveAt = null

    socket.on('message', (data) => {
      const now = Date.now()
      const message = JSON.parse(data)
      if (client.latestAtConnect === null) {
        if (message.type !== 'hello') fail(`client ${client.id}: first message is ${message.type}, not hello`)
        client.latestAtConnect = message.latestSeq
        client.lastSeq ??= message.latestSeq
        resolve()
      } else if (message.type === 'ball') {
        onBall(client, message, now)
      } else if (message.type === 'reset') {
        fail(`client ${client.id}: got a reset`)
      }
    })
    socket.on('error', (error) => reject(new Error(`client ${client.id}: ${error.message || error.code}`)))
    socket.on('close', (code) => {
      // A client that we take offline ourselves has socket = null by now.
      if (client.socket === socket) fail(`client ${client.id}: closed by the server with code ${code}`)
      reject(new Error(`client ${client.id}: closed before hello`))
    })
  })
}

function onBall(client, ball, now) {
  if (ball.seq !== client.lastSeq + 1) {
    fail(`client ${client.id}: expected ball ${client.lastSeq + 1} but got ${ball.seq}`)
  }
  client.lastSeq = ball.seq
  if (ball.seq <= client.latestAtConnect) {
    client.missedBalls++ // From before this connection, so its delay means nothing.
  } else {
    delays.push(now + clockOffset - Date.parse(ball.ts))
    // performance.now() never jumps, unlike the normal clock.
    const liveAt = performance.now()
    if (client.lastLiveAt !== null) largestGap = Math.max(largestGap, liveAt - client.lastLiveAt)
    client.lastLiveAt = liveAt
  }
}

function disconnect(client) {
  const socket = client.socket
  client.socket = null
  socket?.terminate()
}

function pickRandom(list, count) {
  const rest = [...list]
  const picked = []
  while (picked.length < count && rest.length > 0) {
    picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1))
  }
  return picked
}

/** Catches a last ball that is missing everywhere, which the order check alone cannot see. */
async function checkNobodyIsBehind() {
  const since = Math.max(...clients.map((client) => client.lastSeq)) - 1
  const response = await fetch(`${url}/api/matches/${matchId}/balls?since=${since}`)
  const { latestSeq } = await response.json()
  await sleep(MAX_DELAY_MS)
  for (const client of clients) {
    if (client.lastSeq < latestSeq) fail(`client ${client.id}: stopped at ball ${client.lastSeq} of ${latestSeq}`)
  }
}

function percentile(sorted, percent) {
  return sorted[Math.ceil((percent / 100) * sorted.length) - 1]
}

async function run() {
  const clock = await measureClockOffset()
  // An offset smaller than the accuracy could just as well be 0, so correcting it would only add an error.
  if (Math.abs(clock.offset) > clock.accuracy) clockOffset = clock.offset
  console.log(`Clock: the server is ${clock.offset} ms ahead, +/- ${clock.accuracy} ms. Delays are corrected by ${clockOffset} ms.`)
  console.log('       Limit: this is the clock of the web server or its proxy, but ts comes from the database clock.')

  // 50 at a time, so that this tests the feed and not how fast the network can open connections.
  for (let i = 0; i < clients.length; i += 50) {
    await Promise.all(clients.slice(i, i + 50).map((client) => connect(client)))
  }
  console.log(`${clientCount} clients are connected. Watching for ${seconds} s.`)
  await sleep(seconds * 1000)

  const offline = pickRandom(clients, OFFLINE_CLIENTS)
  offline.forEach(disconnect)
  console.log(`${offline.length} clients are offline for ${OFFLINE_SECONDS} s.`)
  await sleep(OFFLINE_SECONDS * 1000)

  await Promise.all(offline.map(async (client) => {
    client.since = client.lastSeq
    await connect(client, client.since)
  }))
  await sleep(WATCH_AFTER_RECONNECT_SECONDS * 1000)
  for (const client of offline) {
    const missed = client.latestAtConnect - client.since
    if (missed === 0) fail(`client ${client.id}: no ball was bowled while it was offline, so this proves nothing`)
    if (client.missedBalls !== missed) fail(`client ${client.id}: got ${client.missedBalls} of ${missed} missed balls`)
    if (client.lastSeq <= client.latestAtConnect) fail(`client ${client.id}: got no live ball after the reconnect`)
  }
  console.log(`Missed balls per client that came back: ${offline.map((client) => client.missedBalls).join(', ')}`)

  await checkNobodyIsBehind()
  clients.forEach(disconnect)

  const clockAfter = await measureClockOffset()
  console.log(`Clock at the end: the server is ${clockAfter.offset} ms ahead, +/- ${clockAfter.accuracy} ms. `
    + 'If this differs from the start, the delays below are wrong by up to that much.')

  delays.sort((a, b) => a - b)
  if (delays.length === 0) {
    fail('no live ball arrived')
    return
  }
  const max = delays.at(-1)
  console.log(`Delay of ${delays.length} live balls: p50 ${percentile(delays, 50)} ms, p95 ${percentile(delays, 95)} ms, `
    + `max ${max} ms (lowest ${delays[0]} ms)`)
  console.log(`Largest gap between two live balls, as seen by a client: ${Math.round(largestGap)} ms`)
  if (largestGap > MAX_GAP_MS) fail(`a client waited ${Math.round(largestGap)} ms for a ball, more than ${MAX_GAP_MS} ms`)
  if (max > MAX_DELAY_MS) fail(`the slowest ball took ${max} ms, more than ${MAX_DELAY_MS} ms`)
}

try {
  await run()
} catch (error) {
  fail(error.message)
  clients.forEach(disconnect)
}
console.log(failures.length === 0 ? 'PASSED' : `FAILED with ${failures.length} problems`)
// Not process.exit(), which can crash Node on Windows right after a fetch and change the exit code.
process.exitCode = failures.length === 0 ? 0 : 1
