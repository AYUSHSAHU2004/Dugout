import { useEffect, useState } from 'react'
import type { Session } from './types'

const STORAGE_KEY = 'dugout.session'

/** Reads the expiry time from the token, in ms. The server checks the token itself, this is only for the UI. */
function expiresAt(token: string): number {
  const payload = token.split('.')[1].replaceAll('-', '+').replaceAll('_', '/')
  return JSON.parse(atob(payload)).exp * 1000
}

function readSaved(): Session | null {
  try {
    const session = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    expiresAt(session.token) // Fails if the saved value is damaged.
    return session
  } catch {
    return null
  }
}

/** Who is logged in. expired is true after a login ended by itself, so the UI can say why. */
export function useSession() {
  const [session, setSession] = useState(readSaved)
  const [expired, setExpired] = useState(false)

  function logIn(newSession: Session) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newSession))
    setSession(newSession)
    setExpired(false)
  }

  function logOut() {
    localStorage.removeItem(STORAGE_KEY)
    setSession(null)
  }

  /** Called when the token's time is up, and when the server answers 401 to it. */
  function expire() {
    logOut()
    setExpired(true)
  }

  useEffect(() => {
    if (!session) return
    const timer = setTimeout(expire, Math.max(0, expiresAt(session.token) - Date.now()))
    return () => clearTimeout(timer)
  }, [session])

  return { session, expired, logIn, logOut, expire, hideExpired: () => setExpired(false) }
}
