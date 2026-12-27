import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import Feed from './Feed'
import { spokenText } from './catchUp'
import { bowl, makeBall, server, sockets, startFakeServer } from './testServer'
import { useCatchUp } from './useCatchUp'
import { useMatchSocket } from './useMatchSocket'

let visibility: DocumentVisibilityState

beforeEach(() => {
  vi.useFakeTimers()
  vi.spyOn(Math, 'random').mockReturnValue(0) // No random part in the waiting time.
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility)
  localStorage.clear()
  startFakeServer(5)
})

afterEach(() => {
  cleanup()
  scrollPage(0)
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

function scrollPage(y: number) {
  Object.defineProperty(window, 'scrollY', { value: y, configurable: true })
  act(() => void window.dispatchEvent(new Event('scroll')))
}

function setVisibility(state: DocumentVisibilityState) {
  visibility = state
  return act(async () => void document.dispatchEvent(new Event('visibilitychange')))
}

/** The parts of the match page that the card needs. */
function Page() {
  const live = useMatchSocket('demo')
  const { catchUp, close } = useCatchUp('demo', live.balls, live.status)
  return (
    <>
      <p data-testid="news">{catchUp && spokenText(catchUp)}</p>
      <Feed teams={['Team A', 'Team B']} balls={live.balls} summaries={[]} skipped={live.skipped} catchUp={catchUp} onCloseCatchUp={close} />
    </>
  )
}

/** Opens the page and connects. The last ball on the screen is then the newest one of the server. */
async function openPage() {
  const page = render(<Page />)
  await pass(0)
  await act(async () => sockets.at(-1)!.sendHello(server.balls.at(-1)!.seq))
  return page
}

const loseConnection = () => act(async () => sockets.at(-1)!.breakConnection())

/** The server sends hello and then every ball after the last one that this page has. */
async function reconnect(missed: Ball[]) {
  await pass(500)
  await act(async () => {
    sockets.at(-1)!.sendHello(server.balls.at(-1)!.seq)
    missed.forEach((ball) => sockets.at(-1)!.send(ball))
  })
}

const bowlMany = (count: number, changes: Partial<Ball> = {}) => Array.from({ length: count }, () => bowl(changes))

/** A score of a given innings, for the balls of another team. */
const scoreOf = (battingTeam: string, runs: number, wickets = 0) =>
  ({ battingTeam, runs, wickets, overs: '1.0', runRate: 6, target: null })

const card = () => screen.queryByTestId('catch-up')
const text = () => card()!.textContent!

test('5 missed balls show nothing, 6 show the card', async () => {
  await openPage()
  await loseConnection()
  await reconnect(bowlMany(5))
  expect(card()).toBeNull()

  await loseConnection()
  await reconnect(bowlMany(6))
  expect(text()).toContain('You missed 6 balls')
  expect(text()).toContain('6 runs, no wicket')
  expect(text()).toContain('When you left10/0 (0.1)')
  expect(text()).toContain('When you came back16/0 (0.1)')
})

test('it waits until the last missed ball is here', async () => {
  await openPage()
  await loseConnection()
  const missed = bowlMany(8)
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(13)
    missed.slice(0, 7).forEach((ball) => sockets[1].send(ball))
  })
  expect(card()).toBeNull()
  await act(async () => sockets[1].send(missed[7]))
  expect(text()).toContain('You missed 8 balls')
})

test('wickets are listed with their names, and runs count extras too', async () => {
  await openPage()
  await loseConnection()
  const out = (playerOut: string) => ({ runsBat: 0, runs: 0, wicket: { playerOut, kind: 'bowled', fielder: null } })
  await reconnect([
    bowl(out('Asha')),
    bowl({ runsBat: 0, extras: 3, extraType: 'wide', legal: false, runs: 3 }),
    bowl({ runsBat: 4, extras: 1, extraType: 'noball', legal: false, runs: 5 }),
    bowl({ runsBat: 0, runs: 0 }),
    bowl(out('Bela')),
    bowl(),
  ])
  expect(text()).toContain('9 runs, 2 wickets: Asha, Bela')
})

test('after an innings change, both innings are listed alone', async () => {
  await openPage()
  await loseConnection()
  await reconnect([
    ...bowlMany(2, { score: scoreOf('Team A', 150, 7) }),
    ...bowlMany(5, { innings: 2, runs: 2, score: scoreOf('Team B', 10) }),
  ])
  expect(text()).toContain('You missed 7 balls')
  expect(text()).toContain('Innings 2 has started.')
  expect(text()).toMatch(/Innings 1: Team A2 runs, no wicketWhen you left5\/0.*At the end150\/7/)
  expect(text()).toMatch(/Innings 2: Team B10 runs, no wicketWhen you came back10\/0/)
})

test('if only balls of the new innings were missed, the old score is not shown', async () => {
  await openPage()
  await loseConnection()
  await reconnect(bowlMany(6, { innings: 2, score: scoreOf('Team B', 6) }))
  expect(text()).toContain('Innings 2 has started.')
  expect(text()).not.toContain('Team A')
  expect(text()).not.toContain('When you left')
})

test('after a match change it says so, and names the innings in between without adding them', async () => {
  await openPage()
  await loseConnection()
  await reconnect([
    ...bowlMany(2, { score: scoreOf('Team A', 150) }),
    ...bowlMany(3, { innings: 2, score: scoreOf('Team B', 90) }),
    ...bowlMany(4, { run: 2, score: scoreOf('Team B', 4) }),
  ])
  expect(text()).toContain('You missed 9 balls')
  expect(text()).toContain('A new match has started.')
  expect(text()).toMatch(/Earlier match, innings 1: Team A2 runs.*At the end150\/0/)
  expect(text()).toContain('1 more innings was played in between.')
  expect(text()).toMatch(/New match, innings 1: Team B4 runs.*When you came back4\/0/)
  expect(text()).not.toContain('90/0')
  expect(screen.getByTestId('news').textContent).toBe(
    'You missed 9 balls. A new match has started. ' +
      'Earlier match, innings 1: 2 runs, no wicket. Team A 150 for 0, it was 5 for 0. ' +
      'New match, innings 1: 4 runs, no wicket. Team B 4 for 0.',
  )
})

