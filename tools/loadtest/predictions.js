// Many users predict the same over in the same moment. Run it next to loadtest.js to see whether that
// slows down the live feed. It creates real accounts, so after a run against the live site, remove them with scripts/clean-test-data.sh.
//
//   node predictions.js <url> [users=50] [rounds=3]
//
// Every round takes one over of demo. All users predict it at once, each of them twice.
// Exactly one of the two must be saved (201), and the other must be refused (409).
//
// The exit code is 1 if anything else happens.

const [url, usersArg = '50', roundsArg = '3'] = process.argv.slice(2)
const userCount = Number(usersArg)
const rounds = Number(roundsArg)
if (!url || !(userCount >= 1) || !(rounds >= 1)) {
  console.error('Usage: node predictions.js <url> [users=50] [rounds=3]')
  process.exit(1)
}

const BUCKETS = ['0-5', '6-10', '11+']
const runId = Date.now() // So that every run uses new email addresses.
const times = []
let failed = 0

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

async function nextPrediction() {
  const response = await fetch(url + '/api/matches/demo')
  return (await response.json()).match.nextPrediction
}

/** Right after an over has started there is most time left to predict the one after it. */
async function waitForNewOver() {
  const before = JSON.stringify(await nextPrediction())
  while (true) {
    await sleep(500)
    const next = await nextPrediction()
    if (JSON.stringify(next) !== before) return next
  }
}

async function predict(token, over, bucket) {
  const start = performance.now()
  const { status } = await post('/api/matches/demo/predictions', { innings: over.innings, over: over.over, bucket }, token)
  times.push(performance.now() - start)
  return status
}

const tokens = []
for (let i = 0; i < userCount; i++) {
  const account = { email: `predict-${runId}-${i}@example.com`, password: `load-test-${runId}`, name: `Load ${i}` }
  const { status, body } = await post('/api/auth/signup', account)
  if (status !== 201) throw new Error(`signup: status ${status}`)
  tokens.push(body.token)
}
console.log(`${userCount} users are signed up.`)

for (let round = 1; round <= rounds; round++) {
  const over = await waitForNewOver()
  const pairs = await Promise.all(tokens.map((token, i) => {
    const bucket = BUCKETS[i % 3]
    return Promise.all([predict(token, over, bucket), predict(token, over, bucket)])
  }))
  const good = pairs.filter((pair) => pair.sort().join() === '201,409').length
  failed += userCount - good
  console.log(`Run ${over.run}, innings ${over.innings}, over ${over.over}: ${good} of ${userCount} users have exactly one prediction.`)
}

times.sort((a, b) => a - b)
console.log(`${times.length} requests: median ${Math.round(times[Math.floor(times.length / 2)])} ms, slowest ${Math.round(times.at(-1))} ms`)
console.log(failed === 0 ? 'PASSED' : `FAILED: ${failed} users`)
process.exitCode = failed === 0 ? 0 : 1
