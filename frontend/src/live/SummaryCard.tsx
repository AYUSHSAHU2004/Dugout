import type { InningsSummary } from '../types'

const TITLES: Record<string, string> = {
  top_batter: 'Top batter',
  best_bowler: 'Best bowler',
  turning_point: 'Turning point',
  partnership: 'Biggest partnership',
  best_over: 'Best over',
}

/** One row of the feed, above the last ball of the innings. All texts come finished from the server. */
export default function SummaryCard({ summary }: { summary: InningsSummary }) {
  return (
    <li data-testid="innings-summary" className="animate-fade mt-3 rounded-lg border border-line bg-line/30 p-4">
      <p className="text-sm text-haze">Innings {summary.innings} summary</p>
      <p className="flex items-baseline justify-between gap-3 text-lg font-extrabold">
        <span>{summary.battingTeam}</span>
        <span className="shrink-0 tabular-nums">
          {summary.runs}/{summary.wickets} ({summary.overs})
        </span>
      </p>
      <p className="text-sm font-semibold">{summary.outcome}</p>
      <dl className="mt-3 space-y-2 text-sm">
        {summary.highlights.map((highlight) => (
          <div key={highlight.kind}>
            <dt className="text-haze">{TITLES[highlight.kind]}</dt>
            <dd>{highlight.text}</dd>
          </div>
        ))}
      </dl>
    </li>
  )
}
