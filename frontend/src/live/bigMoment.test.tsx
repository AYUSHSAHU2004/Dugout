import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import type { Ball } from '../types'
import { newsOf, useBigMoment } from './bigMoment'
import Tabs, { type Tab } from './Tabs'
import { makeBall } from './testServer'

afterEach(cleanup)

const score = { battingTeam: 'Team A', runs: 45, wickets: 3, overs: '5.2', runRate: 8, target: null }
const four = (seq: number) => makeBall(seq, { runsBat: 4, runs: 4, score })
const wicket = (seq: number) =>
  makeBall(seq, { runsBat: 0, runs: 0, score, wicket: { playerOut: 'A1', kind: 'caught', fielder: 'B3' } })

test('only wickets, boundaries and over ends have news', () => {
  expect(newsOf(four(1))).toBe('Four. A1, covers. Team A 45 for 3.')
  expect(newsOf(makeBall(1, { runsBat: 6, runs: 6, score }))).toBe('Six. A1, covers. Team A 45 for 3.')
  expect(newsOf(wicket(1))).toBe('Wicket. A1 is caught by B3. Team A 45 for 3.')
  const lastOfOver = { over: 6, score: { ...score, overs: '6.0' } }
  expect(newsOf(makeBall(1, lastOfOver))).toBe('End of over 6. Team A 45 for 3.')
  expect(newsOf({ ...wicket(1), ...lastOfOver })).toBe('Wicket. A1 is caught by B3. End of over 6. Team A 45 for 3.')

  expect(newsOf(makeBall(1))).toBe('')
  expect(newsOf(makeBall(1, { runsBat: 0, runs: 0 }))).toBe('')
  expect(newsOf(makeBall(1, { runsBat: 0, extras: 1, extraType: 'wide', legal: false }))).toBe('')
  // Four byes are no boundary off the bat, and are not celebrated either.
  expect(newsOf(makeBall(1, { runsBat: 0, extras: 4, extraType: 'bye', runs: 4 }))).toBe('')
})

test('the balls loaded with the page are no news, and a quiet ball keeps the last news', () => {
  const hook = renderHook(({ balls }: { balls: Ball[] }) => useBigMoment(balls)?.seq, {
    initialProps: { balls: [] as Ball[] },
  })
  const show = (...balls: Ball[]) => {
    act(() => hook.rerender({ balls }))
    return hook.result.current
  }
  const known = [wicket(1), four(2)]
  expect(show(...known)).toBeUndefined()
  expect(show(...known, four(3))).toBe(3)
  expect(show(...known, four(3), makeBall(4))).toBe(3)
  // A new commentary line for an old ball is no news.
  expect(show({ ...known[0], commentary: 'Gone!' }, known[1], four(3), makeBall(4))).toBe(3)
  // After a reconnect: only the last one that matters.
  expect(show(...known, four(3), makeBall(4), four(5), wicket(6), makeBall(7))).toBe(6)
})

test('the arrow keys, Home and End move between the tabs', () => {
  const tabs: Tab[] = ['Feed', 'Scorecard', 'Ask']
  let selected: Tab = 'Feed'
  const draw = () => <Tabs tabs={tabs} selected={selected} unreadChat={0} onSelect={(tab) => (selected = tab)} />
  const { rerender } = render(draw())
  const press = (key: string) => {
    fireEvent.keyDown(screen.getByRole('tablist'), { key })
    rerender(draw())
    expect(document.activeElement?.textContent).toBe(selected)
    expect(screen.getByRole('tab', { selected: true }).textContent).toBe(selected)
    return selected
  }
  expect(press('ArrowRight')).toBe('Scorecard')
  expect(press('End')).toBe('Ask')
  expect(press('ArrowRight')).toBe('Feed')
  expect(press('ArrowLeft')).toBe('Ask')
  expect(press('Home')).toBe('Feed')
  // Only one tab is reached with the Tab key.
  expect(screen.getAllByRole('tab').map((tab) => tab.tabIndex)).toEqual([0, -1, -1])
})
