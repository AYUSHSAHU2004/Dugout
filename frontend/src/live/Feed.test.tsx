import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import Feed, { feedRows } from './Feed'
import { makeBall } from './testServer'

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
  feedRows(balls).map((row) => (row.type === 'ball' ? row.ball.seq : `over ${row.last.over}: ${row.runs}`))

test('newest first, with the total above every finished over', () => {
  expect(describeRows(makeBalls(8))).toEqual([8, 7, 'over 1: 6', 6, 5, 4, 3, 2, 1])
  expect(describeRows(makeBalls(6))[0]).toBe('over 1: 6')
})

test('an over that is only partly loaded has no total', () => {
  expect(describeRows(makeBalls(8).slice(2))).toEqual([8, 7, 'over 1: null', 6, 5, 4, 3])
})

test('at most 300 rows are drawn', () => {
  render(<Feed balls={makeBalls(600)} skipped={false} />)
  expect(screen.getAllByRole('listitem')).toHaveLength(300)
})

test('the plain result comes first and the AI line below it, outside of any live region', () => {
  const six = makeBall(1, { runsBat: 6, runs: 6, zone: 'long-on', commentary: 'That is a huge six.' })
  const out = makeBall(2, { wicket: { playerOut: 'A1', kind: 'caught', fielder: 'B3' }, commentary: 'Safe hands.' })
  const plain = makeBall(3, { commentary: null })
  const { rerender } = render(<Feed balls={[six, out, plain]} skipped={false} />)
  const text = (seq: number) => document.querySelector(`[data-seq="${seq}"]`)!.textContent!
  expect(text(1)).toMatch(/SIX, long-on.*That is a huge six\./)
  // The facts of a wicket do not depend on the AI line.
  expect(text(2)).toMatch(/WICKET, caught.*A1 is caught by B3.*Safe hands\./)
  expect(text(3)).toContain('Push, covers')
  expect(screen.getByText('Safe hands.').closest('[aria-live], [role=status], [role=log], [role=alert]')).toBeNull()

  rerender(<Feed balls={[{ ...six, commentary: 'Gone, all the way.' }, out, plain]} skipped={false} />)
  expect(text(1)).toContain('Gone, all the way.')
  expect(text(1)).not.toContain('huge')
})

test('new balls wait behind a button while the fan reads further down', () => {
  const balls = makeBalls(13)
  const shown = () => document.querySelectorAll('[data-seq]').length
  const { rerender } = render(<Feed balls={balls.slice(0, 10)} skipped={false} />)
  scrollPage(500)
  rerender(<Feed balls={balls} skipped={false} />)
  expect(shown()).toBe(10)

  fireEvent.click(screen.getByRole('button', { name: '3 new balls' }))
  expect(shown()).toBe(13)
  expect(screen.queryByRole('button')).toBeNull()
})
