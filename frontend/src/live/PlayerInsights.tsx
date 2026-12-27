import FormChart from './FormChart'
import InsightSection from './InsightSection'
import Table from './Table'
import {
  enoughBalls, enoughDismissals, fromBalls, matchesText, NOT_ENOUGH, perOver, sum, type Count, type Match,
} from './insights'
import {
  battingByPhase, dismissalsOf, duelsOf, formOf, runsByZone, runsText, sentencesOf, strikeRate, summaryOf, type Duel,
} from './playerStats'
import { countText } from './predictionText'

const ROW = 'border-b border-line/60'
const NAME = 'py-2 pr-2 text-left font-normal'
const CELL = 'pl-3 text-right'

export default function PlayerInsights({ matches, name }: { matches: Match[]; name: string }) {
  const balls = matches.flatMap((match) => match.balls)
  const form = formOf(matches, name)
  const summary = summaryOf(form)
  const { kinds, shots } = dismissalsOf(balls, name)
  const dismissals = sum(kinds.map((kind) => kind.count))
  const shotDismissals = sum(shots.map((shot) => shot.count))
  const sentences = sentencesOf(balls, name)
  const { highest, best } = summary

  return (
    <>
      <InsightSection title="In short" sample={`From ${matchesText(matches.length)}`} enough={sentences.length > 0}>
        {sentences.map((sentence) => (
          <p key={sentence} className="mt-2">
            {sentence}
          </p>
        ))}
      </InsightSection>

      <InsightSection title="Recent form" sample={`${matchesText(matches.length)}, match 1 is the oldest`}>
        <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">
          <Fact name="Runs" value={summary.runs} sample={countText(summary.innings, 'time') + ' in to bat'} />
          <Fact name="Highest" value={highest ? runsText(highest) : '–'} sample={highest ? fromBalls(highest.balls) : 'did not bat'} />
          <Fact
            name="Strike rate"
            value={enoughBalls(summary.balls) ? strikeRate(summary.runs, summary.balls) : null}
            sample={fromBalls(summary.balls)}
          />
          {best && (
            <>
              <Fact name="Wickets" value={summary.wickets} sample={`bowled in ${matchesText(summary.matchesBowled)}`} />
              <Fact name="Best bowling" value={`${best.wickets}/${best.runs}`} sample={fromBalls(best.legalBalls)} />
              <Fact
                name="Economy"
                value={enoughBalls(summary.legalBalls) ? perOver(summary.runsConceded, summary.legalBalls) : null}
                sample={fromBalls(summary.legalBalls)}
              />
            </>
          )}
        </dl>
        {!best && <p className="mt-3 text-sm">Did not bowl in these matches.</p>}
        <h4 className="mt-5 text-sm font-bold">Runs in each match</h4>
        <FormChart form={form} />
        <p className="text-xs text-haze">* is not out, – did not bat.</p>
        <Table name="Match by match" columns={['Match', 'Runs', 'Balls', 'Wickets', 'Impact points']}>
          {form.map(({ run, batting, bowling, points }, i) => (
            <tr key={run} className={ROW}>
              <th scope="row" className={NAME}>
                {i + 1}
              </th>
              {batting ? (
                <>
                  <td className={`${CELL} font-bold`}>{runsText(batting)}</td>
                  <td className={CELL}>{batting.balls}</td>
                </>
              ) : (
                <td colSpan={2} className={CELL}>
                  did not bat
                </td>
              )}
              <td className={CELL}>{bowling ? bowling.wickets : '–'}</td>
              <td className={CELL}>{points}</td>
            </tr>
          ))}
        </Table>
        <p className="mt-2 text-xs text-haze">Impact points are the ones of the Player of the Match race.</p>
      </InsightSection>

      <InsightSection title="Dismissals" sample={`From ${countText(dismissals, 'dismissal')}`} enough={enoughDismissals(dismissals)}>
        <CountTable name="How the wicket fell" unit="Times" counts={kinds} />
      </InsightSection>
      <InsightSection
        title="Shot played when out"
        sample={`From ${countText(shotDismissals, 'dismissal')}, without run-outs`}
        enough={enoughDismissals(shotDismissals)}
      >
        <CountTable name="Shot" unit="Times" counts={shots} />
      </InsightSection>

      <InsightSection title="Batting by phase" sample={`${countText(summary.balls, 'ball')} faced`}>
        <Table name="Batting by phase" columns={['Phase', 'Balls', 'Runs', 'Strike rate']}>
          {battingByPhase(balls, name).map((phase) => (
            <tr key={phase.name} className={ROW}>
              <th scope="row" className={NAME}>
                {phase.name}
              </th>
              <td className={CELL}>{phase.balls}</td>
              {enoughBalls(phase.balls) ? (
                <>
                  <td className={CELL}>{phase.runs}</td>
                  <td className={`${CELL} font-bold`}>{strikeRate(phase.runs, phase.balls)}</td>
                </>
              ) : (
                <NotEnough />
              )}
            </tr>
          ))}
        </Table>
      </InsightSection>

      <InsightSection
        title="Runs by zone"
        sample={`${countText(summary.runs, 'run')} off the bat ${fromBalls(summary.balls)}`}
        enough={enoughBalls(summary.balls)}
      >
        <CountTable name="Zone" unit="Runs" counts={runsByZone(balls, name)} />
      </InsightSection>

      {summary.innings > 0 && (
        <Duels title="Batting against each bowler" opponent="Bowler" duels={duelsOf(balls, name, 'batter')} />
      )}
      {summary.matchesBowled > 0 && (
        <Duels title="Bowling to each batter" opponent="Batter" duels={duelsOf(balls, name, 'bowler')} />
      )}
    </>
  )
}

