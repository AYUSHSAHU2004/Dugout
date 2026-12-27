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
  match: {
    id: string
    title: string
    teams: string[]
    status: string
    score: Score
    lastSeq: number
    nextPrediction: OverRef
  }
  result: string | null
  striker: string
  nonStriker: string
  bowler: string
  scorecard: InningsCard[]
}

/** One over. runs includes extras. The totals are the score at the end of this over. */
export type OverSummary = {
  over: number
  runs: number
  wickets: number
  extras: number
  legalBalls: number
  totalRuns: number
  totalWickets: number
}

/** The overs of an innings that have at least one ball. target is null in innings 1. */
export type InningsOvers = { innings: number; battingTeam: string; target: number | null; overs: OverSummary[] }

/** The numbers behind the charts, for the current run. */
export type OversAnswer = { run: number; lastSeq: number; innings: InningsOvers[] }

/** An over of one run. The server names the next one that can be predicted. */
export type OverRef = { run: number; innings: number; over: number }

export type Bucket = '0-5' | '6-10' | '11+'

export type Prediction = OverRef & {
  id: number
  matchId: string
  bucket: Bucket
  status: 'open' | 'scored' | 'void'
  points: number | null
  overRuns: number | null
  createdAt: string
}

/** The newest predictions first. The totals count all of them. */
export type MyPredictions = { predictions: Prediction[]; points: number; exact: number; played: number }

/** How all fans together picked for one over that has started. */
export type Pulse = OverRef & { fans: number; picks: Record<Bucket, number> }

export type LeaderboardRow = {
  rank: number
  userId: number
  name: string
  points: number
  exact: number
  played: number
}

/** me is missing without a login, and before the first scored prediction. */
export type LeaderboardAnswer = { leaderboard: LeaderboardRow[]; me?: LeaderboardRow }

export type OverResult = OverRef & { type: 'over_result'; matchId: string; runs: number; bucket: Bucket }

/** afterSeq is the last ball of the innings. source says who wrote the text: the AI or a template. */
export type InningsSummary = {
  type: 'innings_summary'
  matchId: string
  run: number
  innings: number
  afterSeq: number
  battingTeam: string
  runs: number
  wickets: number
  overs: string
  outcome: string
  highlights: { kind: string; text: string; source: 'ai' | 'template' }[]
}

export type ChatMessage = {
  id: number
  matchId: string
  userId: number
  name: string
  text: string
  createdAt: string
}

/** grounded is false if the question was not answered. asOfSeq is the last ball the answer knows about. */
export type AskAnswer = { answer: string; grounded: boolean; intent: string | null; asOfSeq: number }

export type User = { id: number; email: string; name: string; role: 'fan' | 'admin' }

export type Session = { token: string; user: User }
