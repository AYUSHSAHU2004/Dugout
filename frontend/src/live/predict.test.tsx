import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { LeaderboardRow, MyPredictions, OverRef, OverResult, Prediction } from '../types'
import Leaderboard from './Leaderboard'
import PredictPanel from './PredictPanel'
import { makeBall } from './testServer'
import { useLeaderboard } from './useLeaderboard'
import { usePredictions } from './usePredictions'

const NEXT = { run: 7, innings: 1, over: 13 }

/** What the fake server answers, and every request it got. */
let mine: MyPredictions
let rows: LeaderboardRow[]
let me: LeaderboardRow | undefined
let postAnswer: () => Promise<Response>
let requests: string[]
const onExpired = vi.fn()

beforeEach(() => {
  mine = { predictions: [], points: 0, exact: 0, played: 0 }
  rows = []
  me = undefined
  requests = []
  onExpired.mockClear()
  vi.stubGlobal('fetch', async (path: string, options: RequestInit) => {
    requests.push(`${options.method ?? 'GET'} ${path.split('/').at(-1)}`)
    if (options.method === 'POST') return postAnswer()
    if (path.endsWith('/leaderboard')) return Response.json({ leaderboard: rows, me })
    return Response.json(mine)
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function makePrediction(changes: Partial<Prediction> = {}): Prediction {
  return {
    ...NEXT, id: 1, matchId: 'demo', bucket: '6-10', status: 'open', points: null, overRuns: null,
    createdAt: '2026-01-01T00:00:00Z', ...changes,
  }
}

const makeRow = (rank: number, userId: number, name: string, points: number): LeaderboardRow =>
  ({ rank, userId, name, points, exact: 0, played: 1 })

type PageProps = {
  token?: string
  next?: OverRef
  started?: boolean
  connections?: number
  overResult?: OverResult | null
  broadcast?: LeaderboardRow[] | null
  offline?: boolean
}

/** The Predict tab as MatchPage puts it together. The fan has user id 5. */
function Page(props: PageProps) {
  const { token = 'token', next = NEXT, started = false, connections = 1, overResult = null, broadcast = null } = props
  const offline = props.offline ?? false
  const loggedIn = token !== ''
  const picks = usePredictions('demo', token || undefined, connections, overResult, onExpired)
  const board = useLeaderboard('demo', token || undefined, connections, broadcast)
  return (
    <>
      <p data-testid="news">{picks.news}</p>
      <PredictPanel
        matchId="demo" next={next} nextHasStarted={started} nextError={null} onRetryNext={() => {}}
        latest={makeBall(100, { ...NEXT, over: 12 })} loggedIn={loggedIn} offline={offline} picks={picks}
        pulse={{ pulse: null, error: null, retry: () => {} }}
      />
      <Leaderboard board={board} userId={loggedIn ? 5 : undefined} mine={picks.mine} offline={offline} />
    </>
  )
}

const settle = () => act(async () => {})
const bucketButton = (name: RegExp) => screen.getByRole('button', { name })

async function open(props: PageProps = {}) {
  const page = render(<Page {...props} />)
  await settle()
  return (changes: PageProps) => {
    page.rerender(<Page {...props} {...changes} />)
    return settle()
  }
}

test('without a login there is a link that leads back to this match', async () => {
  await open({ token: '' })
  expect(screen.getByRole('heading', { name: 'Over 13, innings 1' })).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Log in to predict' }).getAttribute('href')).toBe('/login?match=demo')
  expect(screen.queryByRole('button')).toBeNull()
  expect(requests).toEqual(['GET leaderboard'])
})

test('offline the buckets are locked and the text says why', async () => {
  const update = await open({ offline: true })
  fireEvent.click(bucketButton(/6–10/))
  await settle()
  expect(requests.filter((request) => request.startsWith('POST'))).toEqual([])
  expect(screen.getByText('You are offline. Predictions need internet. You can pick when you are back.')).toBeTruthy()
  await update({ offline: false })
  expect(bucketButton(/6–10/).getAttribute('aria-disabled')).toBe('false')
})

test('offline a guest reads that predictions need internet, instead of a login link that cannot work', async () => {
  const update = await open({ token: '', connections: 0, offline: true })
  expect(screen.getByText('You are offline. Predictions need internet.')).toBeTruthy()
  expect(screen.queryByRole('link')).toBeNull()
  await update({ offline: false })
  expect(screen.getByRole('link', { name: 'Log in to predict' })).toBeTruthy()
})

test('a screen reader hears what my tap did, but not the hint that changes with every over', async () => {
  const update = await open()
  const spoken = () => screen.getAllByRole('status').map((region) => region.textContent).join('')
  expect(spoken()).toBe('')
  await update({ started: true })
  expect(screen.getByText(/Locked: this over has started/)).toBeTruthy()
  expect(spoken()).toBe('')
  mine = { ...mine, predictions: [makePrediction()] }
  await update({ connections: 2 })
  expect(spoken()).toBe('Your pick is saved. It cannot be changed.')
})

test('a pick is sent once, then saved and shown', async () => {
  let answer = (_: Response) => {}
  postAnswer = () => new Promise((resolve) => (answer = resolve))
  await open()
  fireEvent.click(bucketButton(/6–10/))
  expect(bucketButton(/6–10/).textContent).toContain('Sending')
  fireEvent.click(bucketButton(/6–10/))
  fireEvent.click(bucketButton(/11\+/))

  mine = { ...mine, predictions: [makePrediction()] }
  await act(async () => answer(Response.json(makePrediction(), { status: 201 })))
  expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(1)
  expect(bucketButton(/6–10/).getAttribute('aria-pressed')).toBe('true')
  expect(bucketButton(/6–10/).textContent).toContain('Your pick')
  expect(screen.getByText('Your pick is saved. It cannot be changed.')).toBeTruthy()
  expect(screen.getByText('You picked 6–10')).toBeTruthy()

  fireEvent.click(bucketButton(/11\+/))
  expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(1)
})

test('after a network error the same pick can be tried again', async () => {
  postAnswer = async () => {
    throw new TypeError('Failed to fetch')
  }
  await open()
  fireEvent.click(bucketButton(/0–5/))
  await settle()
  expect(screen.getByRole('alert').textContent).toContain('Could not reach the server')

  postAnswer = async () => {
    mine = { ...mine, predictions: [makePrediction({ bucket: '0-5' })] }
    return Response.json(makePrediction({ bucket: '0-5' }), { status: 201 })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
  await settle()
  expect(bucketButton(/0–5/).getAttribute('aria-pressed')).toBe('true')
  expect(screen.queryByRole('alert')).toBeNull()
})

test('a locked over is explained, and stays explained when the next over opens', async () => {
  postAnswer = async () => Response.json({ error: 'PREDICTION_LOCKED', message: 'Too late.' }, { status: 409 })
  const update = await open()
  fireEvent.click(bucketButton(/0–5/))
  await settle()
  expect(screen.getByRole('alert').textContent).toBe('Too late.')

  await update({ started: true })
  expect(screen.getByText(/Locked: this over has started/)).toBeTruthy()
  expect(bucketButton(/0–5/).getAttribute('aria-disabled')).toBe('true')

  await update({ next: { ...NEXT, over: 14 } })
  expect(screen.getByRole('alert').textContent).toBe('Too late.')
  expect(bucketButton(/0–5/).getAttribute('aria-disabled')).toBe('false')
})

test('a pick that was already made elsewhere is loaded', async () => {
  await open()
  mine = { ...mine, predictions: [makePrediction({ bucket: '11+' })] }
  postAnswer = async () => Response.json({ error: 'ALREADY_PREDICTED', message: 'Already.' }, { status: 409 })
  fireEvent.click(bucketButton(/0–5/))
  await settle()
  expect(bucketButton(/11\+/).getAttribute('aria-pressed')).toBe('true')
})

test('an expired login is reported', async () => {
  postAnswer = async () => Response.json({ error: 'UNAUTHORIZED', message: 'Log in.' }, { status: 401 })
  await open()
  fireEvent.click(bucketButton(/0–5/))
  await settle()
  expect(onExpired).toHaveBeenCalledTimes(1)
})

test('after an over the result comes from the server and is announced', async () => {
  mine = { ...mine, predictions: [makePrediction({ id: 2, over: 14 }), makePrediction()] }
  const update = await open({ next: { ...NEXT, over: 15 } })
  expect(screen.getAllByText('Waiting')).toHaveLength(2)

  mine = {
    predictions: [
      makePrediction({ id: 2, over: 14, status: 'void', points: 0 }),
      makePrediction({ status: 'scored', points: 3, overRuns: 12 }),
    ],
    points: 3, exact: 0, played: 1,
  }
  const overResult: OverResult = { ...NEXT, type: 'over_result', matchId: 'demo', runs: 12, bucket: '11+' }
  await update({ overResult })
  expect(screen.getByText('+3 Close')).toBeTruthy()
  expect(screen.getByText('Void')).toBeTruthy()
  expect(screen.getByTestId('news').textContent).toBe(
    'Over 14, innings 1 was never bowled, so your pick is void. Over 13, innings 1 brought 12 runs. You get 3 points.',
  )

  // Nothing is open any more, so the next over asks nothing.
  const before = requests.length
  await update({ overResult: { ...overResult, over: 14 } })
  expect(requests).toHaveLength(before)
})

test('the leaderboard is fetched once per connection and otherwise follows the broadcasts', async () => {
  rows = [makeRow(1, 4, 'Asha', 20), makeRow(2, 5, 'Me', 10)]
  const count = () => requests.filter((request) => request === 'GET leaderboard').length
  const update = await open()
  const names = () => screen.getAllByRole('row').slice(1).map((row) => row.textContent)
  expect(names()).toEqual(['1Asha2001', '2YouMe1001'])

  const broadcast = [makeRow(1, 5, 'Me', 30), makeRow(2, 4, 'Asha', 20)]
  await update({ broadcast })
  expect(names()).toEqual(['1YouMe3001', '2Asha2001'])
  expect(count()).toBe(1)

  rows = [makeRow(1, 4, 'Asha', 40)]
  await update({ broadcast, connections: 2 })
  expect(names()).toEqual(['1Asha4001'])
  expect(count()).toBe(2)
})

test('a fan outside the top 50 still sees their points', async () => {
  rows = [makeRow(1, 4, 'Asha', 20)]
  me = makeRow(73, 5, 'Me', 3)
  mine = { predictions: [], points: 3, exact: 0, played: 1 }
  const update = await open()
  expect(screen.getByText('You are number 73 with 3 points.')).toBeTruthy()
  await update({ broadcast: [makeRow(1, 4, 'Asha', 30)] })
  expect(screen.getByText('You are outside the top 50 with 3 points.')).toBeTruthy()
})

test('an empty leaderboard says so', async () => {
  await open()
  const section = screen.getByRole('region', { name: 'Leaderboard' })
  expect(within(section).getByText(/Nobody has a result yet/)).toBeTruthy()
  expect(within(section).queryByRole('table')).toBeNull()
})
