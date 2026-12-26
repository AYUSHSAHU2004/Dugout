import { useEffect, useRef, useState, type ReactNode } from 'react'
import ErrorBox from '../ErrorBox'
import { Link } from '../router'
import type { Session } from '../types'
import AskPanel from './AskPanel'
import BowlPanel from './BowlPanel'
import ChatPanel from './ChatPanel'
import Feed from './Feed'
import Leaderboard from './Leaderboard'
import PredictPanel from './PredictPanel'
import Scoreboard from './Scoreboard'
import Scorecard from './Scorecard'
import StatusPill from './StatusPill'
import Tabs, { type Tab } from './Tabs'
import { sameOver } from './ballText'
import { useAsk } from './useAsk'
import { useChat } from './useChat'
import { useIsDesktop } from './useIsDesktop'
import { useLeaderboard } from './useLeaderboard'
import { useMatchSocket } from './useMatchSocket'
import { usePredictions } from './usePredictions'
import { useScorecard } from './useScorecard'

const ALL_TABS: Tab[] = ['Feed', 'Scorecard', 'Predict', 'Chat', 'Ask']
// The login page sends fans back to the tab they came from.
const TAB_OF_HASH: Record<string, Tab> = { '#predict': 'Predict', '#chat': 'Chat' }

type Props = { matchId: string; session: Session | null; onExpired: () => void }

export default function MatchPage({ matchId, session, onExpired }: Props) {
  const live = useMatchSocket(matchId)
  const scorecard = useScorecard(matchId, live.balls, live.details)
  const picks = usePredictions(matchId, session?.token, live.connections, live.overResult, onExpired)
  const leaderboard = useLeaderboard(matchId, session?.token, live.connections, live.leaderboard)
  const isDesktop = useIsDesktop()
  const [chosenTab, setChosenTab] = useState<Tab>(TAB_OF_HASH[location.hash] ?? 'Feed')
  const userId = session?.user.id
  const chatVisible = chosenTab === 'Chat'
  const chat = useChat(matchId, session?.token, userId, live.connections, live.chat, chatVisible, onExpired)
  const ask = useAsk(matchId, session?.token)
  const header = useHeaderHeight(live.details !== null)

  const pill = <StatusPill status={live.status} hasConnected={live.hasConnected} caughtUp={live.caughtUp} />

  if (scorecard.details === null) {
    return (
      <main className="mx-auto max-w-6xl p-4">
        {live.error?.status === 404 ? (
          <div className="py-10 text-center">
            <p>{live.error.message}</p>
            <Link to="/" className="inline-flex h-11 items-center font-bold underline">
              Go to the live match
            </Link>
          </div>
        ) : live.error ? (
          <>
            {pill}
            <ErrorBox text={live.error.message} onRetry={live.retry} />
          </>
        ) : (
          <Loading />
        )}
      </main>
    )
  }

  // On a wide screen the feed is always visible, so it needs no tab.
  const tabs = isDesktop ? ALL_TABS.slice(1) : ALL_TABS
  const tab = isDesktop && chosenTab === 'Feed' ? 'Scorecard' : chosenTab

  function selectTab(newTab: Tab) {
    setChosenTab(newTab)
    if (!isDesktop) window.scrollTo(0, 0)
  }

  const next = scorecard.details.match.nextPrediction
  const feed = <Feed balls={live.balls} skipped={live.skipped} />
  const panels: Record<Tab, ReactNode> = {
    Feed: feed,
    Scorecard: <Scorecard details={scorecard.details} error={scorecard.error} onRetry={scorecard.retry} />,
    Predict: (
      <>
        <PredictPanel
          matchId={matchId}
          next={next}
          // The first ball locks the over at once. The scorecard with the over after it is then already on its way.
          nextHasStarted={live.balls.some((ball) => sameOver(ball, next))}
          nextError={scorecard.error}
          onRetryNext={scorecard.retry}
          latest={live.balls.at(-1)}
          loggedIn={session !== null}
          picks={picks}
        />
        <Leaderboard board={leaderboard} userId={userId} mine={picks.mine} />
      </>
    ),
    Chat: <ChatPanel matchId={matchId} chat={chat} userId={userId} />,
    Ask: <AskPanel ask={ask} />,
  }

  const tabBar = <Tabs tabs={tabs} selected={tab} unreadChat={chat.unread} onSelect={selectTab} />
  const panel = (
    <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`}>
      {panels[tab]}
    </div>
  )

  return (
    <main>
      {/* Outside the tabs, so that a screen reader hears about the points on every tab. */}
      <p role="status" className="sr-only">
        {picks.news}
      </p>
      {/* On a very low screen, such as a phone held sideways, it would cover the feed, so it scrolls away. */}
      <div ref={header} className="floodlit top-0 z-20 border-b border-line [@media(min-height:500px)]:sticky">
        <Scoreboard balls={live.balls} details={scorecard.details} pill={pill} />
        {!isDesktop && tabBar}
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-8">
        {live.status === 'offline' ? (
          <p className="my-3 rounded-lg border border-haze p-3 text-sm">
            You are offline, so the score may be out of date. When you are back, the missed balls load by themselves.
          </p>
        ) : (
          // The line keeps its height while the number is unknown, so the feed does not jump.
          <p className="min-h-7 pt-2 text-xs text-haze">
            {live.fans !== null && (live.fans === 1 ? '1 fan is watching' : `${live.fans} fans are watching`)}
          </p>
        )}
        {matchId === 'sandbox' && session?.user.role === 'admin' && (
          <BowlPanel matchId={matchId} session={session} onExpired={onExpired} />
        )}
        {isDesktop ? (
          <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-10">
            <section aria-label="Feed">{feed}</section>
            <aside className="sticky top-(--header-height) max-h-[calc(100vh-var(--header-height))] self-start overflow-y-auto pt-2">
              {tabBar}
              {panel}
            </aside>
          </div>
        ) : (
          panel
        )}
      </div>
    </main>
  )
}

/** Keeps --header-height equal to the height of the sticky header, for everything that sticks below it. */
function useHeaderHeight(shown: boolean) {
  const header = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!header.current) return
    const observer = new ResizeObserver(([entry]) => {
      document.documentElement.style.setProperty('--header-height', `${entry.borderBoxSize[0].blockSize}px`)
    })
    observer.observe(header.current)
    return () => observer.disconnect()
  }, [shown])
  return header
}

/** Grey shapes in the size of the scoreboard and the first rows. */
function Loading() {
  return (
    <div role="status" className="animate-pulse">
      <span className="sr-only">Loading the match</span>
      <div className="h-5 w-48 rounded bg-line" />
      <div className="mt-3 h-14 w-36 rounded bg-line" />
      <div className="mt-3 h-10 rounded bg-line" />
      {[1, 2, 3, 4].map((row) => (
        <div key={row} className="mt-5 flex gap-3">
          <div className="size-11 rounded-full bg-line" />
          <div className="h-11 flex-1 rounded bg-line" />
        </div>
      ))}
    </div>
  )
}
