// The service worker. The build puts two lines above this file (see vite.config.ts):
// VERSION, which changes with every change of the UI, and FILES, the paths of all files of the UI.
//
// It only keeps the files of the UI, so that the app opens without a network. It never touches /api or /ws,
// and nothing is ever added to the cache after the install. So it cannot show an old score as a new one.

const CACHE = `dugout-${VERSION}`
const MAX_WAIT_MS = 3000

self.addEventListener('install', (event) => {
  // If one file fails, the whole install fails, and the browser tries again later.
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)))
  // Do not wait until all pages of the old version are closed. An open page has loaded its files already.
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(deleteOldCaches())
})

async function deleteOldCaches() {
  const names = await caches.keys()
  await Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name)))
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname } = new URL(request.url)
  // Without respondWith, the browser does what it would do without a service worker.
  if (request.method !== 'GET' || origin !== location.origin) return
  if (pathname.startsWith('/api') || pathname.startsWith('/ws')) return

  if (request.mode === 'navigate') event.respondWith(openPage(request))
  else if (FILES.includes(pathname)) event.respondWith(loadFile(request))
})

/** Opens a page. The network comes first, so a new version is there with the next reload. */
async function openPage(request) {
  const saved = await caches.match('/index.html')
  if (!saved) return fetch(request)
  try {
    const tooSlow = new Promise((_, reject) => setTimeout(reject, MAX_WAIT_MS))
    const answer = await Promise.race([fetch(request), tooSlow])
    // Above 500 the server is down or starting. Any other answer is meant for the fan.
    return answer.status < 500 ? answer : saved
  } catch {
    return saved
  }
}

/** The cache comes first here. The names in /assets contain a hash, so the same name is the same file. */
async function loadFile(request) {
  // The server sends "Vary" headers, which are about other origins and compression. They do not matter here.
  const saved = await caches.match(request, { ignoreVary: true })
  return saved ?? fetch(request)
}
