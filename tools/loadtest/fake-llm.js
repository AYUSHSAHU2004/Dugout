// Plays an OpenAI-compatible provider, so that a load test never uses the quota of a real one.
//
//   node fake-llm.js [port=9099] [delayMs=250]
//
// It allows every message after the delay. Point the app to it with
//   LLM_MODERATION_BASE_URL=http://<this computer>:9099/v1   and any key and model.

import { createServer } from 'node:http'

const [port = '9099', delayMs = '250'] = process.argv.slice(2)
let requests = 0

createServer((request, response) => {
  request.resume()
  requests++
  setTimeout(() => {
    response.setHeader('Content-Type', 'application/json')
    response.end(JSON.stringify({
      choices: [{ message: { content: '{"allow":true,"category":"ok"}' } }],
      usage: { prompt_tokens: 200, completion_tokens: 10 },
    }))
  }, Number(delayMs))
}).listen(Number(port), () => console.log(`Fake LLM on port ${port}, ${delayMs} ms per answer`))

setInterval(() => console.log(`${requests} requests so far`), 15_000)
