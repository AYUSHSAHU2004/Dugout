import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { Ball, InningsSummary } from '../types'
import BallMark from './BallMark'
import CatchUpCard from './CatchUpCard'
import ShareButton from './ShareButton'
import StoryButton from './StoryButton'
import SummaryCard from './SummaryCard'
import { detailOf, endsOver, headlineOf, kindOf, sameOver } from './ballText'
import type { CatchUp } from './catchUp'
import { momentOfBall } from './moment'
import type { Story } from './story'

const MAX_ROWS = 300
const SCROLLED_DOWN_PX = 100

type Row =
  | { type: 'ball'; ball: Ball }
  | { type: 'over'; last: Ball; runs: number | null }
  | { type: 'summary'; summary: InningsSummary }
  | { type: 'story'; story: Story }

/**
 * Newest first, with a separator above the last ball of every finished over, and the summary above the last
 * ball of an innings. A summary whose ball is not in the list is not shown. The story is above the last ball of
 * its match, in the same way.
 */
export function feedRows(balls: Ball[], summaries: InningsSummary[], story: Story | null = null): Row[] {
  const storySeq = story?.match.balls.at(-1)?.seq
  const rows: Row[] = []
  for (let i = balls.length - 1; i >= 0 && rows.length < MAX_ROWS; i--) {
    const ball = balls[i]
    const next = balls[i + 1]
    if (story && ball.seq === storySeq) rows.push({ type: 'story', story })
    const summary = summaries.find((one) => one.afterSeq === ball.seq)
    if (summary) rows.push({ type: 'summary', summary })
    if (next ? !sameOver(ball, next) : endsOver(ball)) {
      rows.push({ type: 'over', last: ball, runs: runsInOver(balls, ball) })
    }
    rows.push({ type: 'ball', ball })
  }
  return rows.slice(0, MAX_ROWS)
}

/** null if the start of the over is not loaded, because then the sum would be wrong. */
function runsInOver(balls: Ball[], last: Ball): number | null {
  const over = balls.filter((ball) => sameOver(ball, last))
  if (over[0].ballInOver !== 1) return null
  return over.reduce((sum, ball) => sum + ball.runs, 0)
}

type Props = {
  balls: Ball[]
  summaries: InningsSummary[]
  teams: string[]
  skipped: boolean
  catchUp: CatchUp | null
  onCloseCatchUp: () => void
  story?: Story | null
  onOpenStory?: (auto: boolean) => void
}