test('after a reset only the current score is shown, and it stays the live one', async () => {
  await openPage()
  await loseConnection()
  server.balls = [makeBall(9000), makeBall(9001)]
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(9001)
    sockets[1].send({ type: 'reset', oldestSeq: 9000 })
  })
  await pass(0)
  await act(async () => sockets[2].sendHello(9001))
  expect(text()).toBe("You were away a long time. Here's the match nowTeam A9001/0 (0.1)Dismiss")
  await act(async () => sockets[2].send(bowl()))
  expect(text()).toContain('9002/0')
  // What a screen reader hears must not change, or it would be read out with every ball.
  expect(screen.getByTestId('news').textContent).toContain('Team A 9001 for 0')
})

test('two quick reconnects: a break while catching up goes on counting from the first one', async () => {
  await openPage()
  await loseConnection()
  const missed = bowlMany(8)
  await pass(500)
  await act(async () => {
    sockets[1].sendHello(13)
    missed.slice(0, 4).forEach((ball) => sockets[1].send(ball))
  })
  await loseConnection()
  expect(card()).toBeNull()
  await reconnect([...missed.slice(4), bowl()])
  expect(text()).toContain('You missed 9 balls')
  expect(text()).toContain('When you left5/0')
})

test('two quick reconnects: a short second break leaves the card, and a long one replaces it', async () => {
  await openPage()
  await loseConnection()
  await reconnect(bowlMany(7))
  await loseConnection()
  await reconnect(bowlMany(2))
  expect(text()).toContain('You missed 7 balls')

  await loseConnection()
  await reconnect(bowlMany(6))
  expect(screen.getAllByTestId('catch-up')).toHaveLength(1)
  expect(text()).toContain('You missed 6 balls')
})

test('balls that arrived while the tab was hidden count too, and balls seen live never do', async () => {
  await openPage()
  await act(async () => bowlMany(10).forEach((ball) => sockets[0].send(ball)))
  expect(card()).toBeNull()

  await setVisibility('hidden')
  await act(async () => bowlMany(6).forEach((ball) => sockets[0].send(ball)))
  expect(card()).toBeNull()
  await setVisibility('visible')
  expect(text()).toContain('You missed 6 balls')
  expect(text()).toContain('When you left15/0')
})

test('reopening the app: more balls than the first load are asked for, and the first visit has no card', async () => {
  const page = await openPage()
  expect(card()).toBeNull()
  page.unmount()

  bowlMany(80)
  await openPage()
  expect(server.ballRequests.at(-1)).toBe(5)
  expect(text()).toContain('You missed 80 balls')
})

test('reopening the app after too long: only the newest balls are loaded', async () => {
  const page = await openPage()
  page.unmount()
  bowlMany(3001)
  await openPage()
  expect(server.ballRequests.at(-1)).toBe(3006 - 60)
  expect(text()).toContain('You were away a long time')
})

test('it closes after 30 seconds, but not while it is read, focused or scrolled away', async () => {
  await openPage()
  await loseConnection()
  await reconnect(bowlMany(6))
  // The server is heard now and then, otherwise the connection would count as lost.
  const wait = async (seconds: number) => {
    for (let i = 0; i < seconds; i += 5) {
      await act(async () => sockets.at(-1)!.send({ type: 'presence', count: 1 }))
      await pass(5000)
    }
  }
  await wait(25)
  fireEvent.pointerEnter(card()!)
  await wait(60)
  fireEvent.pointerLeave(card()!)
  act(() => screen.getByRole('button', { name: 'Dismiss' }).focus())
  await wait(60)
  act(() => screen.getByRole('button', { name: 'Dismiss' }).blur())
  scrollPage(500)
  await wait(60)
  scrollPage(0)
  await wait(25)
  expect(card()).not.toBeNull()
  await wait(5)
  expect(card()).toBeNull()
  expect(sockets).toHaveLength(2)
})

test('"Show missed balls" goes to the first missed ball, and Dismiss only closes the card', async () => {
  const scrolledTo: (string | undefined)[] = []
  Element.prototype.scrollIntoView = function (this: HTMLElement) {
    scrolledTo.push(this.dataset.seq)
  }
  await openPage()
  await loseConnection()
  await reconnect(bowlMany(6))
  fireEvent.click(screen.getByRole('button', { name: 'Show missed balls' }))
  expect(scrolledTo).toEqual(['6'])
  expect(document.activeElement).toBe(document.querySelector('[data-seq="6"]'))
  expect(card()).toBeNull()

  await loseConnection()
  await reconnect(bowlMany(6))
  fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }))
  expect(card()).toBeNull()
  expect(document.activeElement).toBe(screen.getByRole('list'))
  expect(scrolledTo).toHaveLength(1)
})

test('while the fan reads further down, a new card waits until they are back at the top', async () => {
  await openPage()
  scrollPage(500)
  await loseConnection()
  await reconnect(bowlMany(6))
  expect(card()).toBeNull()
  expect(screen.getByTestId('news').textContent).toBe(
    'You missed 6 balls. 6 runs, no wicket. Team A 11 for 0, it was 5 for 0.',
  )
  scrollPage(0)
  expect(card()).not.toBeNull()
})
