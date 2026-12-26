import ErrorBox from '../ErrorBox'
import type { MyPredictions } from '../types'
import { countText } from './predictionText'
import type { LeaderboardState } from './useLeaderboard'

type Props = { board: LeaderboardState; userId: number | undefined; mine: MyPredictions | null; offline: boolean }

export default function Leaderboard({ board: { board, error, retry }, userId, mine, offline }: Props) {
  const inTop = board?.rows.some((row) => row.userId === userId)
  return (
    <section aria-labelledby="leaderboard" className="mt-6 pb-6">
      <h2 id="leaderboard" className="font-bold">
        Leaderboard
      </h2>
      {error && (
        <ErrorBox text={`Could not load the ${board ? 'newest ' : ''}leaderboard. ${error.message}`} onRetry={retry} />
      )}
      {board === null ? (
        !error &&
        (offline ? (
          <p className="mt-1 text-sm text-haze">You are offline. The leaderboard loads when you are back.</p>
        ) : (
          <div role="status" className="mt-2 h-24 animate-pulse rounded-lg bg-line">
            <span className="sr-only">Loading the leaderboard</span>
          </div>
        ))
      ) : board.rows.length === 0 ? (
        <p className="mt-1 text-sm text-haze">
          Nobody has a result yet. Pick a bucket for the next over and you could be the first.
        </p>
      ) : (
        <table className="mt-2 w-full text-sm tabular-nums">
          <caption className="sr-only">Top 50 fans by points</caption>
          <thead>
            <tr className="border-b-2 border-line text-xs text-haze">
              <th scope="col" className="py-1.5 pr-3 text-right font-normal">
                <span aria-hidden="true">#</span>
                <span className="sr-only">Rank</span>
              </th>
              <th scope="col" className="text-left font-normal">Fan</th>
              <th scope="col" className="pl-3 text-right font-normal">Points</th>
              <th scope="col" className="pl-3 text-right font-normal">Exact</th>
              <th scope="col" className="px-3 text-right font-normal">Played</th>
            </tr>
          </thead>
          <tbody>
            {board.rows.map((row) => {
              const isMe = row.userId === userId
              return (
                <tr
                  key={row.userId}
                  className={`border-b border-line/60 ${isMe ? 'bg-light font-bold text-ink' : ''}`}
                >
                  <td className="py-2.5 pr-3 pl-1 text-right">{row.rank}</td>
                  {/* max-w-0 lets a long name shrink instead of widening the table. */}
                  <th scope="row" className="w-full max-w-0 truncate text-left font-semibold">
                    {isMe && <span className="mr-1.5 rounded bg-ink px-1.5 py-0.5 text-xs text-light">You</span>}
                    {row.name}
                  </th>
                  <td className="pl-3 text-right font-bold">{row.points}</td>
                  <td className="pl-3 text-right">{row.exact}</td>
                  <td className="px-3 text-right">{row.played}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {board && !inTop && mine !== null && mine.played > 0 && (
        // The rank is only known from the fetch. The points are always the newest.
        <p className="mt-3 rounded-lg border border-haze p-3 text-sm font-bold">
          {board.me ? `You are number ${board.me.rank}` : 'You are outside the top 50'} with{' '}
          {countText(mine.points, 'point')}.
        </p>
      )}
    </section>
  )
}
