import type {
  AskAnswer,
  Ball,
  BallsResponse,
  Bucket,
  ChatMessage,
  InningsSummary,
  LeaderboardAnswer,
  MatchDetails,
  MyPredictions,
  OverRef,
  OversAnswer,
  Prediction,
  Pulse,
  Session,
} from './types'

const TIMEOUT_MS = 10_000

/** Every failed request ends up as one of these. status is 0 if the server could not be reached. */
export class ApiError extends Error {
  status: number
  code: string
  retryAfter: number | null // Seconds to wait, if the server said so.

  constructor(status: number, code: string, message: string, retryAfter: number | null = null) {
    super(message)
    this.status = status
    this.code = code
    this.retryAfter = retryAfter
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response
  let body
  try {
    response = await fetch(path, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) })
    // A proxy may answer with HTML while the server restarts. Then there is no JSON to read.
    body = await response.json().catch(() => null)
  } catch {
    throw new ApiError(0, 'NETWORK', 'Could not reach the server. Check your connection and try again.')
  }
  if (!response.ok || body === null) {
    throw new ApiError(
      response.status,
      body?.error ?? 'UNAVAILABLE',
      body?.message ?? 'The server is not available right now. Please try again.',
      Number(response.headers.get('Retry-After')) || null,
    )
  }
  return body
}

function tokenHeader(token?: string): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function post<T>(path: string, body: object, token?: string): Promise<T> {
  const headers = { 'Content-Type': 'application/json', ...tokenHeader(token) }
  return request(path, { method: 'POST', headers, body: JSON.stringify(body) })
}

function matchPath(matchId: string) {
  return `/api/matches/${encodeURIComponent(matchId)}`
}

export function getMatch(matchId: string) {
  return request<MatchDetails>(matchPath(matchId))
}

/** The scorecard as it was after a ball of the current run. Public. */
export function getScorecardAt(matchId: string, seq: number) {
  return request<MatchDetails>(`${matchPath(matchId)}/scorecard?atSeq=${seq}`)
}

/** The current run, over by over. Public. */
export function getOvers(matchId: string) {
  return request<OversAnswer>(`${matchPath(matchId)}/overs`)
}

/** The balls after since, oldest first. */
export function getBalls(matchId: string, since: number) {
  return request<BallsResponse>(`${matchPath(matchId)}/balls?since=${since}`)
}

export function signup(email: string, password: string, name: string) {
  return post<Session>('/api/auth/signup', { email, password, name })
}

export function login(email: string, password: string) {
  return post<Session>('/api/auth/login', { email, password })
}

/** The server works out the run, so it is not sent. */
export function predict(matchId: string, { innings, over }: OverRef, bucket: Bucket, token: string) {
  return post<Prediction>(`${matchPath(matchId)}/predictions`, { innings, over, bucket }, token)
}

export function getMyPredictions(matchId: string, token: string) {
  return request<MyPredictions>(`${matchPath(matchId)}/predictions/me`, { headers: tokenHeader(token) })
}

/** How the fans picked for an over of the current run. Public. 409 while the over can still be picked. */
export function getPulse(matchId: string, { innings, over }: OverRef) {
  return request<Pulse>(`${matchPath(matchId)}/predictions/pulse?innings=${innings}&over=${over}`)
}

/** Public. With a token, the answer also has the fan's own row. */
export function getLeaderboard(matchId: string, token?: string) {
  return request<LeaderboardAnswer>(`${matchPath(matchId)}/leaderboard`, { headers: tokenHeader(token) })
}

/** The newest 50 messages, oldest first. Public. */
export function getChat(matchId: string) {
  return request<{ messages: ChatMessage[] }>(`${matchPath(matchId)}/chat`)
}

/** The newest summaries, oldest first. Public. */
export function getSummaries(matchId: string) {
  return request<{ summaries: InningsSummary[] }>(`${matchPath(matchId)}/summary`)
}

export function sendChat(matchId: string, text: string, token: string) {
  return post<ChatMessage>(`${matchPath(matchId)}/chat`, { text }, token)
}

/** Public. With a token, the limit of 10 questions a minute counts for the fan and not for the IP. */
export function ask(matchId: string, question: string, token?: string) {
  return post<AskAnswer>(`${matchPath(matchId)}/ask`, { question }, token)
}

export function simulate(matchId: string, count: number, token: string) {
  return post<{ balls: Ball[] }>(`${matchPath(matchId)}/simulate`, { count }, token)
}
