import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'

const APP = 'http://localhost:8080'

/**
 * Stands in front of the running app and can "deploy" a new version: from then on, the page and the service worker
 * name another script file, as after a real change of the UI. The WebSocket does not go through it.
 */
export async function startDeployServer() {
  let deployed = false
  let scriptName = ''

  const server = createServer(async (request, response) => {
    try {
      const path = request.url!.replace('index-NEW.js', scriptName)
      const answer = await fetch(APP + path)
      let body = Buffer.from(await answer.arrayBuffer())
      if (['/', '/index.html', '/sw.js'].includes(path)) {
        scriptName = body.toString().match(/index-[\w-]+\.js/)![0]
        if (deployed) {
          const text = body.toString().replaceAll(scriptName, 'index-NEW.js')
          body = Buffer.from(text.replace(/VERSION = '\w+'/, "VERSION = 'new'"))
        }
      }
      response.writeHead(answer.status, {
        'Content-Type': answer.headers.get('Content-Type') ?? '',
        'Cache-Control': answer.headers.get('Cache-Control') ?? '',
      })
      response.end(body)
    } catch {
      response.writeHead(502).end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, 'localhost', resolve))

  return {
    url: `http://localhost:${(server.address() as AddressInfo).port}/`,
    deploy: () => {
      deployed = true
    },
    stop: () => {
      server.closeAllConnections()
      server.close()
    },
  }
}
