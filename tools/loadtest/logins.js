// Many users sign up and then log in. Run it next to loadtest.js to see whether logins slow down the live feed.
// It creates real accounts, so after a run against the live site, remove them with scripts/clean-test-data.sh.
//
//   node logins.js <url> [users=50] [spreadSeconds=0]
//
// With spreadSeconds=0 all users start in the same moment, which is the worst case, because checking a
// password is slow on purpose. With 60, they start evenly over one minute.
//
// The exit code is 1 if any signup or login fails.

const [url, usersArg = '50', spreadArg = '0'] = process.argv.slice(2)
const userCount = Number(usersArg)
const spreadMs = Number(spreadArg) * 1000
if (!url || !(userCount >= 1) || !(spreadMs >= 0)) {
  console.error('Usage: node logins.js <url> [users=50] [spreadSeconds=0]')
  process.exit(1)
}

const runId = Date.now() // So that every run uses new email addresses.
const signupTimes = []
const loginTimes = []
let failed = 0

async function post(path, body, expectedStatus, times) {
  const start = performance.now()
  try {
    const response = await fetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    await response.text()
    if (response.status !== expectedStatus) throw new Error(`status ${response.status}`)
    times.push(performance.now() - start)
  } catch (error) {
    failed++
    console.error(`FAIL ${path}: ${error.message}`)
  }
}

async function oneUser(number) {
  await new Promise((resolve) => setTimeout(resolve, (number * spreadMs) / userCount))
  const email = `load-${runId}-${number}@example.com`
  const password = `load-test-${runId}`
  await post('/api/auth/signup', { email, password, name: `Load ${number}` }, 201, signupTimes)
  await post('/api/auth/login', { email, password }, 200, loginTimes)
}

function summary(times) {
  times.sort((a, b) => a - b)
  if (times.length === 0) return 'none worked'
  return `${times.length} ok, median ${Math.round(times[Math.floor(times.length / 2)])} ms, slowest ${Math.round(times.at(-1))} ms`
}

await Promise.all(Array.from({ length: userCount }, (_, number) => oneUser(number)))
console.log(`Signups: ${summary(signupTimes)}`)
console.log(`Logins:  ${summary(loginTimes)}`)
console.log(failed === 0 ? 'PASSED' : `FAILED: ${failed} requests`)
process.exitCode = failed === 0 ? 0 : 1
