import type { ReactNode } from 'react'
import Choice from './Choice'
import { useSavedChoice } from './useSavedChoice'

const VIEWS = ['Table', 'Charts']

type Props = { story: ReactNode; table: ReactNode; charts: ReactNode }

/** The two views of the Scorecard tab. The charts load their numbers only when they are shown. */
export default function ScorecardTab({ story, table, charts }: Props) {
  const [view, setView] = useSavedChoice('dugout.scorecard', VIEWS, 'Table')
  return (
    <div className="pt-4">
      {story}
      <Choice label="Show the scorecard as" options={VIEWS} selected={view} onSelect={setView} />
      {view === 'Charts' ? charts : table}
    </div>
  )
}
