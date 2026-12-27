import { useState } from 'react'
import ErrorBox from '../ErrorBox'
import type { Ball, InningsOvers } from '../types'
import Choice from './Choice'
import OversChart from './OversChart'
import TotalsChart from './TotalsChart'
import { oversText, scoreText } from './chartScale'
import { useOvers } from './useOvers'

type Props = { matchId: string; balls: Ball[]; connections: number; offline: boolean }

export default function Charts({ matchId, balls, connections, offline }: Props) {
  const { answer, error, retry } = useOvers(matchId, balls, connections)
  const [chosen, setChosen] = useState<number | null>(null) // null: the innings being played.

  if (answer === null) {
    if (offline) {
      return <p className="py-6 text-sm text-haze">You are offline. The charts load when you are back.</p>
    }
    if (error) return <ErrorBox text={`Could not load the charts. ${error.message}`} onRetry={retry} />
    return (
      <div role="status" className="mt-4 h-96 animate-pulse rounded-lg bg-line">
        <span className="sr-only">Loading the charts</span>
      </div>
    )
  }

  const { innings } = answer
  if (innings[0].overs.length === 0) {
    return (
      <p className="py-6 text-center text-haze">No ball has been bowled yet. The charts start with the first over.</p>
    )
  }
  // A new run begins with innings 1 only, whatever was chosen before.
  const shown = innings.find((one) => one.innings === chosen) ?? innings[innings.length - 1]

  return (
    <div className="max-w-lg pb-6">
      {error && !offline && <ErrorBox text={`These charts are out of date. ${error.message}`} onRetry={retry} />}

      <section aria-labelledby="overs-title" className="mt-5">
        <h2 id="overs-title" className="mb-3 font-bold">
          Runs in each over
        </h2>
        {innings.length > 1 && (
          <Choice
            label="Innings"
            options={innings.map(nameOf)}
            selected={nameOf(shown)}
            onSelect={(name) => setChosen(innings.find((one) => nameOf(one) === name)!.innings)}
          />
        )}
        <p className="mt-3 text-sm">
          {shown.battingTeam} {scoreText(shown)}
        </p>
        {shown.overs.length === 0 ? (
          <p className="py-6 text-sm text-haze">This innings has no ball yet.</p>
        ) : (
          <>
            <OversChart innings={shown} />
            <p className="text-xs text-haze">Each W is a wicket in that over.</p>
          </>
        )}
      </section>

      <section aria-labelledby="totals-title" className="mt-8">
        <h2 id="totals-title" className="mb-3 font-bold">
          Total runs, over by over
        </h2>
        <TotalsChart innings={innings} />
      </section>

      <OversTable innings={innings} />
      <p className="mt-4 text-sm text-haze">Updated after every over.</p>
    </div>
  )
}

function nameOf(innings: InningsOvers) {
  return `Innings ${innings.innings}`
}

/** The numbers of both charts as text, for screen readers. */
function OversTable({ innings }: { innings: InningsOvers[] }) {
  return (
    // relative: keeps the hidden tables here, so that they do not make the page longer.
    <div className="relative">
      <div className="sr-only">
        {innings.map((one) => (
          <table key={one.innings}>
            <caption>
              {`${nameOf(one)}, ${one.battingTeam} ${scoreText(one)}`}
              {one.target !== null && `, target ${one.target}`}
            </caption>
            <thead>
              <tr>
                {['Over', 'Runs', 'Wickets', 'Extras', 'Total'].map((name) => (
                  <th key={name} scope="col">
                    {name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {one.overs.map((over) => (
                <tr key={over.over}>
                  <th scope="row">
                    {over.over}
                    {over.legalBalls < 6 && ` (${oversText(over.legalBalls)} bowled)`}
                  </th>
                  <td>{over.runs}</td>
                  <td>{over.wickets}</td>
                  <td>{over.extras}</td>
                  <td>
                    {over.totalRuns}/{over.totalWickets}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ))}
      </div>
    </div>
  )
}
