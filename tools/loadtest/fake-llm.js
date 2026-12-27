// Plays an OpenAI-compatible provider, so that a load test never uses the quota of a real one.
//
//   node fake-llm.js [port=9099] [delayMs=250]
//
// It allows every chat message, writes a simple but correct commentary line and innings summary, and
// understands only questions about the first player of the match. Point the app to it with
//   LLM_MODERATION_BASE_URL=http://<this computer>:9099/v1   and any key and model,
// and the same with LLM_COMMENTARY_BASE_URL, LLM_ASK_BASE_URL and LLM_SUMMARY_BASE_URL.

import { createServer } from 'node:http'

const [port = '9099', delayMs = '250'] = process.argv.slice(2)
let requests = 0

/** The app sends the ball as JSON for commentary, {"question":..} for ask, and {"message":".."} for moderation. */
function answerTo(body) {
  const data = JSON.parse(JSON.parse(body).messages[1].content)
  if (data.question) {
    const player = data.question.includes(data.players[0]) ? data.players[0] : null
    return { intent: player ? 'BATTER_STATS' : 'UNSUPPORTED', player, team: null, innings: null, over: null }
  }
  if (data.highlights) return Object.fromEntries(data.highlights.map((one) => [one.kind, one.plain.replace(/.$/, '!')]))
  if (data.type !== 'ball') return { allow: true, category: 'ok' }
  if (data.wicket) return { line: `${data.wicket.playerOut} is ${data.wicket.kind.replace('_', ' ')}!` }
  return { line: `${data.batter} hits a huge six${data.legal ? '' : ' off a no-ball'}!` }
}

createServer(async (request, response) => {
  let body = ''
  for await (const chunk of request) body += chunk
  requests++
  setTimeout(() => {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      choices: [{ message: { content: JSON.stringify(answerTo(body)) } }],
      usage: { prompt_tokens: 200, completion_tokens: 10 },
    }))
  }, Number(delayMs))
}).listen(Number(port), () => console.log(`Fake LLM on port ${port}, ${delayMs} ms per answer`))

setInterval(() => console.log(`${requests} requests so far`), 15_000)
