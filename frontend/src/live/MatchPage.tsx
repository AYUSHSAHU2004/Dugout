import { useEffect, useRef, useState, type ReactNode } from 'react'
import ErrorBox from '../ErrorBox'
import { Link } from '../router'
import type { Session } from '../types'
import AskPanel from './AskPanel'
import AudioPanel from './AudioPanel'
import BowlPanel from './BowlPanel'
import ChatPanel from './ChatPanel'
import Charts from './Charts'
import Feed from './Feed'
import InsightsDialog from './InsightsDialog'
import Leaderboard from './Leaderboard'
import OfflineBanner from './OfflineBanner'
import PlayerRace from './PlayerRace'
import PredictPanel from './PredictPanel'
import Scoreboard from './Scoreboard'
import Scorecard from './Scorecard'
import ScorecardTab from './ScorecardTab'
import StadiumSwitch from './StadiumSwitch'
import StatusPill from './StatusPill'
import StoryButton from './StoryButton'
import StoryDialog from './StoryDialog'
import Tabs, { type Tab } from './Tabs'
import TimeMachine from './TimeMachine'
import { sameOver } from './ballText'
import { isHighlight, newsOf, useBigMoment } from './bigMoment'
import { spokenText } from './catchUp'
import { useAsk } from './useAsk'
import { useCatchUp } from './useCatchUp'
import { useChat } from './useChat'
import { useInsights } from './useInsights'
import { useIsDesktop } from './useIsDesktop'
import { useLeaderboard } from './useLeaderboard'
import { useMatchSocket } from './useMatchSocket'
import { usePlayerRace } from './usePlayerRace'
import { usePredictions } from './usePredictions'
import { usePulse } from './usePulse'
import { useSaveSnapshot } from './useSaveSnapshot'
import { useScorecard } from './useScorecard'
import { useStadium } from './useStadium'
import { useStory } from './useStory'
import { useSummaries } from './useSummaries'

const ALL_TABS: Tab[] = ['Feed', 'Scorecard', 'Predict', 'Chat', 'Ask', 'Audio']
// The login page sends fans back to the tab they came from.
const TAB_OF_HASH: Record<string, Tab> = { '#predict': 'Predict', '#chat': 'Chat' }

type Props = { matchId: string; session: Session | null; onExpired: () => void }

