import { useEffect, useRef } from 'react'
import ErrorBox from '../ErrorBox'
import { labelText } from './insights'
import PlayerInsights from './PlayerInsights'
import TeamInsights from './TeamInsights'
import type { InsightsState, Subject } from './useInsights'

type Props = { insights: InsightsState; subject: Subject; teams: string[]; offline: boolean }

/** Insights about one player or team, on top of the page. */
export default function InsightsDialog({ insights, subject, teams, offline }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)

  // The browser keeps the focus inside, closes it with Escape, and puts the focus back on the name that was tapped.
  useEffect(() => dialog.current?.showModal(), [])

  return (
    <dialog
      ref={dialog}
      aria-labelledby="insights-title"
      onClose={insights.close}
      className="m-auto max-h-[calc(100dvh-1rem)] w-[min(34rem,calc(100vw-1rem))] max-w-none overflow-y-auto overscroll-contain rounded-xl border border-haze bg-night px-4 pb-6 text-light backdrop:bg-night/80"
    >
      <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between gap-3 border-b border-line bg-panel px-4 py-1">
        <h2 id="insights-title" className="min-w-0 leading-tight font-bold">
          {subject.name}
          <span className="block text-xs font-normal text-haze">Insights</span>
        </h2>
        <button type="button" onClick={() => dialog.current?.close()} className="-mr-3 h-11 shrink-0 px-3 text-sm font-bold">
          Close
        </button>
      </div>
      <Content insights={insights} subject={subject} teams={teams} offline={offline} />
    </dialog>
  )
}

function Content({ insights: { matches, error, retry }, subject, teams, offline }: Props) {
  if (matches === null) {
    if (offline) return <p className="pt-6 text-sm">You are offline. Insights load when you are back.</p>
    if (error) return <ErrorBox text={`Could not load the insights. ${error.message}`} onRetry={retry} />
    return (
      <div role="status" className="mt-4 h-96 animate-pulse rounded-lg bg-line">
        <span className="sr-only">Loading the insights</span>
      </div>
    )
  }
  if (matches.length === 0) {
    return <p className="pt-6 text-sm">There is no complete match yet. Insights start after the first one.</p>
  }
  return (
    <>
      <p className="mt-4 rounded-lg bg-panel p-3 text-sm">{labelText(matches)}</p>
      {subject.kind === 'player' ? (
        <PlayerInsights matches={matches} name={subject.name} />
      ) : (
        <TeamInsights matches={matches} team={subject.name} other={teams.find((team) => team !== subject.name)!} />
      )}
    </>
  )
}
