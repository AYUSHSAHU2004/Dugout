// The JSON the server sends. The names are part of the API contract, so never change them.

export type Score = {
  battingTeam: string
  runs: number
  wickets: number
  overs: string
  runRate: number
  target: number | null
}

export type Wicket = { playerOut: string; kind: string; fielder: string | null }

export type Ball = {
  type: 'ball'
  matchId: string
  seq: number
  run: number
  innings: number
  over: number
  ballInOver: number
  legal: boolean
  batter: string
  nonStriker: string
  bowler: string
  runsBat: number
  extras: number
  extraType: 'wide' | 'noball' | 'bye' | 'legbye' | null
  runs: number
  wicket: Wicket | null
  shot: string
  zone: string
  score: Score
  commentary: string | null
  ts: string
}

export type BallsResponse = { balls: Ball[]; oldestSeq: number; latestSeq: number }

export type BatterLine = {
  name: string
  runs: number
  balls: number
  fours: number
  sixes: number
  howOut: string | null
}

export type BowlerLine = { name: string; overs: string; runs: number; wickets: number; economy: number }

export type InningsCard = {
  innings: number
  battingTeam: string
  runs: number
  wickets: number
  overs: string
  runRate: number
  extras: number
  batting: BatterLine[]
  bowling: BowlerLine[]
}

export type MatchDetails = {
  match: { id: string; title: string; teams: string[]; status: string; score: Score; lastSeq: number }
  result: string | null
  striker: string
  nonStriker: string
  bowler: string
  scorecard: InningsCard[]
}

export type User = { id: number; email: string; name: string; role: 'fan' | 'admin' }

export type Session = { token: string; user: User }
