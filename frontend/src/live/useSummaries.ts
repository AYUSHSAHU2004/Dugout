import { useEffect, useState } from 'react'
import { getSummaries } from '../api'
import type { InningsSummary } from '../types'

const MAX_SUMMARIES = 10

/** Every summary once, oldest first. The same one can come from the server's list and from the WebSocket. */
export function mergeSummaries(known: InningsSummary[], added: InningsSummary[]): InningsSummary[] {
  const bySeq = new Map([...known, ...added].map((summary) => [summary.afterSeq, summary]))
  return [...bySeq.values()].sort((a, b) => a.afterSeq - b.afterSeq).slice(-MAX_SUMMARIES)
}

/** Fetched once per connection, for those we missed. In between, new ones come over the WebSocket (live). */
export function useSummaries(matchId: string, connections: number, live: InningsSummary[]) {
  const [summaries, setSummaries] = useState<InningsSummary[]>([])

  useEffect(() => {
    if (connections === 0) return
    let ignore = false
    getSummaries(matchId).then(
      (answer) => {
        if (!ignore) setSummaries((known) => mergeSummaries(known, answer.summaries))
      },
      () => {
        // The feed is complete without them. The next connection asks again.
      },
    )
    return () => {
      ignore = true
    }
  }, [matchId, connections])

  useEffect(() => {
    if (live.length > 0) setSummaries((known) => mergeSummaries(known, live))
  }, [live])

  return summaries
}
