import { expect, test } from 'vitest'
import { lastFinished, sentenceAbout, storyOf } from './story'
import { extra, hit, makeMatch, out, times } from './testMatch'
import { makeSummary } from './testServer'

/** Two overs a side with everything in them. A: 1 1 W 4 6 wd(2) 0 | nb+4 b(1) W(run out) 1 0 6 6 */
const FIRST = [
  hit(1), hit(1), out('caught', 'A1', { bowler: 'B7' }), hit(4, { batter: 'A3' }), hit(6, { batter: 'A3' }), extra('wide', 2),
  hit(0, { batter: 'A3' }),
  { ...extra('noball', 1, 4), bowler: 'B8' }, { ...extra('bye', 1), bowler: 'B8' }, out('run_out', 'A2', { bowler: 'B8' }),
  hit(1, { bowler: 'B8' }), hit(0, { bowler: 'B8' }), hit(6, { bowler: 'B8' }), hit(6, { bowler: 'B8' }),
]

test('win by runs, with numbers that equal the stored score', () => {
  const balls = makeMatch(3, 101, FIRST, [...times(11, hit(1)), hit(4)])
  const story = storyOf(lastFinished(balls)!)
  const { first, second } = story.match
  expect([first.score.runs, first.score.wickets, second.score.runs]).toEqual([33, 2, 15])
  expect([story.winner, story.margin]).toEqual(['Team A', '18 runs'])
  // A wide is no ball faced, a bye is no run of the batter, and the no ball counts for both.
  expect(story.topBatter).toMatchObject({ name: 'A1', team: 'Team A', runs: 19, balls: 10, fours: 1, sixes: 2 })
  // The run-out is nobody's wicket, and the bye is nobody's run.
  expect(story.bestBowler).toMatchObject({ name: 'B7', team: 'Team B', wickets: 1, runs: 14, legalBalls: 6 })
  expect(story.bestOver).toMatchObject({ innings: 1, over: 2, runs: 19, wickets: 1 })
  expect(story.bestOver!.balls).toHaveLength(7)
})

test('win by wickets', () => {
  const story = storyOf(makeMatch(1, 1, times(6, hit(1)), [hit(1), out('bowled', 'B1'), hit(6)]))
  expect([story.winner, story.margin]).toEqual(['Team B', '9 wickets'])
})

test('a tie has no winner and no margin', () => {
  const story = storyOf(makeMatch(1, 1, [hit(4)], [hit(4)]))
  expect([story.winner, story.margin]).toEqual([null, null])
})

test('all out on both sides', () => {
  const story = storyOf(lastFinished(makeMatch(1, 1, [hit(6), ...times(10, out('bowled'))], [hit(2), ...times(10, out('lbw', 'B1'))]))!)
  expect([story.match.first.score.wickets, story.match.second.score.wickets]).toEqual([10, 10])
  expect([story.winner, story.margin]).toEqual(['Team A', '4 runs'])
  expect(story.bestBowler).toMatchObject({ name: 'A7', wickets: 10, runs: 2 })
})

test('only run-outs: there is no best bowler', () => {
  const story = storyOf(makeMatch(1, 1, [hit(1), out('run_out')], [hit(0), out('run_out', 'B1')]))
  expect(story.bestBowler).toBeNull()
  expect(story.turningPoint).toMatchObject({ innings: 1, over: 1, wickets: 1 })
})

test('parts without data are null', () => {
  const story = storyOf(makeMatch(1, 1, [extra('wide', 1)], [extra('wide', 2)]))
  expect(story).toMatchObject({ topBatter: null, bestBowler: null, turningPoint: null, players: [], winner: 'Team B' })
  expect(story.bestOver).toMatchObject({ innings: 2, runs: 2 })
})

test('turning point: 10 for each wicket plus the distance from the average over', () => {
  // Overs of 6, 24 and 0 runs with a wicket. The average is 10, so they are worth 4, 14 and 20.
  const first = [...times(6, hit(1)), ...times(6, hit(4)), ...times(5, hit(0)), out('bowled')]
  const { turningPoint, bestOver } = storyOf(makeMatch(1, 1, first, [hit(0)]))
  expect(turningPoint).toMatchObject({ innings: 1, over: 3, runs: 0, wickets: 1, average: 10, swing: 20 })
  expect(bestOver).toMatchObject({ over: 2, runs: 24 })
})

test('with the same runs, fewer balls and fewer runs given away come first', () => {
  const first = [hit(4), hit(0), out('bowled', 'A1'), hit(4, { batter: 'A3' }), out('bowled', 'A3', { bowler: 'B8', batter: 'A3' })]
  const story = storyOf(makeMatch(1, 1, first, [hit(0)]))
  expect(story.topBatter).toMatchObject({ name: 'A3', runs: 4, balls: 2 })
  expect(story.bestBowler).toMatchObject({ name: 'B8', wickets: 1, runs: 0 })
})

test('no story if any ball is missing, if the sums differ, or if only an older match is complete', () => {
  const balls = makeMatch(1, 1, FIRST, times(12, hit(1)))
  const next = makeMatch(2, balls.length + 1, [hit(1), hit(1)], times(3, hit(1)))
  expect(lastFinished(balls)).toEqual(balls)
  expect(lastFinished([...balls, next[0]])).toEqual(balls)
  for (const i of [0, 5, 13, 14, balls.length - 1]) expect(lastFinished([...balls.toSpliced(i, 1), next[0]]), `without ball ${i}`).toBeNull()
  expect(lastFinished(balls.slice(0, -1))).toBeNull()
  expect(lastFinished([{ ...balls[0], runs: 2 }, ...balls.slice(1)])).toBeNull()
  // Match 2 has ended, but its first ball is not here. So match 1 is not offered as the last one.
  expect(lastFinished([...balls, ...next.slice(1)])).toBeNull()
  expect(lastFinished([...balls, ...makeMatch(3, 100, [hit(1)], [hit(1)]).slice(0, 1)])).toBeNull()
  expect(lastFinished([])).toBeNull()
})

test('the sentence of the summary is only used for the same match, innings and player', () => {
  const summaries = [makeSummary(6)] // Run 1, innings 1, about A1 and B7.
  expect(sentenceAbout(summaries, 1, { innings: 1, name: 'A1' }, 'top_batter')).toContain('A1 made 45 runs')
  expect(sentenceAbout(summaries, 1, { innings: 1, name: 'A3' }, 'top_batter')).toBeNull()
  expect(sentenceAbout(summaries, 1, { innings: 2, name: 'A1' }, 'top_batter')).toBeNull()
  expect(sentenceAbout(summaries, 2, { innings: 1, name: 'A1' }, 'top_batter')).toBeNull()
})
