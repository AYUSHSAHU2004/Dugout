import { useEffect } from 'react'
import AuthPage from './auth/AuthPage'
import MatchPage from './live/MatchPage'
import { Link, navigate, usePath } from './router'
import { useSession } from './session'
import type { User } from './types'
import { useInstall } from './useInstall'
import { useNewVersion } from './useNewVersion'

export default function App() {
  const path = usePath()
  const { session, expired, logIn, logOut, expire, hideExpired } = useSession()
  const outdated = useNewVersion()
  const isAuthPage = path === '/login' || path === '/signup'
  const matchId = path === '/' ? 'demo' : path.match(/^\/matches\/([^/]+)$/)?.[1]

  // Someone who is logged in has nothing to do on the login page.
  useEffect(() => {
    if (isAuthPage && session) navigate('/')
  }, [isAuthPage, session])

  // Screen readers read the title first, and it names the browser tab.
  const page = path === '/login' ? 'Log in' : path === '/signup' ? 'Sign up' : matchId ? 'Live match' : 'Page not found'
  useEffect(() => {
    document.title = `${page} | Dugout`
  }, [page])

  return (
    <>
      <TopBar user={session?.user ?? null} onLogOut={logOut} />
      {/* Always in the page, because a screen reader only reads out changes in a region it already knows. */}
      <div role="status">
        {outdated && (
          <div className="flex items-center justify-between gap-3 bg-light px-4 py-1 text-sm text-ink">
            <p className="font-bold">New version available</p>
            <button type="button" onClick={() => location.reload()} className="h-11 shrink-0 px-3 font-bold underline focus-visible:outline-ink">
              Refresh
            </button>
          </div>
        )}
      </div>
      {expired && (
        <div role="alert" className="flex items-center justify-between gap-3 border-y border-ball px-4 py-2 text-sm">
          <p>
            Your login has expired. You can keep watching, or{' '}
            <Link to="/login" className="inline-flex h-11 items-center font-bold underline">
              log in again
            </Link>
            .
          </p>
          <button type="button" onClick={hideExpired} className="h-11 shrink-0 px-3 font-bold">
            Close
          </button>
        </div>
      )}
      {isAuthPage ? (
        // With a key, React starts a new page (or match) from scratch instead of reusing the old one's state.
        <AuthPage key={path} mode={path === '/login' ? 'login' : 'signup'} onLogIn={logIn} />
      ) : matchId ? (
        <MatchPage key={matchId} matchId={matchId} session={session} onExpired={expire} />
      ) : (
        <NotFound />
      )}
    </>
  )
}

function TopBar({ user, onLogOut }: { user: User | null; onLogOut: () => void }) {
  const button = 'inline-flex h-11 items-center px-3 text-sm font-bold'
  const install = useInstall()
  return (
    <header className="bg-dusk">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-1.5">
        <Link to="/" className="flex h-11 items-center gap-2">
          <img src="/favicon.svg" alt="" className="size-7" />
          <span className="leading-none">
            <span className="block text-lg leading-none font-extrabold">Dugout</span>
            <span className="text-xs text-haze">Never miss a ball</span>
          </span>
        </Link>
        <nav className="flex min-w-0 items-center" aria-label="App and account">
          {install && (
            <button type="button" onClick={install} className={button}>
              Install
            </button>
          )}
          {user?.role === 'admin' && (
            <Link to="/matches/sandbox" className={button}>
              Sandbox
            </Link>
          )}
          {user ? (
            <>
              <span className="hidden max-w-40 truncate text-sm text-haze sm:block">{user.name}</span>
              <button type="button" onClick={onLogOut} className={`${button} -mr-3 shrink-0`}>
                Log out
              </button>
            </>
          ) : (
            <Link to="/login" className={`${button} -mr-3`}>
              Log in
            </Link>
          )}
        </nav>
      </div>
    </header>
  )
}

function NotFound() {
  return (
    <main className="px-4 py-10 text-center">
      <h1 className="text-xl font-bold">This page does not exist</h1>
      <Link to="/" className="inline-flex h-11 items-center font-bold underline">
        Go to the live match
      </Link>
    </main>
  )
}
