import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import Feed, { feedRows } from './Feed'
import { makeBall, makeSummary } from './testServer'

beforeEach(() => {
  vi.stubGlobal('scrollTo', () => scrollPage(0))
})

afterEach(() => {
  cleanup()
  scrollPage(0)
  vi.unstubAllGlobals()
})

function scrollPage(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  act(() => {
    window.dispatchEvent(new Event('scroll'))
  })
}

/** Overs of 6 balls with 1 run each, starting with ball 1. */
function makeBalls(count: number): Ball[] {
  return Array.from({ length: count }, (_, i) => {
    const seq = i + 1
    const score = { battingTeam: 'Team A', runs: seq, wickets: 0, overs: `${Math.floor(seq / 6)}.${seq % 6}`, runRate: 6, target: null }
    return makeBall(seq, { over: Math.floor(i / 6) + 1, ballInOver: (i % 6) + 1, score })
  })
}

const describeRows = (balls: Ball[]) =>
  feedRows(balls, [makeSummary(6)]).map((row) => {
    if (row.type === 'summary' || row.type === 'story') return row.type
    return row.type === 'ball' ? row.ball.seq : `over ${row.last.over}: ${row.runs}`
  })

test('newest first, with the total above every finished over and the summary above the last ball of its innings', () => {
  expect(describeRows(makeBalls(8))).toEqual([8, 7, 'summary', 'over 1: 6', 6, 5, 4, 3, 2, 1])
  expect(describeRows(makeBalls(6)).slice(0, 2)).toEqual(['summary', 'over 1: 6'])
  // Its ball has not arrived yet.
  expect(describeRows(makeBalls(5))).toEqual([5, 4, 3, 2, 1])
})

test('an over that is only partly loaded has no total', () => {
  expect(describeRows(makeBalls(8).slice(2))).toEqual([8, 7, 'summary', 'over 1: null', 6, 5, 4, 3])
})

test('at most 300 rows are drawn', () => {
  render(<Feed teams={['Team A', 'Team B']} balls={makeBalls(600)} summaries={[]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(300)
})

test('the plain result comes first and the AI line below it, outside of any live region', () => {
  const six = makeBall(1, { runsBat: 6, runs: 6, zone: 'long-on', commentary: 'That is a huge six.' })
  const out = makeBall(2, { wicket: { playerOut: 'A1', kind: 'caught', fielder: 'B3' }, commentary: 'Safe hands.' })
  const plain = makeBall(3, { commentary: null })
  const { rerender } = render(<Feed teams={['Team A', 'Team B']} balls={[six, out, plain]} summaries={[]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  const text = (seq: number) => document.querySelector(`[data-seq="${seq}"]`)!.textContent!
  expect(text(1)).toMatch(/SIX, long-on.*That is a huge six\./)
  // The facts of a wicket do not depend on the AI line.
  expect(text(2)).toMatch(/WICKET, caught.*A1 is caught by B3.*Safe hands\./)
  expect(text(3)).toContain('Push, covers')
  expect(screen.getByText('Safe hands.').closest('[aria-live], [role=status], [role=log], [role=alert]')).toBeNull()

  rerender(<Feed teams={['Team A', 'Team B']} balls={[{ ...six, commentary: 'Gone, all the way.' }, out, plain]} summaries={[]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  expect(text(1)).toContain('Gone, all the way.')
  expect(text(1)).not.toContain('huge')
})

test('new balls wait behind a button while the fan reads further down', () => {
  const balls = makeBalls(13)
  const shown = () => document.querySelectorAll('[data-seq]').length
  const { rerender } = render(<Feed teams={['Team A', 'Team B']} balls={balls.slice(0, 10)} summaries={[]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  scrollPage(500)
  rerender(<Feed teams={['Team A', 'Team B']} balls={balls} summaries={[]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  expect(shown()).toBe(10)

  fireEvent.click(screen.getByRole('button', { name: '3 new balls' }))
  expect(shown()).toBe(13)
  expect(screen.queryByRole('button')).toBeNull()
})

test('the card shows the score, the outcome and all three highlights', () => {
  render(<Feed teams={['Team A', 'Team B']} balls={makeBalls(6)} summaries={[makeSummary(6)]} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />)
  const card = screen.getByTestId('innings-summary').textContent
  expect(card).toMatch(/Innings 1 summary.*Team A150\/7 \(20\.0\).*Team B need 151 to win/)
  expect(card).toMatch(/Top batterA1 made 45 runs.*Best bowlerB7 was superb.*Best overOver 5 brought 14 runs/)
})

test('a summary that arrives while the fan reads further down waits, and one that is shown stays', () => {
  const balls = makeBalls(12)
  const draw = (seqs: number[]) => <Feed teams={['Team A', 'Team B']} balls={balls} summaries={seqs.map(makeSummary)} skipped={false} catchUp={null} onCloseCatchUp={() => {}} />
  const { rerender } = render(draw([6]))
  scrollPage(500)
  rerender(draw([6, 12]))
  expect(screen.getAllByTestId('innings-summary')).toHaveLength(1)
  scrollPage(0)
  expect(screen.getAllByTestId('innings-summary')).toHaveLength(2)
})
