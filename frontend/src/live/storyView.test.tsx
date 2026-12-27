import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Ball } from '../types'
import CatchUpCard from './CatchUpCard'
import Feed from './Feed'
import StoryButton from './StoryButton'
import StoryDialog from './StoryDialog'
import { hit, makeMatch, out, times } from './testMatch'
import { makeSummary, server, sockets, startFakeServer } from './testServer'
import { useCatchUp } from './useCatchUp'
import { useMatchSocket } from './useMatchSocket'
import { useStory } from './useStory'

let reducedMotion: boolean

beforeEach(() => {
  localStorage.clear()
  reducedMotion = false
  startFakeServer(0)
  vi.stubGlobal('matchMedia', () => ({ matches: reducedMotion }))
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true
  }
  HTMLDialogElement.prototype.close = function () {
    this.open = false
    this.dispatchEvent(new Event('close'))
  }
})

afterEach(() => {
  cleanup()
  setHidden(false)
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

type PageProps = { scorecardOpen?: boolean; pick?: string | null }

/** The parts of the match page that the story touches, with the real WebSocket hook. */
function Page({ scorecardOpen = false, pick = null }: PageProps) {
  const live = useMatchSocket('demo')
  const { catchUp, close } = useCatchUp('demo', live.balls, live.status)
  const { story, opened, open, close: closeStory } = useStory('demo', live.balls, live.details, scorecardOpen, live.offline)
  return (
    <>
      <p data-testid="missed">{live.caughtUp}</p>
      {catchUp && <CatchUpCard catchUp={catchUp} now={live.balls.at(-1)!.score} paused onShowMissed={close} onDismiss={close} onTimeout={close} />}
      <Feed balls={live.balls} summaries={[]} teams={['Team A', 'Team B']} skipped={live.skipped} catchUp={null} onCloseCatchUp={close} story={story} onOpenStory={open} />
      {scorecardOpen && story && <div data-testid="scorecard"><StoryButton story={story} title="Last match: see the story" onOpen={open} /></div>}
      {opened && (
        <StoryDialog opened={opened} pick={pick} summaries={server.summaries} latest={live.balls.at(-1)} offline={live.offline} onClose={closeStory} />
      )}
    </>
  )
}

const settle = () => act(async () => {})

/** A page that has seen the first balls of the server, and is connected. */
async function openPage(props: PageProps = {}) {
  const page = render(<Page {...props} />)
  await settle()
  await act(async () => sockets[0].sendHello(server.balls.at(-1)!.seq))
  return page
}

async function send(balls: Ball[]) {
  server.balls.push(...balls)
  await act(async () => balls.forEach((ball) => sockets.at(-1)!.send(ball)))
}

// A1 makes 9 and is out, B7 takes the wicket, B1 makes 7.
const MATCH = makeMatch(1, 1, [hit(4), hit(4), hit(1), out('caught')], [hit(6), hit(1), hit(0)])
const NEXT = makeMatch(2, 8, [hit(6), hit(4), hit(1)], times(12, hit(1)))

/** Watches the match to its end. */
async function watch(props?: PageProps) {
  server.balls = MATCH.slice(0, 3)
  const page = await openPage(props)
  await send(MATCH.slice(3))
  return page
}

const card = () => screen.queryByRole('button', { name: /Match over. See the story/ })
const openStory = (detail = 1) => fireEvent.click(card()!, { detail })
const dialog = () => within(screen.getByRole('dialog'))
const title = () => dialog().getByRole('heading', { level: 3 }).textContent
const slide = () => dialog().getByRole('group')
const clock = () => dialog().getByTestId('story-clock')
const isPlaying = () => clock().className.includes('animate-story-clock')
const press = (name: string) => fireEvent.click(dialog().getByRole('button', { name }))

function setHidden(hidden: boolean) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (hidden ? 'hidden' : 'visible') })
  act(() => void document.dispatchEvent(new Event('visibilitychange')))
}

/** A finger that comes down at x, moves by dx, and is lifted after ms. The slide is 300 px wide. */
function touch(x: number, dx: number, ms: number) {
  vi.spyOn(slide(), 'getBoundingClientRect').mockReturnValue({ left: 0, width: 300 } as DOMRect)
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
  fireEvent.pointerDown(slide(), { isPrimary: true, button: 0, clientX: x })
  const held = clock().style.animationPlayState
  now.mockReturnValue(1000 + ms)
  fireEvent.pointerUp(slide(), { isPrimary: true, clientX: x + dx })
  now.mockRestore()
  return held
}

