import { useEffect, useState } from 'react'

/** Chrome's event that says "this app can be installed". TypeScript does not know it. */
type InstallEvent = Event & { prompt: () => Promise<unknown> }

// The browser may send it before React has drawn the page, so listen from the start.
let saved: InstallEvent | null = null
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault() // No banner by the browser itself. The fan decides when to ask.
  saved = event as InstallEvent
})

/** The function for the install button, or null if the browser does not offer it or the app is installed. */
export function useInstall(): (() => void) | null {
  const [offer, setOffer] = useState(saved)

  useEffect(() => {
    const update = () => setOffer(saved)
    const installed = () => {
      saved = null
      setOffer(null)
    }
    window.addEventListener('beforeinstallprompt', update)
    window.addEventListener('appinstalled', installed)
    return () => {
      window.removeEventListener('beforeinstallprompt', update)
      window.removeEventListener('appinstalled', installed)
    }
  }, [])

  if (offer === null) return null
  return () => {
    offer.prompt()
    // One event can ask only once. After a "no" the browser sends a new one when it wants to.
    saved = null
    setOffer(null)
  }
}