export default function MatchPage({ matchId, session, onExpired }: Props) {
  const live = useMatchSocket(matchId)
  const scorecard = useScorecard(matchId, live.balls, live.details)
  useSaveSnapshot(matchId, scorecard.details, live.balls, live.updatedAt, live.status)
  const picks = usePredictions(matchId, session?.token, live.connections, live.overResult, onExpired)
  const leaderboard = useLeaderboard(matchId, session?.token, live.connections, live.leaderboard)
  const isDesktop = useIsDesktop()
  const [chosenTab, setChosenTab] = useState<Tab>(TAB_OF_HASH[location.hash] ?? 'Feed')
  const pulse = usePulse(matchId, live.balls.at(-1), chosenTab === 'Predict', live.connections)
  const playerRace = usePlayerRace(matchId, live.balls, scorecard.details, chosenTab === 'Predict', live.offline)
  const userId = session?.user.id
  const chatVisible = chosenTab === 'Chat'
  const chat = useChat(matchId, session?.token, userId, live.connections, live.chat, chatVisible, onExpired)
  const summaries = useSummaries(matchId, live.connections, live.summaries)
  const ask = useAsk(matchId, session?.token)
  const header = useHeaderHeight(live.details !== null)
  const moment = useBigMoment(live.balls)
  const { catchUp, close: closeCatchUp } = useCatchUp(matchId, live.balls, live.status)
  const insights = useInsights(matchId, live.offline)
  const { offline } = live
  // On a wide screen the feed is always visible, so it needs no tab.
  const tab = isDesktop && chosenTab === 'Feed' ? 'Scorecard' : chosenTab
  const lastStory = useStory(matchId, live.balls, scorecard.details, tab === 'Scorecard', offline)
  const { story, opened } = lastStory
  const [lookingBack, setLookingBack] = useState(false)
  const stadium = useStadium(live.liveMoment, lookingBack || opened !== null)

  const pill = <StatusPill status={live.status} hasConnected={live.hasConnected} caughtUp={live.caughtUp} />

  if (scorecard.details === null) {
    if (!live.error) return <Loading />
    return (
      <main className="mx-auto max-w-6xl p-4">
        <h1 className="sr-only">Live match</h1>
        {live.error.status === 404 ? (
          <div className="py-10 text-center">
            <p>{live.error.message}</p>
            <Link to="/" className="inline-flex h-11 items-center font-bold underline">
              Go to the live match
            </Link>
          </div>
        ) : (
          <>
            {pill}
            <ErrorBox text={live.error.message} onRetry={live.retry} />
          </>
        )}
      </main>
    )
  }

  const tabs = isDesktop ? ALL_TABS.slice(1) : ALL_TABS

  function selectTab(newTab: Tab) {
    setChosenTab(newTab)
    if (!isDesktop) window.scrollTo(0, 0)
  }

  const next = scorecard.details.match.nextPrediction
  const feed = (
    <Feed
      balls={live.balls}
      summaries={summaries}
      teams={scorecard.details.match.teams}
      skipped={live.skipped}
      catchUp={catchUp}
      onCloseCatchUp={closeCatchUp}
      story={story}
      onOpenStory={lastStory.open}
    />
  )
  const panels: Record<Tab, ReactNode> = {
    Feed: feed,
    Scorecard: (
      <ScorecardTab
        story={
          // The match on this page can be a new one, so it does not say "Match over" here.
          story && <StoryButton story={story} title="Last match: see the story" onOpen={lastStory.open} className="mb-4" />
        }
        table={
          <TimeMachine
            matchId={matchId}
            balls={live.balls}
            details={scorecard.details}
            offline={offline}
            onOpen={insights.open}
            onLookBack={setLookingBack}
          >
            <Scorecard details={scorecard.details} onOpen={insights.open} error={scorecard.error} onRetry={scorecard.retry} />
          </TimeMachine>
        }
        charts={<Charts matchId={matchId} balls={live.balls} connections={live.connections} offline={offline} />}
      />
    ),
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
          offline={offline}
          picks={picks}
          pulse={pulse}
        />
        <PlayerRace state={playerRace} teams={scorecard.details.match.teams} offline={offline} onOpen={insights.open} />
        <Leaderboard board={leaderboard} userId={userId} mine={picks.mine} offline={offline} />
      </>
    ),
    Chat: <ChatPanel matchId={matchId} chat={chat} userId={userId} offline={offline} />,
    Ask: <AskPanel ask={ask} offline={offline} />,
    Audio: (
      <AudioPanel
        balls={live.balls}
        score={live.balls.at(-1)?.score ?? scorecard.details.match.score}
        ask={ask}
        offline={offline}
      />
    ),
  }

  const tabBar = <Tabs tabs={tabs} selected={tab} unreadChat={chat.unread} onSelect={selectTab} />
  const panel = (
    // tabIndex: a panel with only text in it can then also be reached and scrolled with the keyboard.
    <div role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} tabIndex={0} className="focus-visible:outline-offset-4">
      {panels[tab]}
    </div>
  )

  return (
    <main>
      {/* All that a screen reader says by itself about the match: wickets, boundaries and over ends, and what an
          over brought the fan. Outside the tabs, so that it is heard on every tab. */}
      <p role="status" data-testid="news" className="sr-only">
        {moment && newsOf(moment)}
      </p>
      <p role="status" className="sr-only">
        {picks.news}
      </p>
      {/* The card itself is no live region, so it is read out only once, and also while another tab is open. */}
      <p role="status" data-testid="catch-up-news" className="sr-only">
        {catchUp && spokenText(catchUp)}
      </p>
      {/* On a very low screen, such as a phone held sideways, it would cover the feed, so it scrolls away. */}
      <div ref={header} className="floodlit top-0 z-20 border-b border-line [@media(min-height:500px)]:sticky">
        <Scoreboard
          balls={live.balls}
          details={scorecard.details}
          pill={pill}
          highlight={moment && isHighlight(moment) && moment.seq === live.balls.at(-1)?.seq ? moment : null}
          stadium={stadium}
        />
        {!isDesktop && tabBar}
      </div>

      <div className="mx-auto max-w-6xl px-4 pb-8">
        {offline ? (
          <OfflineBanner updatedAt={live.updatedAt} />
        ) : (
          // As high as the banner, also without a text, so that the tab below it does not jump.
          <div className="flex h-11 items-center justify-between gap-3">
            <p className="text-xs text-haze">
              {live.fans !== null && (live.fans === 1 ? '1 fan is watching' : `${live.fans} fans are watching`)}
            </p>
            <StadiumSwitch stadium={stadium} />
          </div>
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
      {insights.subject && (
        <InsightsDialog insights={insights} subject={insights.subject} teams={scorecard.details.match.teams} offline={offline} />
      )}
      {opened && (
        <StoryDialog
          opened={opened}
          pick={playerRace.pickOf(opened.story.match.run)}
          summaries={summaries}
          latest={live.balls.at(-1)}
          offline={offline}
          onClose={lastStory.close}
        />
      )}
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

/** Grey shapes in the places of the scoreboard, the tabs and the first balls, so that little moves when they come. */
function Loading() {
  return (
    <main>
      <h1 className="sr-only">Live match</h1>
      <p role="status" className="sr-only">
        Loading the match
      </p>
      <div aria-hidden="true" className="animate-pulse">
        <div className="floodlit border-b border-line">
          <div className="mx-auto h-49 max-w-6xl px-4 pt-3 lg:h-40.5 lg:pt-5">
            <div className="h-5 w-48 rounded bg-line" />
            <div className="mt-3 h-12 w-36 rounded bg-line lg:h-16" />
            <div className="mt-4 h-16 rounded bg-line lg:hidden" />
          </div>
          <div className="h-11 lg:hidden" />
        </div>
        <div className="mx-auto max-w-6xl px-4 pt-11">
          {[1, 2, 3, 4, 5].map((row) => (
            <div key={row} className="flex gap-3 border-b border-line/60 py-3">
              <div className="size-11 rounded-full bg-line" />
              <div className="h-16 flex-1 rounded bg-line lg:max-w-1/2" />
            </div>
          ))}
        </div>
      </div>
    </main>
  )
}
