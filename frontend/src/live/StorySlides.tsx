import { useState, type ReactNode } from 'react'
import type { InningsSummary } from '../types'
import BallMark from './BallMark'
import { reasonOf } from './impact'
import type { Innings } from './insights'
import { runsText } from './playerStats'
import { countText } from './predictionText'
import { sentenceAbout, WICKET_POINTS, type BestBowler, type Story, type StoryOver, type TopBatter } from './story'

/** onRead: the fan has opened an explanation, so the story must wait. */
type Input = { story: Story; pick: string | null; summaries: InningsSummary[]; onRead: () => void }

export type Slide = { title: string; body: ReactNode }

/** At most 6 slides. One without data is left out. */
export function slidesOf({ story, pick, summaries, onRead }: Input): Slide[] {
  const { match, topBatter, bestBowler, bestOver, turningPoint, players } = story
  const slides: Slide[] = [{ title: 'Result', body: <ResultSlide story={story} /> }]
  if (topBatter) {
    const sentence = sentenceAbout(summaries, match.run, topBatter, 'top_batter')
    slides.push({ title: 'Top batter', body: <BatterSlide batter={topBatter} sentence={sentence} /> })
  }
  if (bestBowler) {
    const sentence = sentenceAbout(summaries, match.run, bestBowler, 'best_bowler')
    slides.push({ title: 'Best bowler', body: <BowlerSlide bowler={bestBowler} sentence={sentence} /> })
  }
  if (bestOver) slides.push({ title: 'Best over', body: <OverSlide over={bestOver} /> })
  if (turningPoint) slides.push({ title: 'Turning point', body: <TurningPointSlide over={turningPoint} onRead={onRead} /> })
  if (players.length > 0) slides.push({ title: 'Player of the Match', body: <PlayerSlide story={story} pick={pick} /> })
  return slides
}

const NAME = 'text-3xl leading-tight font-extrabold break-words'
const HUGE = 'score-type text-[8rem] leading-[0.85]'

function ResultSlide({ story: { match, winner, margin } }: { story: Story }) {
  const highest = Math.max(match.first.score.runs, match.second.score.runs, 1)
  return (
    <>
      <p className="mt-1 text-3xl leading-tight font-extrabold break-words">
        {winner ? `${winner} won by ${margin}` : 'The match is a tie'}
      </p>
      {[match.first, match.second].map((innings) => (
        <Total key={innings.team} innings={innings} isWinner={innings.team === winner} share={innings.score.runs / highest} />
      ))}
    </>
  )
}

function Total({ innings: { team, score }, isWinner, share }: { innings: Innings; isWinner: boolean; share: number }) {
  return (
    <div className="mt-7">
      <p className="font-bold">{team}</p>
      <p className="mt-1 flex items-baseline gap-3">
        <span className="score-type text-7xl">
          {score.runs}/{score.wickets}
        </span>
        <span className="text-haze tabular-nums">{score.overs} overs</span>
      </p>
      <span aria-hidden="true" className="mt-3 block h-2 rounded-full bg-light/15">
        <span
          style={{ width: `${share * 100}%` }}
          className={`animate-story-grow block h-full rounded-full ${isWinner ? 'bg-ball' : 'bg-light'}`}
        />
      </span>
    </div>
  )
}

function BatterSlide({ batter, sentence }: { batter: TopBatter; sentence: string | null }) {
  return (
    <>
      <p className={NAME}>{batter.name}</p>
      <p className="text-haze">{batter.team}</p>
      <p className="animate-story-rise mt-6 flex items-end gap-3">
        <span className={HUGE}>{runsText(batter)}</span>
        <span className="text-xl font-bold">
          {batter.runs === 1 ? 'run' : 'runs'}
          {!batter.out && <span className="block text-sm font-normal text-haze">not out</span>}
        </span>
      </p>
      <dl className="mt-7 grid grid-cols-3 gap-2">
        <Fact name="Balls" value={batter.balls} />
        <Fact name="Fours" value={batter.fours} />
        <Fact name="Sixes" value={batter.sixes} />
      </dl>
      <Sentence text={sentence} />
    </>
  )
}

function Fact({ name, value }: { name: string; value: number }) {
  return (
    <div className="flex flex-col-reverse justify-end border-t-2 border-light/40 pt-2">
      <dt className="text-sm text-haze">{name}</dt>
      <dd className="score-type text-4xl">{value}</dd>
    </div>
  )
}

function BowlerSlide({ bowler, sentence }: { bowler: BestBowler; sentence: string | null }) {
  const overs = `${Math.floor(bowler.legalBalls / 6)}.${bowler.legalBalls % 6}`
  return (
    <>
      <p className={NAME}>{bowler.name}</p>
      <p className="text-haze">{bowler.team}</p>
      <p className="mt-6 flex items-end gap-3">
        <span className={HUGE}>{bowler.wickets}</span>
        <span className="text-xl font-bold">
          {bowler.wickets === 1 ? 'wicket' : 'wickets'}
          <span className="block">for {countText(bowler.runs, 'run')}</span>
          <span className="block text-sm font-normal text-haze">in {overs} overs</span>
        </span>
      </p>
      {/* One pink ball for each wicket. */}
      <span aria-hidden="true" className="animate-story-roll mt-7 flex flex-wrap gap-2">
        {Array.from({ length: bowler.wickets }, (_, i) => (
          <span key={i} className="flex size-9 items-center justify-center rounded-full bg-ball">
            <span className="h-full w-1.5 border-x-2 border-dashed border-ink/60" />
          </span>
        ))}
      </span>
      <Sentence text={sentence} />
    </>
  )
}

