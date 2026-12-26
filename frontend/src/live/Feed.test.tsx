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
