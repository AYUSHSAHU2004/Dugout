import { useEffect, useRef, useState } from 'react'
import { ApiError, getMyPredictions, predict } from '../api'
import type { Bucket, MyPredictions, OverRef, OverResult } from '../types'
import { newsText } from './predictionText'

type Problem = { error: ApiError; over: OverRef; bucket: Bucket }

export type Picks = ReturnType<typeof usePredictions>

/** The fan's own predictions. The server gives the points. This only asks for them at the right moments. */
export function usePredictions(
  matchId: string,
  token: string | undefined,
  connections: number,
  overResult: OverResult | null,
  onExpired: () => void,
) {
  const [mine, setMine] = useState<MyPredictions | null>(null)
  const [loadError, setLoadError] = useState<ApiError | null>(null)
  const [sending, setSending] = useState<Bucket | null>(null)
  const [problem, setProblem] = useState<Problem | null>(null) // Why the last pick was not saved.
  const [news, setNews] = useState('') // Read out by screen readers.
  const current = useRef<MyPredictions | null>(null) // The same as "mine", but never an old value.
  const newestLoad = useRef(0)

  function show(answer: MyPredictions | null) {
    current.current = answer
    setMine(answer)
  }

  async function load() {
    if (!token) return
    const load = ++newestLoad.current
    try {
      const answer = await getMyPredictions(matchId, token)
      // A newer request is on its way, or the fan has logged out.
      if (load !== newestLoad.current) return
      const wasOpen = new Set(current.current?.predictions.filter((p) => p.status === 'open').map((p) => p.id))
      const decided = answer.predictions.filter((p) => p.status !== 'open' && wasOpen.has(p.id))
      if (decided.length > 0) setNews(decided.map(newsText).join(' '))
      show(answer)
      setLoadError(null)
    } catch (e) {
      if (load !== newestLoad.current) return
      if ((e as ApiError).status === 401) onExpired()
      else setLoadError(e as ApiError)
    }
  }

  // Once when the page is connected, after every reconnect, and after a login or logout.
  useEffect(() => {
    if (token && connections > 0) load()
    if (!token) {
      newestLoad.current++
      show(null)
      setProblem(null)
      setNews('')
    }
  }, [matchId, token, connections])

  // After an over there can be new points, or overs that will never be bowled.
  useEffect(() => {
    if (overResult && current.current?.predictions.some((p) => p.status === 'open')) load()
  }, [overResult])

  async function pick(over: OverRef, bucket: Bucket) {
    if (!token || sending) return
    setSending(bucket)
    setProblem(null)
    try {
      const saved = await predict(matchId, over, bucket, token)
      const before = current.current ?? { predictions: [], points: 0, exact: 0, played: 0 }
      show({ ...before, predictions: [saved, ...before.predictions] })
      load()
    } catch (e) {
      const error = e as ApiError
      if (error.status === 401) onExpired()
      else setProblem({ error, over, bucket })
      // The earlier pick may come from another device, or from a request whose answer got lost.
      if (error.code === 'ALREADY_PREDICTED') load()
    } finally {
      setSending(null)
    }
  }

  return { mine, loadError, sending, problem, news, pick, reload: load }
}
