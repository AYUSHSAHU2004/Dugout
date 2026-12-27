import { useEffect, useRef, useState } from 'react'
import { ApiError, getBalls, getMatch } from '../api'
import type { Ball, ChatMessage, InningsSummary, LeaderboardRow, MatchDetails, OverResult } from '../types'
import { isHighlight } from './bigMoment'
import { loadLastSeen } from './lastSeen'
import { loadSnapshot } from './snapshot'

export type Status = 'connecting' | 'live' | 'catching up' | 'offline'

const FIRST_BALLS = 60 // Loaded over REST when the page opens.
// Kept in memory. As many as the server sends again, so that all missed balls can be added up. The feed shows fewer.
const MAX_BALLS = 3000
const MAX_CHAT = 200
const MAX_SUMMARIES = 10
const MAX_REFILL = 100 // After a long time away, only the newest balls are asked for their lines again.
const FIRST_RETRY_MS = 500
const MAX_RETRY_MS = 8000
// The server sends presence every 5 seconds, so a longer silence means the connection is dead.
const MAX_SILENCE_MS = 12_000
const CHECK_SILENCE_EVERY_MS = 2000
const CAUGHT_UP_NOTICE_MS = 4000
// On a very bad network a request can hang. After this time the saved match is shown while we keep trying.
const SLOW_LOAD_MS = 3000

