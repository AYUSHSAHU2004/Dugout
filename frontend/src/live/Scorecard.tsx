import type { ReactNode } from 'react'
import type { ApiError } from '../api'
import type { InningsCard, MatchDetails } from '../types'
import ErrorBox from '../ErrorBox'

/** past: an older one, which never changes. */
type Props = { details: MatchDetails; error?: ApiError | null; onRetry?: () => void; past?: boolean }

export default function Scorecard({ details, error, onRetry, past = false }: Props) {
  // The innings being played comes first.
  const innings = details.scorecard.toReversed()
  return (
    <div className="pt-4">
      {error && <ErrorBox text={`This scorecard is out of date. ${error.message}`} onRetry={onRetry} />}
      {details.result && <p className="mb-4 font-bold">{details.result}</p>}
      {details.match.lastSeq === 0 ? (
        <p className="py-6 text-center text-haze">No ball has been bowled yet. The scorecard starts with the first one.</p>
      ) : (
        <>
          {innings.map((card) => (
            <Innings key={card.innings} card={card} />
          ))}
          {!past && <p className="pb-6 text-sm text-haze">Updated after every over and every wicket.</p>}
        </>
      )}
    </div>
  )
}

function Innings({ card }: { card: InningsCard }) {
  return (
    <section className="mb-8" aria-label={`Innings ${card.innings}`}>
      <h2 className="flex items-baseline justify-between gap-3">
        <span className="font-bold">{card.battingTeam}</span>
        <span className="shrink-0 tabular-nums">
          <span className="score-type text-2xl">
            {card.runs}/{card.wickets}
          </span>{' '}
          <span className="text-sm text-haze">({card.overs})</span>
        </span>
      </h2>

      <Table name="Batting" columns={['Batter', 'R', 'B', '4s', '6s']}>
        {card.batting.map((batter) => (
          <tr key={batter.name} className="border-b border-line/60">
            <th scope="row" className="py-2 pr-2 text-left font-normal">
              <span className={batter.howOut ? '' : 'font-bold'}>{batter.name}</span>
              <span className="block text-xs text-haze">{batter.howOut ?? 'not out'}</span>
            </th>
            <td className="pl-3 text-right font-bold">{batter.runs}</td>
            <td className="pl-3 text-right">{batter.balls}</td>
            <td className="pl-3 text-right">{batter.fours}</td>
            <td className="pl-3 text-right">{batter.sixes}</td>
          </tr>
        ))}
      </Table>
      <p className="py-2 text-sm">
        Extras <span className="font-bold tabular-nums">{card.extras}</span>
        <span className="ml-4">Run rate </span>
        <span className="font-bold tabular-nums">{card.runRate.toFixed(2)}</span>
      </p>

      <Table name="Bowling" columns={['Bowler', 'O', 'R', 'W', 'Econ']}>
        {card.bowling.map((bowler) => (
          <tr key={bowler.name} className="border-b border-line/60">
            <th scope="row" className="py-2 pr-2 text-left font-normal">
              {bowler.name}
            </th>
            <td className="pl-3 text-right">{bowler.overs}</td>
            <td className="pl-3 text-right">{bowler.runs}</td>
            <td className="pl-3 text-right font-bold">{bowler.wickets}</td>
            <td className="pl-3 text-right">{bowler.economy.toFixed(2)}</td>
          </tr>
        ))}
      </Table>
    </section>
  )
}

function Table({ name, columns, children }: { name: string; columns: string[]; children: ReactNode }) {
  return (
    <table className="mt-2 w-full text-sm tabular-nums">
      <caption className="sr-only">{name}</caption>
      <thead>
        <tr className="border-b-2 border-line text-xs text-haze">
          {columns.map((column, i) => (
            <th key={column} scope="col" className={`py-1.5 font-normal ${i === 0 ? 'text-left' : 'pl-3 text-right'}`}>
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  )
}