/** From the innings summary in the feed. It can be from the AI, but the server has checked its numbers and names. */
function Sentence({ text }: { text: string | null }) {
  return text && <p className="mt-6 border-l-4 border-ball pl-3 text-sm">{text}</p>
}

const inningsName = ({ innings, team }: StoryOver) => `Innings ${innings}, ${team} batting`

function OverSlide({ over }: { over: StoryOver }) {
  return (
    <>
      <p className={NAME}>Over {over.over}</p>
      <p className="text-haze">{inningsName(over)}</p>
      <p className="mt-6 flex items-end gap-3">
        <span className={HUGE}>{over.runs}</span>
        <span className="text-xl font-bold">
          {over.runs === 1 ? 'run' : 'runs'}
          <span className="block text-sm font-normal text-haze">Bowler: {over.balls[0].bowler}</span>
        </span>
      </p>
      <ol aria-label="Ball by ball" className="mt-7 flex flex-wrap gap-2">
        {over.balls.map((ball, i) => (
          <li key={ball.seq} style={{ animationDelay: `${i * 300}ms` }} className="animate-story-pop flex">
            <BallMark ball={ball} />
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-haze">No over brought more runs. Extras count too.</p>
    </>
  )
}

function TurningPointSlide({ over, onRead }: { over: StoryOver; onRead: () => void }) {
  const [showRule, setShowRule] = useState(false)
  const { score } = over.balls[over.balls.length - 1]
  const difference = Math.abs(over.runs - over.average)
  return (
    <>
      <p className={NAME}>Over {over.over}</p>
      <p className="text-haze">{inningsName(over)}</p>
      <dl className="animate-story-swing mt-6 grid grid-cols-2 gap-4">
        <BigFact name={over.wickets === 1 ? 'wicket' : 'wickets'} value={over.wickets} />
        <BigFact name={over.runs === 1 ? 'run' : 'runs'} value={over.runs} />
      </dl>
      <p className="mt-6">
        After it, {over.team} were{' '}
        <span className="font-bold tabular-nums">
          {score.runs}/{score.wickets}
        </span>
        .
      </p>
      <button
        type="button"
        aria-expanded={showRule}
        aria-controls="story-rule"
        onClick={() => {
          setShowRule(!showRule)
          onRead()
        }}
        className="mt-3 h-11 font-bold underline underline-offset-4"
      >
        How we chose this
      </button>
      <div id="story-rule">
        {showRule && (
          <div className="rounded-lg bg-night p-3 text-sm">
            <p>
              Each over gets {WICKET_POINTS} points per wicket, plus the difference between its runs and the average over
              of that innings. The highest number is the turning point. If two are level, the earlier one is.
            </p>
            <p className="mt-2 tabular-nums">
              {countText(over.wickets, 'wicket')} × {WICKET_POINTS} = {over.wickets * WICKET_POINTS}. {countText(over.runs, 'run')}{' '}
              against an average of {over.average.toFixed(2)} is a difference of {difference.toFixed(2)}. Together:{' '}
              <span className="font-bold">{over.swing.toFixed(2)}</span>.
            </p>
          </div>
        )}
      </div>
    </>
  )
}

function BigFact({ name, value }: { name: string; value: number }) {
  return (
    <div className="flex flex-col-reverse justify-end">
      <dt className="mt-2 text-xl font-bold">{name}</dt>
      <dd className={HUGE}>{value}</dd>
    </div>
  )
}

function PlayerSlide({ story: { players }, pick }: { story: Story; pick: string | null }) {
  const right = players.some((player) => player.name === pick)
  return (
    <>
      {players.map((player) => (
        <div key={player.name} className="animate-story-light mt-4 rounded-xl border-2 border-light bg-panel p-4">
          <p className={NAME}>{player.name}</p>
          <p className="mt-3 flex items-end gap-2">
            <span className="score-type text-7xl">{player.points}</span>
            <span className="text-lg font-bold">{player.points === 1 ? 'point' : 'points'}</span>
          </p>
          <p className="mt-3">{reasonOf(player)}</p>
        </div>
      ))}
      {players.length > 1 && <p className="mt-3 text-sm">They have the same points, so they share the award.</p>}
      {pick && (
        <p className="mt-5 text-lg font-bold">
          {right ? `✓ You picked ${pick}, and you were right.` : `✗ You picked ${pick}. Not this time.`}
        </p>
      )}
      <p className="mt-3 text-sm text-haze">The points are the same as in the Player of the Match race.</p>
    </>
  )
}