/** Loads the recent balls of a match and keeps them up to date over the WebSocket. */
export function useMatchSocket(matchId: string) {
  const [balls, setBalls] = useState<Ball[]>([]) // Oldest first.
  // The newest four, six or wicket that came live. Not set by the balls of a replay or a catch-up.
  const [liveMoment, setLiveMoment] = useState<Ball | null>(null)
  const [details, setDetails] = useState<MatchDetails | null>(null)
  const [status, setStatus] = useState<Status>('connecting')
  const [hasConnected, setHasConnected] = useState(false)
  const [caughtUp, setCaughtUp] = useState(0) // How many missed balls just arrived. 0 hides the notice.
  const [skipped, setSkipped] = useState(false) // The missed balls are too old for a replay.
  const [fans, setFans] = useState<number | null>(null)
  const [error, setError] = useState<ApiError | null>(null) // Why the first load failed.
  const [connections, setConnections] = useState(0) // Goes up with every hello.
  const [overResult, setOverResult] = useState<OverResult | null>(null) // The newest one.
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[] | null>(null) // The newest one.
  const [chat, setChat] = useState<ChatMessage[]>([]) // The newest ones since the page was opened.
  const [summaries, setSummaries] = useState<InningsSummary[]>([]) // The newest ones since the page was opened.
  const [updatedAt, setUpdatedAt] = useState(0) // The last time when nothing was missing.
  const [showsSaved, setShowsSaved] = useState(false) // The match on screen is the one saved on this device.
  const lastSeq = useRef(0)
  const retryNow = useRef(() => {})

  useEffect(() => {
    let socket: WebSocket | null = null
    let connection = 0 // Goes up with every connection, so that answers for an old one can be ignored.
    let waiting = false // The connection is lost and the next try has not started.
    let retryTimer: number | undefined
    let noticeTimer: number | undefined
    let failedAttempts = 0
    let lastHeard = 0

    let list: Ball[] = [] // The same as the state "balls", but always current.
    let loaded = false
    let stopped = false
    let askedForSaved = false
    let wasConnected = false
    let catchUpTo = 0 // The newest ball at the moment we connected.
    let catchingUp = false
    let missed = 0
    let highestSeen = 0
    let fillingGap = false
    let refillAfter = 0 // The balls after this one may have got a new line while we were away.
    const replacedLines = new Set<number>() // Balls whose final line came as a message.

    // ---- Connecting ----

    function connect() {
      dropSocket()
      clearTimeout(retryTimer)
      waiting = false
      setStatus(navigator.onLine ? 'connecting' : 'offline')
      if (loaded) {
        openSocket()
      } else {
        loadRecentBalls()
      }
    }

    async function loadRecentBalls() {
      const mine = connection
      try {
        const match = await getMatch(matchId)
        // Whoever comes back gets all balls after the last one they saw, if they are not too old for that.
        const newestOnes = Math.max(0, match.match.lastSeq - FIRST_BALLS)
        const seen = loadLastSeen(matchId)?.seq ?? newestOnes
        const tooOld = match.match.lastSeq - seen > MAX_BALLS
        const recent = await getBalls(matchId, tooOld ? newestOnes : Math.min(newestOnes, seen))
        if (mine !== connection) return
        list = recent.balls
        lastSeq.current = recent.latestSeq
        highestSeen = recent.latestSeq
        loaded = true
        catchingUp = false
        setDetails(match)
        setBalls(list)
        setUpdatedAt(Date.now())
        setError(null)
        openSocket()
      } catch (e) {
        if (mine !== connection) return
        // Trying again does not help if there is no such match.
        if ((e as ApiError).status !== 404) {
          connectionLost()
          await showSaved()
        }
        if (!loaded) setError(e as ApiError)
      }
    }

    /**
     * Shows the match that was saved on this device, if there is one. From then on everything goes as after a
     * lost connection: the next try asks for the balls after the last saved one.
     */
    async function showSaved() {
      if (askedForSaved) return
      askedForSaved = true
      const saved = await loadSnapshot(matchId)
      if (saved === null || loaded || stopped) return
      list = saved.balls
      lastSeq.current = list.at(-1)?.seq ?? 0
      highestSeen = lastSeq.current
      loaded = true
      wasConnected = true
      setHasConnected(true)
      setDetails(saved.details)
      setBalls(list)
      setUpdatedAt(saved.updatedAt)
      setShowsSaved(true)
      setError(null)
    }

    function openSocket() {
      const origin = location.origin.replace(/^http/, 'ws')
      socket = new WebSocket(`${origin}/ws?matchId=${encodeURIComponent(matchId)}&since=${lastSeq.current}`)
      lastHeard = Date.now()
      socket.onmessage = (event) => {
        lastHeard = Date.now()
        onMessage(event.data)
        if (loaded && !catchingUp) setUpdatedAt(lastHeard)
      }
      socket.onclose = connectionLost
    }

    function dropSocket() {
      connection++
      fillingGap = false
      if (socket === null) return
      // A dead connection can take minutes to report "close", so stop listening and move on.
      socket.onmessage = null
      socket.onclose = null
      socket.close()
      socket = null
    }

    function connectionLost() {
      dropSocket()
      setBalls(list) // Shows what arrived if we were still catching up.
      setFans(null)
      clearTimeout(retryTimer)
      waiting = true
      if (!navigator.onLine) {
        // Trying is pointless now. The "online" event calls reconnectNow.
        setStatus('offline')
        return
      }
      setStatus('connecting')
      const wait = Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** failedAttempts)
      failedAttempts++
      // The random part keeps all fans from coming back in the same moment after a server restart.
      retryTimer = window.setTimeout(connect, wait + Math.random() * wait * 0.5)
    }

    function isSilent() {
      return socket !== null && Date.now() - lastHeard > MAX_SILENCE_MS
    }

    /** Skips the waiting time. Does nothing if the connection is fine or is being made right now. */
    function reconnectNow() {
      if (waiting || isSilent()) {
        failedAttempts = 0
        connect()
      }
    }

    /** Throws the feed away and loads the newest balls, like opening the page again. */
    function startOver() {
      loaded = false
      setSkipped(true)
      connect()
    }

    // ---- Messages ----

    function onMessage(text: string) {
      let message
      try {
        message = JSON.parse(text)
      } catch {
        return
      }
      switch (message?.type) {
        case 'hello':
          onHello(message.latestSeq, message.match)
          break
        case 'ball':
          onBall(message)
          break
        case 'commentary':
          replacedLines.add(message.seq)
          fillCommentary(new Map([[message.seq, message.text]]))
          break
        case 'over_result':
          setOverResult(message)
          break
        case 'leaderboard':
          setLeaderboard(message.leaderboard)
          break
        case 'chat':
          setChat((messages) => [...messages, message].slice(-MAX_CHAT))
          break
        case 'innings_summary':
          setSummaries((known) => [...known, message].slice(-MAX_SUMMARIES))
          break
        case 'presence':
          setFans(message.count)
          break
        case 'reset':
          // The balls after lastSeq are too old, so the server does not send them any more.
          startOver()
          break
        // Any other type is for a later version of the app.
      }
    }

    function onHello(latestSeq: number, match: MatchDetails) {
      failedAttempts = 0
      if (latestSeq < lastSeq.current) {
        // The server has a new database. Its balls would all look old to us.
        startOver()
        return
      }
      setDetails(match)
      setConnections((count) => count + 1)
      catchUpTo = latestSeq
      // If the last connection broke while catching up, keep counting.
      if (!catchingUp) {
        missed = 0
        refillAfter = lastSeq.current - 10
      }
      if (lastSeq.current < catchUpTo) {
        catchingUp = true
        setStatus('catching up')
      } else {
        isCaughtUp()
      }
    }

    function onBall(ball: Ball) {
      if (ball.seq <= lastSeq.current) return
      highestSeen = Math.max(highestSeen, ball.seq)
      if (ball.seq === lastSeq.current + 1) {
        if (!catchingUp && isHighlight(ball)) setLiveMoment(ball)
        addBall(ball)
      } else {
        fillGap()
      }
    }

    function addBall(ball: Ball) {
      list = [...list, ball].slice(-MAX_BALLS)
      lastSeq.current = ball.seq
      if (!catchingUp) {
        setBalls(list)
        return
      }
      // While catching up there can be hundreds of balls, so draw them all at once at the end.
      missed++
      if (ball.seq >= catchUpTo) isCaughtUp()
    }

    /** Some balls are missing. Asks for everything after lastSeq until there is no hole left. */
    async function fillGap() {
      if (fillingGap) return
      fillingGap = true
      const mine = connection
      try {
        while (lastSeq.current < highestSeen) {
          const before = lastSeq.current
          const answer = await getBalls(matchId, before)
          if (mine !== connection) return
          for (const ball of answer.balls) {
            if (ball.seq > lastSeq.current) addBall(ball)
          }
          if (lastSeq.current === before) throw new Error('The missing balls are not on the server')
        }
        fillingGap = false
      } catch {
        // A new connection sends everything after lastSeq again.
        if (mine === connection) connectionLost()
      }
    }

    function isCaughtUp() {
      catchingUp = false
      setBalls(list)
      setStatus('live')
      setShowsSaved(false)
      if (wasConnected) {
        clearTimeout(noticeTimer)
        setCaughtUp(missed)
        noticeTimer = window.setTimeout(() => setCaughtUp(0), CAUGHT_UP_NOTICE_MS)
        refillCommentary()
      }
      wasConnected = true
      setHasConnected(true)
    }

    // ---- Commentary ----

    /**
     * A line that was replaced while we were away is saved with its ball. The missed balls already came with
     * their newest line, but the few before them did not, so ask for those again.
     */
    async function refillCommentary() {
      try {
        const answer = await getBalls(matchId, Math.max(0, refillAfter, lastSeq.current - MAX_REFILL))
        const lines = new Map<number, string>()
        for (const ball of answer.balls) {
          // This answer can be older than a message that came in the meantime. Then the message is right.
          if (ball.commentary !== null && !replacedLines.has(ball.seq)) lines.set(ball.seq, ball.commentary)
        }
        fillCommentary(lines)
      } catch {
        // The feed is complete without these lines. The next reconnect asks again.
      }
    }

    /** Only changes balls that we already have. It never adds one. */
    function fillCommentary(lines: Map<number, string>) {
      list = list.map((ball) => {
        const line = lines.get(ball.seq)
        return line === undefined || line === ball.commentary ? ball : { ...ball, commentary: line }
      })
      if (!catchingUp) setBalls(list)
    }

    // ---- Start and stop ----

    function onVisible() {
      if (document.visibilityState === 'visible') reconnectNow()
    }

    retryNow.current = reconnectNow
    window.addEventListener('online', reconnectNow)
    window.addEventListener('offline', connectionLost)
    document.addEventListener('visibilitychange', onVisible)
    const silenceTimer = window.setInterval(() => {
      if (isSilent()) connectionLost()
    }, CHECK_SILENCE_EVERY_MS)
    const slowTimer = window.setTimeout(() => {
      if (!loaded) showSaved()
    }, SLOW_LOAD_MS)
    connect()

    return () => {
      stopped = true
      dropSocket()
      clearTimeout(slowTimer)
      clearTimeout(retryTimer)
      clearTimeout(noticeTimer)
      clearInterval(silenceTimer)
      window.removeEventListener('online', reconnectNow)
      window.removeEventListener('offline', connectionLost)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [matchId])

  return {
    balls, liveMoment, details, status, hasConnected, caughtUp, skipped, fans, error, connections, overResult,
    leaderboard, chat, summaries, updatedAt,
    offline: status === 'offline' || showsSaved,
    retry: () => retryNow.current(),
  }
}
