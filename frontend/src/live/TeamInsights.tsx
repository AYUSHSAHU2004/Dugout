import type { ReactNode } from 'react'
import InsightSection from './InsightSection'
import Table from './Table'
import { enoughBalls, matchesText, NOT_ENOUGH, PHASES, perOver, type Match } from './insights'
import { countText } from './predictionText'
import { resultsOf, teamSummary, type Leaders } from './teamStats'

type Summary = ReturnType<typeof teamSummary>

export default function TeamInsights({ matches, team, other }: { matches: Match[]; team: string; other: string }) {
  const sides = [teamSummary(matches, team), teamSummary(matches, other)]

  /** One line of the comparison, with the same number for both teams. */
  const row = (name: string, valueOf: (side: Summary) => ReactNode) => (
    <tr key={name} className="border-b border-line/60 align-top">
      <th scope="row" className="py-2 pr-2 text-left font-normal">
        {name}
      </th>
      {sides.map((side, i) => (
        <td key={i} className="w-1/3 py-2 pl-3 text-right">
          {valueOf(side)}
        </td>
      ))}
    </tr>
  )

  return (
    <>
      <InsightSection title="Results" sample={`${matchesText(matches.length)} against ${other}, match 1 is the oldest`}>
        <Table name={`Results of ${team}`} columns={['Match', 'Result', 'Own', 'Other']}>
          {resultsOf(matches, team).map((result, i) => (
            <tr key={result.run} className="border-b border-line/60 align-top">
              <th scope="row" className="py-2 text-left font-normal">
                {i + 1}
              </th>
              <td className="py-2 pl-3 text-right">
                <span className="font-bold">{result.outcome}</span>
                {result.margin && ` by ${result.margin}`}
                <span className="block text-xs text-haze">batted {result.battedFirst ? 'first' : 'second'}</span>
              </td>
              <td className="py-2 pl-3 text-right font-bold">{result.own}</td>
              <td className="py-2 pl-3 text-right">{result.other}</td>
            </tr>
          ))}
        </Table>
      </InsightSection>

      <InsightSection title="Side by side" sample={`${matchesText(matches.length)}, one innings for each team in each match`}>
        <Table name="Both teams side by side" columns={['', team, other]}>
          {row('Won batting first', ({ battingFirst }) => `${battingFirst.won} of ${battingFirst.played}`)}
          {row('Won chasing', ({ chasing }) => `${chasing.won} of ${chasing.played}`)}
          {row('Average total', (side) => side.average.toFixed(1))}
          {row('Highest total', (side) => side.highest)}
          {row('Lowest total', (side) => side.lowest)}
          {PHASES.map((phase, i) =>
            row(`Run rate, ${phase.name.toLowerCase()}`, ({ phases }) => (
              <PhaseValue legalBalls={phases[i].legalBalls} value={perOver(phases[i].runs, phases[i].legalBalls)} />
            )),
          )}
          {PHASES.map((phase, i) =>
            row(`Wickets lost, ${phase.name.toLowerCase()}`, ({ phases }) => (
              <PhaseValue legalBalls={phases[i].legalBalls} value={phases[i].wickets} />
            )),
          )}
          {row('Extras given away per match', (side) => side.extrasPerMatch.toFixed(1))}
          {row('Most runs', (side) => leadersText(side.topScorer, 'run'))}
          {row('Most wickets', (side) => leadersText(side.topWicketTaker, 'wicket'))}
        </Table>
        <p className="mt-2 text-xs text-haze">A chase ends with the winning run, so a low total can also be a win.</p>
      </InsightSection>
    </>
  )
}

function PhaseValue({ legalBalls, value }: { legalBalls: number; value: string | number }) {
  return (
    <>
      {enoughBalls(legalBalls) ? value : NOT_ENOUGH}
      <span className="block text-xs text-haze">{countText(legalBalls, 'legal ball')}</span>
    </>
  )
}

function leadersText(leaders: Leaders | null, word: string): string {
  return leaders ? `${leaders.names.join(' and ')}, ${countText(leaders.count, word)}` : 'Nobody yet'
}
