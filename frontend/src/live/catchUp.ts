import type { Ball, Score } from '../types'

const MIN_BALLS = 6 // One over. Whoever missed less sees it in the feed at a glance.

/** What was missed of one innings. from is null if the fan saw no ball of this innings before. */
export type Part = {
  run: number
  innings: number
  battingTeam: string
  runs: number
  playersOut: string[]
  from: Score | null
  to: Score
}

/** change says if the innings or the match is another one than before. "long" means that balls in between are not here. */
export type Missed = { type: 'missed'; balls: number; firstSeq: number; change: 'innings' | 'match' | null; parts: Part[] }
export type CatchUp = Missed | { type: 'long'; score: Score }

/** Adds up the balls after lastSeen, each innings alone. null if that is not worth a card. */
export function catchUpOf(lastSeen: Ball, balls: Ball[]): CatchUp | null {
  const missed = balls.filter((ball) => ball.seq > lastSeen.seq)
  if (missed.length === 0) return null
  const newest = missed[missed.length - 1]
  // After a reset the feed starts later than the fan stopped. A sum would leave out the balls in between.
  if (missed[0].seq > lastSeen.seq + 1) return { type: 'long', score: newest.score }
  if (missed.length < MIN_BALLS) return null

  const parts: Part[] = []
  for (const ball of missed) {
    let part = parts.at(-1)
    if (!part || !sameInnings(part, ball)) {
      const { run, innings, score } = ball
      const from = sameInnings(lastSeen, ball) ? lastSeen.score : null
      part = { run, innings, battingTeam: score.battingTeam, runs: 0, playersOut: [], from, to: score }
      parts.push(part)
    }
    part.runs += ball.runs
    if (ball.wicket) part.playersOut.push(ball.wicket.playerOut)
    part.to = ball.score
  }
  const change = newest.run !== lastSeen.run ? 'match' : newest.innings !== lastSeen.innings ? 'innings' : null
  return { type: 'missed', balls: missed.length, firstSeq: missed[0].seq, change, parts }
}

type InningsRef = { run: number; innings: number }

function sameInnings(a: InningsRef, b: InningsRef): boolean {
  return a.run === b.run && a.innings === b.innings
}

// ---- The words ----

export const LONG_TEXT = "You were away a long time. Here's the match now"

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export const missedText = (balls: number) => `You missed ${count(balls, 'ball')}`

/** Empty if the fan is still in the same innings. */
export function changeText({ change, parts }: Missed): string {
  if (change === null) return ''
  return change === 'match' ? 'A new match has started.' : `Innings ${parts[parts.length - 1].innings} has started.`
}

/** "Innings 1", or "New match, innings 1" if there was a change of match. */
export function inningsText({ change, parts }: Missed, part: Part): string {
  if (change !== 'match') return `Innings ${part.innings}`
  const isNew = part.run === parts[parts.length - 1].run
  return `${isNew ? 'New' : 'Earlier'} match, innings ${part.innings}`
}

/** "23 runs, 2 wickets: Max Nettle, Zayd Corrin" */
export function partText({ runs, playersOut }: Part): string {
  const wickets = playersOut.length === 0 ? 'no wicket' : `${count(playersOut.length, 'wicket')}: ${playersOut.join(', ')}`
  return `${count(runs, 'run')}, ${wickets}`
}

/** The innings the fan left and the one now. After hours there can be more in between, too many for a card. */
export function shownParts(parts: Part[]): Part[] {
  return parts.length > 2 ? [parts[0], parts[parts.length - 1]] : parts
}

/** The whole card as one text, for screen readers. */
export function spokenText(catchUp: CatchUp): string {
  const spoken = (score: Score) => `${score.battingTeam} ${score.runs} for ${score.wickets}`
  if (catchUp.type === 'long') return `${LONG_TEXT}: ${spoken(catchUp.score)}.`
  const parts = shownParts(catchUp.parts).map((part) => {
    const then = part.from ? `, it was ${part.from.runs} for ${part.from.wickets}` : ''
    const where = catchUp.change ? `${inningsText(catchUp, part)}: ` : ''
    return `${where}${partText(part)}. ${spoken(part.to)}${then}.`
  })
  return [`${missedText(catchUp.balls)}.`, changeText(catchUp), ...parts].filter(Boolean).join(' ')
}
