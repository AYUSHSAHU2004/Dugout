import type { Ball } from '../types'
import { impactOf } from './impact'
import { countBy, enoughBalls, enoughDismissals, inPhase, PHASES, perOver, sum, type Match } from './insights'
import { countText } from './predictionText'

/** What a batter did in some balls. A wide does not count as a ball faced. */
export type Batting = { runs: number; balls: number; out: boolean }

/** What a bowler did in some balls. Byes, leg byes and run-outs are not the bowler's. */
export type Bowling = { runs: number; legalBalls: number; wickets: number }

/** null if the player did not come in to bat. Somebody who only stood at the other end has 0 runs from 0 balls. */
export function battingOf(balls: Ball[], name: string): Batting | null {
  if (!balls.some((ball) => ball.batter === name || ball.nonStriker === name)) return null
  const faced = facedBy(balls, name)
  return {
    runs: sum(faced.map((ball) => ball.runsBat)),
    balls: faced.length,
    // Not only on a ball that was faced: the batter at the other end can be run out.
    out: balls.some((ball) => ball.wicket?.playerOut === name),
  }
}

/** null if the player did not bowl. */
export function bowlingOf(balls: Ball[], name: string): Bowling | null {
  const bowled = balls.filter((ball) => ball.bowler === name)
  if (bowled.length === 0) return null
  const isBye = (ball: Ball) => ball.extraType === 'bye' || ball.extraType === 'legbye'
  return {
    runs: sum(bowled.map((ball) => (isBye(ball) ? 0 : ball.runs))),
    legalBalls: bowled.filter((ball) => ball.legal).length,
    wickets: bowled.filter(isBowlersWicket).length,
  }
}

function facedBy(balls: Ball[], name: string): Ball[] {
  return balls.filter((ball) => ball.batter === name && ball.extraType !== 'wide')
}

function isBowlersWicket(ball: Ball): boolean {
  return ball.wicket !== null && ball.wicket.kind !== 'run_out'
}

/** One match of a player. */
export type Form = { run: number; batting: Batting | null; bowling: Bowling | null; points: number }

export function formOf(matches: Match[], name: string): Form[] {
  return matches.map(({ run, balls }) => ({
    run,
    batting: battingOf(balls, name),
    bowling: bowlingOf(balls, name),
    points: impactOf(balls).find((one) => one.name === name)?.points ?? 0,
  }))
}

/** "46*" is 46 and not out. */
export function runsText({ runs, out }: Batting): string {
  return `${runs}${out ? '' : '*'}`
}

export function strikeRate(runs: number, balls: number): string {
  return ((runs / balls) * 100).toFixed(1)
}

export function summaryOf(form: Form[]) {
  const batting = form.flatMap((match) => match.batting ?? [])
  const bowling = form.flatMap((match) => match.bowling ?? [])
  return {
    innings: batting.length,
    runs: sum(batting.map((one) => one.runs)),
    balls: sum(batting.map((one) => one.balls)),
    // With the same runs, not out is the higher score.
    highest: batting.toSorted((a, b) => b.runs - a.runs || Number(a.out) - Number(b.out)).at(0) ?? null,
    matchesBowled: bowling.length,
    wickets: sum(bowling.map((one) => one.wickets)),
    legalBalls: sum(bowling.map((one) => one.legalBalls)),
    runsConceded: sum(bowling.map((one) => one.runs)),
    // Most wickets, and with the same number the fewest runs.
    best: bowling.toSorted((a, b) => b.wickets - a.wickets || a.runs - b.runs).at(0) ?? null,
  }
}

const KIND_NAMES: Record<string, string> = { run_out: 'run out', hit_wicket: 'hit wicket' }
const kindName = (kind: string) => KIND_NAMES[kind] ?? kind

/** How the player got out. The shots leave out run-outs, because there the shot did not get anybody out. */
export function dismissalsOf(balls: Ball[], name: string) {
  const outs = balls.filter((ball) => ball.wicket?.playerOut === name)
  return {
    kinds: countBy(outs.map((ball) => ({ name: kindName(ball.wicket!.kind), count: 1 }))),
    shots: countBy(outs.filter(isBowlersWicket).map((ball) => ({ name: ball.shot, count: 1 }))),
  }
}

export function battingByPhase(balls: Ball[], name: string) {
  return PHASES.map((phase) => {
    const faced = facedBy(inPhase(balls, phase), name)
    return { name: phase.name, balls: faced.length, runs: sum(faced.map((ball) => ball.runsBat)) }
  })
}

/** Where the runs off the bat went. Zones without a run are left out. */
export function runsByZone(balls: Ball[], name: string) {
  return countBy(facedBy(balls, name).map((ball) => ({ name: ball.zone, count: ball.runsBat }))).filter((zone) => zone.count > 0)
}

/** Balls faced, runs off the bat, and wickets that belong to the bowler. */
export type Duel = { opponent: string; balls: number; runs: number; outs: number }

/** A batter against each bowler, or a bowler against each batter. Most balls first. */
export function duelsOf(balls: Ball[], name: string, role: 'batter' | 'bowler'): Duel[] {
  const own = balls.filter((ball) => ball[role] === name)
  const opponentOf = (ball: Ball) => (role === 'batter' ? ball.bowler : ball.batter)
  return [...new Set(own.map(opponentOf))]
    .map((opponent) => {
      const between = own.filter((ball) => opponentOf(ball) === opponent)
      const faced = between.filter((ball) => ball.extraType !== 'wide')
      return {
        opponent,
        balls: faced.length,
        runs: sum(faced.map((ball) => ball.runsBat)),
        outs: between.filter(isBowlersWicket).length,
      }
    })
    .sort((a, b) => b.balls - a.balls)
}

/**
 * At most two sentences about what happened, and none without enough balls. They only repeat numbers from above
 * and never say that somebody is good or bad at something.
 */
export function sentencesOf(balls: Ball[], name: string): string[] {
  const sentences: string[] = []

  const { kinds } = dismissalsOf(balls, name)
  const dismissals = sum(kinds.map((kind) => kind.count))
  if (enoughDismissals(dismissals)) {
    const how = kinds[0].name === 'run out' ? 'Run out' : `Out ${kinds[0].name}`
    sentences.push(`${how} in ${kinds[0].count} of the last ${dismissals} dismissals.`)
  }

  const wickets = balls.filter((ball) => ball.bowler === name && isBowlersWicket(ball))
  if (enoughDismissals(wickets.length)) {
    const [most] = countBy(wickets.map((ball) => ({ name: kindName(ball.wicket!.kind), count: 1 })))
    sentences.push(`${most.count} of the last ${wickets.length} wickets taken were ${most.name}.`)
  }

  const batting = battingOf(balls, name)
  const [zone] = runsByZone(balls, name)
  if (batting && enoughBalls(batting.balls) && zone) {
    const all = countText(batting.runs, 'run')
    sentences.push(`${zone.count} of ${all} off the bat went to one zone: ${zone.name}.`)
  }

  const bowling = bowlingOf(balls, name)
  if (bowling && enoughBalls(bowling.legalBalls)) {
    sentences.push(`Conceded ${perOver(bowling.runs, bowling.legalBalls)} runs an over from ${bowling.legalBalls} legal balls.`)
  }
  return sentences.slice(0, 2)
}
