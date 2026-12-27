import type { ReactNode } from 'react'
import Choice from './Choice'
import { useSavedChoice } from './useSavedChoice'

const VIEWS = ['Table', 'Charts']

/** The two views of the Scorecard tab. The charts load their numbers only when they are shown. */
export default function ScorecardTab({ table, charts }: { table: ReactNode; charts: ReactNode }) {
  const [view, setView] = useSavedChoice('dugout.scorecard', VIEWS, 'Table')
  return (
    <div className="pt-4">
      <Choice label="Show the scorecard as" options={VIEWS} selected={view} onSelect={setView} />
      {view === 'Charts' ? charts : table}
    </div>
  )
}
