// Many users ask questions at the same time. Run it next to loadtest.js to see whether that slows down the live
// feed. It creates real accounts, so after a run against the live site, remove them with scripts/clean-test-data.sh.
//
//   node ask.js <url> [users=20] [seconds=60]
//
// Every user asks one question every 6.2 seconds, just below the limit of 10 a minute. Every fifth question names
// a player, so it needs the LLM. The others are understood by the app's own keyword router.
//
// The exit code is 1 if a request fails, or if a question for the router is not answered.

const [url, usersArg = '20', secondsArg = '60'] = process.argv.slice(2)
const userCount = Number(usersArg)
const seconds = Number(secondsArg)
if (!url || !(userCount >= 1) || !(seconds >= 1)) {
  console.error('Usage: node ask.js <url> [users=20] [seconds=60]')
  process.exit(1)
}

const EVERY_MS = 6200
const FOR_THE_ROUTER = ['What is the score?', 'sabse zyada run kisne banaye', 'What happened in the last 6 balls?', 'Who won?']
const runId = Date.now() // So that every run uses new email addresses.
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const times = []
let answered = 0
let notUnderstood = 0 // Only questions for the LLM may end up here, when its budget is used up.
let failed = 0

async function post(path, body, token) {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = `Bearer ${token}`
  const response = await fetch(url + path, { method: 'POST', headers, body: JSON.stringify(body) })
  return { status: response.status, body: await response.json() }
}

async function askQuestions(player, token, user) {
  await sleep((user * EVERY_MS) / userCount) // Not all in the same moment.
  const end = performance.now() + seconds * 1000
  for (let i = user; performance.now() < end; i++) {
    const forTheLlm = i % 5 === 4
    // The number makes every question new, so that no meaning is remembered from the one before.
    const question = forTheLlm ? `${player} kaisa khel raha hai ${user}-${i}` : FOR_THE_ROUTER[i % 5]
    const start = performance.now()
    const { status, body } = await post('/api/matches/demo/ask', { question }, token)
    times.push(performance.now() - start)
    if (status !== 200 || (!forTheLlm && !body.grounded)) {
      failed++
      console.error(`FAIL user ${user}: status ${status} for "${question}": ${body.answer ?? body.error}`)
    } else if (body.grounded) answered++
    else notUnderstood++
    await sleep(Math.max(0, start + EVERY_MS - performance.now()))
  }
}

const match = await (await fetch(url + '/api/matches/demo')).json()
const player = match.scorecard[0].batting[0].name
const tokens = []
for (let i = 0; i < userCount; i++) {
  const account = { email: `ask-${runId}-${i}@example.com`, password: `load-test-${runId}`, name: `Load ${i}` }
  const { status, body } = await post('/api/auth/signup', account)
  if (status !== 201) throw new Error(`signup: status ${status}`)
  tokens.push(body.token)
}
console.log(`${userCount} users are signed up and start to ask.`)
await Promise.all(tokens.map((token, user) => askQuestions(player, token, user)))

times.sort((a, b) => a - b)
console.log(`${times.length} questions: ${answered} answered, ${notUnderstood} not understood (LLM budget), ${failed} failed`)
console.log(`Time for an answer: median ${Math.round(times[Math.floor(times.length / 2)])} ms, `
  + `p95 ${Math.round(times[Math.ceil(times.length * 0.95) - 1])} ms, slowest ${Math.round(times.at(-1))} ms`)
console.log(failed === 0 ? 'PASSED' : 'FAILED')
process.exitCode = failed === 0 ? 0 : 1
