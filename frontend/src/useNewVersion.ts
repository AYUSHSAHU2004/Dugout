import { useEffect, useState } from 'react'

const CHECK_EVERY_MS = 5 * 60_000

// The script and the style of the version that this page runs, for example "/assets/index-BhfT6Smb.js".
// Their names contain a hash, so another version has other names. In development there are none.
const myFiles = [...document.querySelectorAll('script[src^="/assets/"], link[href^="/assets/"]')].map(
  (element) => element.getAttribute('src') ?? element.getAttribute('href')!,
)

/** Asks the server for the newest index.html. The service worker leaves this request alone. */
async function isOutdated(): Promise<boolean> {
  try {
    const answer = await fetch('/', { cache: 'no-store' })
    if (!answer.ok) return false
    const html = await answer.text()
    return myFiles.some((file) => !html.includes(file))
  } catch {
    return false // Offline. The next check will tell.
  }
}

/**
 * True once the server has a newer version than this page. It is not tied to the service worker,
 * so it also works in a browser without one.
 */
export function useNewVersion(): boolean {
  const [outdated, setOutdated] = useState(false)

  useEffect(() => {
    if (outdated) return
    async function check() {
      if (document.visibilityState === 'visible' && (await isOutdated())) setOutdated(true)
    }
    const timer = setInterval(check, CHECK_EVERY_MS)
    // An installed app can stay in the background for days and then come back without loading the page again.
    document.addEventListener('visibilitychange', check)
    window.addEventListener('online', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('online', check)
    }
  }, [outdated])

  return outdated
}