/** value is null if there are not enough balls for it. */
function Fact({ name, value, sample }: { name: string; value: string | number | null; sample: string }) {
  return (
    <div>
      <dt className="text-xs text-haze">{name}</dt>
      <dd>
        {value === null ? <span className="block text-sm leading-tight">{NOT_ENOUGH}</span> : <span className="score-type block text-2xl">{value}</span>}
        <span className="mt-1 block text-xs text-haze">{sample}</span>
      </dd>
    </div>
  )
}

function NotEnough() {
  return (
    <td colSpan={2} className={`${CELL} text-haze`}>
      {NOT_ENOUGH}
    </td>
  )
}

/** A table with a bar next to each number, the highest first. */
function CountTable({ name, unit, counts }: { name: string; unit: string; counts: Count[] }) {
  return (
    <Table name={name} columns={[name, unit]}>
      {counts.map(({ name, count }) => (
        <tr key={name} className={ROW}>
          <th scope="row" className={`${NAME} w-2/5 first-letter:uppercase`}>
            {name}
          </th>
          <td className="py-2">
            <span className="flex items-center justify-end gap-3">
              <span aria-hidden="true" className="flex-1">
                <span className="block h-3 rounded-sm bg-ball" style={{ width: `${(count / counts[0].count) * 100}%` }} />
              </span>
              <span className="w-8 shrink-0 text-right font-bold">{count}</span>
            </span>
          </td>
        </tr>
      ))}
    </Table>
  )
}

function Duels({ title, opponent, duels }: { title: string; opponent: string; duels: Duel[] }) {
  return (
    <InsightSection title={title} sample="Runs off the bat. A run-out does not count as out here.">
      <Table name={title} columns={[opponent, 'Balls', 'Runs', 'Out']}>
        {duels.map((duel) => (
          <tr key={duel.opponent} className={ROW}>
            <th scope="row" className={NAME}>
              {duel.opponent}
            </th>
            <td className={CELL}>{duel.balls}</td>
            {enoughBalls(duel.balls) ? (
              <>
                <td className={CELL}>{duel.runs}</td>
                <td className={CELL}>{countText(duel.outs, 'time')}</td>
              </>
            ) : (
              <NotEnough />
            )}
          </tr>
        ))}
      </Table>
    </InsightSection>
  )
}