test('the card comes with the last ball, above it, and never opens by itself', async () => {
  server.balls = MATCH.slice(0, 3)
  await openPage()
  await send(MATCH.slice(3, -1))
  expect(card()).toBeNull()
  await send(MATCH.slice(-1))
  expect(screen.getAllByRole('listitem')[0].textContent).toContain('Match over. See the storyTeam A won by 2 runs')
  expect(screen.queryByRole('dialog')).toBeNull()
  // This page had every ball already, so it did not ask for them.
  expect(server.ballRequests).toEqual([0])
})

test('all six slides, with the numbers of the stored score', async () => {
  await watch({ pick: 'A1' })
  openStory()
  const texts: Record<string, string> = {}
  for (let i = 0; i < 6; i++) {
    texts[title()!] = slide().textContent!
    press('Next')
  }
  expect(Object.keys(texts)).toEqual(['Result', 'Top batter', 'Best bowler', 'Best over', 'Turning point', 'Player of the Match'])
  const [first, second] = [MATCH[3].score, MATCH[6].score]
  expect(texts.Result).toContain('Team A won by 2 runs')
  expect(texts.Result).toContain(`Team A${first.runs}/${first.wickets}`)
  expect(texts.Result).toContain(`Team B${second.runs}/${second.wickets}`)
  expect(texts['Top batter']).toContain('A1Team A9runsBalls4Fours2Sixes0')
  expect(texts['Best bowler']).toContain('B7Team B1wicketfor 9 runsin 0.4 overs')
  expect(texts['Best over']).toContain('Over 1Innings 1, Team A batting9runsBowler: B7')
  expect(texts['Turning point']).toContain('After it, Team A were 9/1.')
  // 25 for the wicket, and 1 because that ball brought no run.
  expect(texts['Player of the Match']).toContain('B726points1 wicket')
  expect(texts['Player of the Match']).toContain('✗ You picked A1. Not this time.')
})

