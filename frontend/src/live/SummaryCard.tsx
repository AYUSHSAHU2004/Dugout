import type { InningsSummary } from '../types'
import ShareButton from './ShareButton'
import { momentOfSummary } from './moment'

const TITLES: Record<string, string> = {
  top_batter: 'Top batter',
  best_bowler: 'Best bowler',
  turning_point: 'Turning point',
  partnership: 'Biggest partnership',
  best_over: 'Best over',
}

/** One row of the feed, above the last ball of the innings. All texts come finished from the server. */
export default function SummaryCard({ summary, teams }: { summary: InningsSummary; teams: string[] }) {
  return (
    <li data-testid="innings-summary" className="animate-fade mt-3 rounded-lg border border-line bg-line/30 p-4">
      <div className="-mt-2 flex items-center justify-between">
        <p className="text-sm text-haze">Innings {summary.innings} summary</p>
        <ShareButton label={`Share the summary of innings ${summary.innings}`} getMoment={() => momentOfSummary(summary, teams)} />
      </div>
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