export default function Feed(props: Props) {
  const { balls, summaries, teams, skipped, catchUp, onCloseCatchUp, story = null, onOpenStory = () => {} } = props
  // While the fan reads further down, balls after this seq wait behind a button. null = show everything.
  const [shownUpTo, setShownUpTo] = useState<number | null>(null)
  const newestSeq = useRef(0)
  // The summaries wait too, because a new card above the fan would push the text down.
  const shownSummaries = useRef(summaries)
  if (shownUpTo === null) shownSummaries.current = summaries
  const shownStory = useRef(story)
  if (shownUpTo === null) shownStory.current = story
  // The card about missed balls waits for the same reason. Closing it always works at once.
  const shownCatchUp = useRef(catchUp)
  if (shownUpTo === null || catchUp === null) shownCatchUp.current = catchUp
  const list = useRef<HTMLOListElement>(null)

  useEffect(() => {
    newestSeq.current = balls.at(-1)?.seq ?? 0
  }, [balls])

  useEffect(() => {
    const onScroll = () => {
      const scrolledDown = window.scrollY > SCROLLED_DOWN_PX
      setShownUpTo((current) => (scrolledDown ? (current ?? newestSeq.current) : null))
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const visible = shownUpTo === null ? balls : balls.filter((ball) => ball.seq <= shownUpTo)
  const waiting = balls.length - visible.length

  /** The focus was on a button that is gone now, so it moves on to the feed. */
  function dismissCatchUp() {
    onCloseCatchUp()
    list.current?.focus({ preventScroll: true })
  }

  function showMissed(firstSeq: number) {
    // Draws the feed without the card first, so that the rows do not move after the scrolling.
    flushSync(onCloseCatchUp)
    const rows = [...list.current!.querySelectorAll<HTMLElement>('[data-seq]')]
    // After a long time the feed does not go back that far. Then its oldest row is the nearest one.
    const row = rows.find((one) => one.dataset.seq === String(firstSeq)) ?? rows[rows.length - 1]
    row.scrollIntoView({ block: 'center' })
    row.tabIndex = -1 // Without it a row cannot have the focus. The focus also marks it on the screen.
    row.focus({ preventScroll: true })
  }

  if (balls.length === 0) {
    return <p className="py-10 text-center text-haze">No ball has been bowled yet. The first one will appear here.</p>
  }

  return (
    <>
      {waiting > 0 && (
        <div className="pointer-events-none sticky top-(--header-height) z-10 flex h-0 justify-center">
          <button
            type="button"
            onClick={() => {
              setShownUpTo(null)
              window.scrollTo(0, 0)
            }}
            className="pointer-events-auto mt-2 h-11 rounded-full bg-light px-5 text-sm font-bold text-ink shadow-lg"
          >
            {waiting === 1 ? '1 new ball' : `${waiting} new balls`}
          </button>
        </div>
      )}
      {shownCatchUp.current && (
        <CatchUpCard
          catchUp={shownCatchUp.current}
          now={balls[balls.length - 1].score}
          paused={shownUpTo !== null}
          onShowMissed={showMissed}
          onDismiss={dismissCatchUp}
          onTimeout={onCloseCatchUp}
        />
      )}
      <ol ref={list} tabIndex={-1} aria-label="Ball by ball, newest first">
        {feedRows(visible, shownSummaries.current, shownStory.current).map((row) => {
          switch (row.type) {
            case 'story':
              return (
                <li key={`story-${row.story.match.run}`} className="animate-fade mt-3">
                  <StoryButton story={row.story} title="Match over. See the story" onOpen={onOpenStory} />
                </li>
              )
            case 'summary':
              return <SummaryCard key={`summary-${row.summary.afterSeq}`} summary={row.summary} teams={teams} />
            case 'over':
              return <OverRow key={`over-${row.last.seq}`} last={row.last} runs={row.runs} />
            case 'ball':
              return <BallRow key={row.ball.seq} ball={row.ball} teams={teams} />
          }
        })}
      </ol>
      {skipped && (
        <p className="py-4 text-sm text-haze">
          You were away for a long time, so the feed starts here. Older balls are not shown.
        </p>
      )}
    </>
  )
}

function OverRow({ last, runs }: { last: Ball; runs: number | null }) {
  return (
    <li className="mt-3 flex items-baseline justify-between gap-3 border-b-2 border-line pt-2 pb-1.5 text-sm">
      <span className="font-bold">
        Over {last.over}
        {runs !== null && <span>: {runs === 1 ? '1 run' : `${runs} runs`}</span>}
      </span>
      <span className="text-right text-haze tabular-nums">
        {last.score.battingTeam} {last.score.runs}/{last.score.wickets}
      </span>
    </li>
  )
}

function BallRow({ ball, teams }: { ball: Ball; teams: string[] }) {
  const kind = kindOf(ball)
  const big = kind === 'wicket' || kind === 'six' || kind === 'four'
  return (
    <li
      data-seq={ball.seq}
      className={`animate-arrive flex gap-3 border-b border-line/60 py-3 focus:outline-2 focus:outline-haze ${
        kind === 'wicket' ? '-mx-4 border-l-4 border-l-ball bg-ball/10 pr-4 pl-3' : ''
      }`}
    >
      <BallMark ball={ball} />
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-2">
          <span className={big ? 'text-lg leading-tight font-extrabold' : 'font-semibold'}>{headlineOf(ball)}</span>
          <span className="shrink-0 text-sm text-haze tabular-nums">
            {ball.score.runs}/{ball.score.wickets} ({ball.score.overs})
          </span>
        </p>
        <div className="flex items-end gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-haze">
              {ball.bowler} to {ball.batter}
            </p>
            {/* The facts never depend on the AI line below them. */}
            {(ball.wicket || ball.commentary === null) && <p className="mt-0.5 text-sm">{detailOf(ball)}</p>}
            {/* The key makes a replaced line a new element, so it fades in. The feed is no live region, so screen
                readers do not read every line by themselves. */}
            {ball.commentary !== null && (
              <p key={ball.commentary} className="animate-fade mt-0.5 text-sm text-light/90 italic">
                {ball.commentary}
              </p>
            )}
          </div>
          {big && (
            <ShareButton
              label={`Share ${headlineOf(ball)}, ${ball.score.overs} overs`}
              getMoment={() => momentOfBall(ball, teams)}
            />
          )}
        </div>
      </div>
    </li>
  )
}
