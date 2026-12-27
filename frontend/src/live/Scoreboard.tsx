import type { ReactNode } from 'react'
import type { Ball, MatchDetails } from '../types'
import BallMark from './BallMark'
import Highlight from './Highlight'
import StadiumGlow from './StadiumGlow'
import { requiredRate, sameOver } from './ballText'
import type { Stadium } from './useStadium'

/** highlight is the four, six or wicket to celebrate, if there is one right now. In the stadium mode it glows instead. */
type Props = { balls: Ball[]; details: MatchDetails; pill: ReactNode; highlight: Ball | null; stadium: Stadium }

export default function Scoreboard({ balls, details, pill, highlight, stadium }: Props) {
  const latest = balls.at(-1)
  // The score is always the server's own, taken from the latest ball.
  const score = latest?.score ?? details.match.score
  const otherTeam = details.match.teams.find((team) => team !== score.battingTeam)

  // Right after an over or a wicket the scorecard already knows who is in for the next ball.
  const detailsAreNewest = !latest || details.match.lastSeq >= latest.seq
  const striker = detailsAreNewest ? details.striker : latest.batter
  const nonStriker = detailsAreNewest ? details.nonStriker : latest.nonStriker
  const result = detailsAreNewest ? details.result : null

  // Always the one who bowled the balls shown next to the name.
  const bowler = latest?.bowler ?? details.bowler
  const thisOver = latest ? balls.filter((ball) => sameOver(ball, latest)) : []
  const rate = requiredRate(score)

  return (
    <section aria-label="Scoreboard" className="mx-auto max-w-6xl px-4 pt-3 pb-2 lg:pt-5 lg:pb-4">
      <div className="flex items-start justify-between gap-2">
        <h1 className="min-w-0 text-sm leading-tight lg:text-lg">
          {/* Always two lines on a phone, so that a longer status next to it does not change the height. */}
          <span className="block font-bold lg:inline">{score.battingTeam}</span>{' '}
          <span className="block text-haze lg:inline">v {otherTeam}</span>
        </h1>
        {pill}
      </div>

      <div className="lg:flex lg:items-end lg:justify-between lg:gap-8">
        <div className="mt-1.5 flex items-end justify-between gap-3 lg:justify-start lg:gap-8">
          <p className="score-type text-6xl lg:text-8xl">
            {score.runs}
            <span className="text-ball">/</span>
            {score.wickets}
            <span className="sr-only"> runs for wickets</span>
          </p>
          <dl className="grid grid-cols-[auto_auto] items-baseline gap-x-2 text-right text-sm leading-tight tabular-nums lg:text-base">
            <Fact name="Overs" value={score.overs} />
            <Fact name="Run rate" value={score.runRate.toFixed(2)} />
            {score.target !== null && <Fact name="Target" value={score.target} />}
            {rate !== null && <Fact name="Required" value={rate} />}
          </dl>
        </div>

        <div className="relative mt-2 lg:mt-0 lg:w-[26rem]">
          {/* The key starts the animation again for the next one. */}
          {highlight && !stadium.on && <Highlight key={highlight.seq} ball={highlight} />}
          {stadium.glow && <StadiumGlow key={stadium.glow.seq} ball={stadium.glow} onEnd={stadium.endGlow} />}
          {result ? (
            <p className="min-h-8.5 text-sm leading-tight font-bold">{result}</p>
          ) : (
            <div className="grid grid-cols-2 gap-x-3">
              <Player role="Striker" name={striker} strong />
              <Player role="Non-striker" name={nonStriker} />
            </div>
          )}
          <div className="mt-1 flex min-h-9 items-center justify-between gap-3">
            {!result && <Player role="Bowler" name={bowler} strong />}
            {/* One row, so that the feed does not jump. In a long over the first balls are cut off on the left:
                there is room for 6 balls, 7 from 360 px on and 10 on a wide screen. */}
            <ol
              aria-label="Balls in this over"
              className="flex max-w-47 shrink-0 justify-end gap-1 overflow-hidden min-[360px]:max-w-55 lg:max-w-79"
            >
              {thisOver.map((ball) => (
                <li key={ball.seq} className="flex shrink-0">
                  <BallMark ball={ball} small />
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  )
}

function Fact({ name, value }: { name: string; value: string | number }) {
  return (
    <>
      <dt className="text-haze">{name}</dt>
      <dd className="font-bold">{value}</dd>
    </>
  )
}

function Player({ role, name, strong = false }: { role: string; name: string; strong?: boolean }) {
  return (
    <p className={`min-w-0 truncate text-sm leading-tight ${strong ? 'font-bold' : ''}`}>
      <span className="block text-xs font-normal text-haze">{role} </span>
      {name}
    </p>
  )
}