test('the balls of the best over are read out one by one, and the rule of the turning point is explained', async () => {
  await watch()
  openStory()
  for (let i = 0; i < 3; i++) press('Next')
  const balls = within(dialog().getByRole('list', { name: 'Ball by ball' })).getAllByRole('img')
  expect(balls.map((ball) => ball.getAttribute('aria-label'))).toEqual(['Four', 'Four', '1 run', 'Wicket'])
  press('Next')
  const button = dialog().getByRole('button', { name: 'How we chose this' })
  expect(button.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
  // 9 runs from 4 balls are 13.50 in an over.
  expect(slide().textContent).toContain('1 wicket × 10 = 10. 9 runs against an average of 13.50 is a difference of 4.50. Together: 14.50.')
})

test('a right pick, a shared award, a tie, and slides without data are left out', async () => {
  server.balls = makeMatch(1, 1, [hit(1), out('run_out')], [hit(1), hit(0, { bowler: 'A8' })])
  await openPage({ pick: 'A1' })
  openStory()
  expect(slide().textContent).toContain('The match is a tie')
  const titles = [title()]
  for (let i = 0; i < 4; i++) {
    press('Next')
    titles.push(title())
  }
  expect(titles).toEqual(['Result', 'Top batter', 'Best over', 'Turning point', 'Player of the Match'])
  // A1 and B1 made 1 run each, and B7 and A8 bowled one ball without a run each.
  expect(slide().textContent).toContain('They have the same points, so they share the award.')
  expect(slide().textContent).toContain('✓ You picked A1, and you were right.')
})

test('the saved summary adds its sentence, but only if it is about the same player', async () => {
  server.summaries = [makeSummary(4)]
  await watch()
  openStory()
  press('Next')
  expect(slide().textContent).toContain('A1 made 45 runs from 30 balls')
  cleanup()
  server.summaries = [{ ...makeSummary(4), run: 9 }]
  await openPage()
  openStory()
  press('Next')
  expect(slide().textContent).not.toContain('45 runs')
})

test('if a ball of the match is missing everywhere, no story is offered', async () => {
  server.balls = [...MATCH.slice(1), NEXT[0]]
  await openPage({ scorecardOpen: true })
  await settle()
  expect(server.ballRequests).toEqual([0, 0])
  expect(card()).toBeNull()
  // It is not asked for again with every ball.
  await send(NEXT.slice(1, 3))
  expect(server.ballRequests).toHaveLength(2)
})

test('somebody who comes later gets it in the Scorecard tab, and the older balls are loaded only then', async () => {
  // 60 balls of the new match, so that nothing of the old one is in the feed.
  const later = makeMatch(2, 8, times(70, hit(1)), [hit(1)]).slice(0, 65)
  server.balls = [...MATCH, ...later]
  const page = await openPage()
  expect(card()).toBeNull()
  expect(server.ballRequests).toEqual([12])
  page.rerender(<Page scorecardOpen />)
  await settle()
  expect(server.ballRequests).toHaveLength(2)
  fireEvent.click(within(screen.getByTestId('scorecard')).getByRole('button'))
  expect(slide().textContent).toContain('Team A won by 2 runs')
})

test('once loaded it also opens offline', async () => {
  await watch()
  server.down = true
  await act(async () => sockets[0].breakConnection())
  openStory()
  press('Next')
  expect(slide().textContent).toContain('A1')
})

test('the next match starts while it is open: live score, no missed balls, and the same story', async () => {
  await watch()
  openStory()
  press('Next')
  expect(dialog().getByTestId('story-live').textContent).toBe('Live nowThe next match is about to start')
  await send(NEXT.slice(0, 2))
  expect(dialog().getByTestId('story-live').textContent).toBe('Live nowTeam A 10/0 (0.2)')
  // Even the end of the next match does not change the story that is being read.
  await send(NEXT.slice(2))
  expect(title()).toBe('Top batter')
  expect(slide().textContent).toContain('A1Team A9runs')

  press('Close')
  expect(screen.queryByRole('dialog')).toBeNull()
  expect([...document.querySelectorAll('[data-seq]')]).toHaveLength(MATCH.length + NEXT.length)
  expect(screen.getByTestId('missed').textContent).toBe('0')
  expect(screen.queryByTestId('catch-up')).toBeNull()
  expect(sockets).toHaveLength(1)
  expect(card()!.textContent).toContain('Team B won by 10 wickets')
})

test('taps, swipes and holding', async () => {
  await watch()
  openStory()
  expect(isPlaying()).toBe(true)
  touch(200, 0, 100)
  expect(title()).toBe('Top batter')
  touch(50, 0, 100)
  expect(title()).toBe('Result')
  touch(50, 0, 100) // There is nothing before the first one.
  expect(title()).toBe('Result')
  touch(250, -80, 400)
  expect(title()).toBe('Top batter')
  touch(50, 80, 400)
  expect(title()).toBe('Result')
  expect(touch(200, 0, 2000)).toBe('paused')
  expect(clock().style.animationPlayState).toBe('running')
  expect(title()).toBe('Result')
  expect(isPlaying()).toBe(true)
})

test('it moves on when the time of a slide is over, stops at the last one, and waits in a hidden tab', async () => {
  await watch()
  openStory()
  setHidden(true)
  expect(clock().style.animationPlayState).toBe('paused')
  setHidden(false)
  expect(clock().style.animationPlayState).toBe('running')
  // jsdom has no animations, and React then listens for the old name of the event. e2e/story.spec.ts has the real one.
  for (let i = 0; i < 6; i++) fireEvent(clock(), new Event('webkitAnimationEnd', { bubbles: true }))
  expect(title()).toBe('Player of the Match')
  expect(isPlaying()).toBe(false)
})

test('with the keyboard: arrow keys, nothing moves by itself, and each slide is read out', async () => {
  await watch()
  openStory(0)
  expect(isPlaying()).toBe(false)
  expect(slide().getAttribute('aria-live')).toBe('polite')
  fireEvent.keyDown(slide(), { key: 'ArrowRight' })
  expect(title()).toBe('Top batter')
  fireEvent.keyDown(slide(), { key: 'ArrowLeft' })
  expect(title()).toBe('Result')
  press('Close')

  openStory(1)
  expect([isPlaying(), slide().getAttribute('aria-live')]).toEqual([true, 'off'])
  fireEvent.keyDown(slide(), { key: 'ArrowRight' })
  expect(isPlaying()).toBe(false)
})

test('reduced motion: nothing moves by itself, and there is no Play button', async () => {
  reducedMotion = true
  await watch()
  openStory()
  expect(isPlaying()).toBe(false)
  expect(dialog().queryByRole('button', { name: /Play|Pause/ })).toBeNull()
  touch(200, 0, 100)
  expect(title()).toBe('Top batter')
})
