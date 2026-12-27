import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Bucket, OverRef, Pulse } from '../types'
import PulseCard from './PulseCard'
import { makeBall } from './testServer'
import { usePulse } from './usePulse'

const OVER = { run: 7, innings: 1, over: 12 }

/** What the fake server answers, and every address it was asked for. */
let answer: (path: string) => Promise<Response>
let requests: string[]

beforeEach(() => {
  requests = []
  vi.stubGlobal('fetch', async (path: string) => {
    requests.push(path)
    return answer(path)
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function makePulse(low: number, middle: number, high: number, over: OverRef = OVER): Pulse {
  return { ...over, fans: low + middle + high, picks: { '0-5': low, '6-10': middle, '11+': high } }
}

const answerWith = (pulse: Pulse) => (answer = async () => Response.json(pulse))

type PageProps = { over?: OverRef; seq?: number; visible?: boolean; connections?: number; offline?: boolean; mine?: Bucket }

/** The card and its hook as the match page puts them together. Every new seq is a new ball. */
function Page({ over = OVER, seq = 1, visible = true, connections = 1, offline = false, mine }: PageProps) {
  const latest = makeBall(seq, over)
  const pulse = usePulse('demo', latest, visible, connections)
  return visible ? <PulseCard over={latest} pulse={pulse} myBucket={mine} offline={offline} /> : null
}

const settle = () => act(async () => {})

async function open(props: PageProps = {}) {
  const page = render(<Page {...props} />)
  await settle()
  return (changes: PageProps) => {
    page.rerender(<Page {...props} {...changes} />)
    return settle()
  }
}

/** The text of each of the three rows. */
const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent)
const widths = () =>
  screen.getAllByRole('listitem').map((row) => row.querySelector<HTMLElement>('[style]')!.style.width)

test('three bars with percentages and counts, the total, and my own pick in words', async () => {
  answerWith(makePulse(2, 5, 1))
  await open({ mine: '6-10' })
  expect(requests).toEqual(['/api/matches/demo/predictions/pulse?innings=1&over=12'])
  expect(screen.getByText('Over 12, innings 1: 8 fans')).toBeTruthy()
  expect(rows()).toEqual(['0–5 runs25%, 2 fans', '6–10 runs✓ Your pick63%, 5 fans', '11+ runs13%, 1 fan'])
  expect(widths()).toEqual(['25%', '62.5%', '12.5%'])
})

test('without a pick of my own nothing is marked', async () => {
  answerWith(makePulse(2, 5, 1))
  await open()
  expect(screen.queryByText(/Your pick/)).toBeNull()
})

test('with fewer than 5 fans there are only counts, and from 5 on also percentages', async () => {
  answerWith(makePulse(1, 2, 0))
  const update = await open()
  expect(rows()).toEqual(['0–5 runs1 of 3 fans', '6–10 runs2 of 3 fans', '11+ runs0 of 3 fans'])

  const next = { ...OVER, over: 13 }
  answerWith(makePulse(1, 0, 0, next))
  await update({ over: next })
  expect(rows()[0]).toBe('0–5 runs1 of 1 fan')

  const later = { ...OVER, over: 14 }
  answerWith(makePulse(5, 0, 0, later))
  await update({ over: later })
  expect(rows()[0]).toBe('0–5 runs100%, 5 fans')
})

test('an over without picks says so, with three empty bars', async () => {
  answerWith(makePulse(0, 0, 0))
  await open()
  expect(screen.getByText('Over 12, innings 1. No picks this over.')).toBeTruthy()
  expect(rows()).toEqual(['0–5 runs0 fans', '6–10 runs0 fans', '11+ runs0 fans'])
  expect(widths()).toEqual(['0px', '0px', '0px'])
})

test('it asks once for each over, and not again for every ball or when the tab is opened again', async () => {
  answerWith(makePulse(1, 0, 0))
  const update = await open({ visible: false })
  expect(requests).toHaveLength(0)
  await update({ visible: true })
  await update({ seq: 2 })
  await update({ seq: 3, connections: 2 })
  await update({ visible: false })
  await update({ visible: true })
  expect(requests).toHaveLength(1)
  expect(screen.queryByRole('status')).toBeNull()

  for (const over of [{ run: 7, innings: 2, over: 12 }, { run: 8, innings: 2, over: 12 }]) {
    answerWith(makePulse(0, 4, 0, over))
    await update({ over, seq: 4, visible: true })
    expect(rows()[1]).toBe('6–10 runs4 of 4 fans')
  }
  expect(requests).toHaveLength(3)
})

test('the picks of the over before are never shown for the new over', async () => {
  answerWith(makePulse(3, 0, 0))
  const update = await open()
  const late: ((response: Response) => void)[] = []
  answer = () => new Promise((resolve) => late.push(resolve))
  await update({ over: { ...OVER, over: 13 } })
  expect(screen.getByText('Over 13, innings 1')).toBeTruthy()
  expect(screen.getByText('Loading how fans picked')).toBeTruthy()

  // Over 14 begins before the answer for over 13 is there.
  await update({ over: { ...OVER, over: 14 } })
  await act(async () => late[0](Response.json(makePulse(9, 9, 9, { ...OVER, over: 13 }))))
  expect(screen.getByText('Loading how fans picked')).toBeTruthy()
  await act(async () => late[1](Response.json(makePulse(0, 0, 2, { ...OVER, over: 14 }))))
  expect(rows()[2]).toBe('11+ runs2 of 2 fans')
})

test('an error can be tried again, by hand or by a reconnect', async () => {
  const failing = async () => {
    throw new TypeError('Failed to fetch')
  }
  answer = failing
  const update = await open()
  expect(screen.getByRole('alert').textContent).toContain('Could not load how fans picked. Could not reach the server')
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Try again' })))
  expect(requests).toHaveLength(2)
  answerWith(makePulse(1, 1, 0))
  await update({ connections: 2 })
  expect(screen.queryByRole('alert')).toBeNull()
  expect(rows()).toHaveLength(3)
})

test('if the server is already in the next match, the card waits for the first ball of it', async () => {
  answer = async () => Response.json({ error: 'OVER_NOT_LOCKED', message: 'Not yet.' }, { status: 409 })
  const update = await open()
  expect(screen.queryByRole('alert')).toBeNull()
  expect(screen.getByText('Loading how fans picked')).toBeTruthy()

  const first = { run: 8, innings: 1, over: 1 }
  answerWith(makePulse(1, 0, 0, first))
  await update({ over: first })
  expect(rows()[0]).toBe('0–5 runs1 of 1 fan')
})

test('offline it says so, but keeps what is already there', async () => {
  answerWith(makePulse(1, 0, 0))
  const update = await open({ connections: 0, offline: true })
  expect(screen.getByText('You are offline. This loads when you are back.')).toBeTruthy()
  expect(requests).toHaveLength(0)
  await update({ connections: 1, offline: false })
  expect(rows()).toHaveLength(3)
  await update({ connections: 1, offline: true })
  expect(rows()).toHaveLength(3)
})
