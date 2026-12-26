import { useEffect, useState } from 'react'

/** Counts the seconds down after a 429. onEnd is called when the waiting time is over. */
export function useCountdown(onEnd: () => void) {
  const [until, setUntil] = useState(0) // 0 means that there is nothing to wait for.
  const [secondsLeft, setSecondsLeft] = useState(0)

  useEffect(() => {
    if (until === 0) return
    const update = () => {
      const left = Math.ceil((until - Date.now()) / 1000)
      setSecondsLeft(Math.max(0, left))
      if (left <= 0) {
        setUntil(0)
        onEnd()
      }
    }
    update()
    const timer = setInterval(update, 250)
    return () => clearInterval(timer)
  }, [until])

  return { active: until !== 0, secondsLeft, start: (seconds: number) => setUntil(Date.now() + seconds * 1000) }
}
