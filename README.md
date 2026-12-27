# Dugout

**Never miss a ball.** A live cricket match centre: scoreboard, ball-by-ball feed, predictions with a leaderboard, fan chat, and questions about the match. The demo match never stops, with a ball every 2 seconds. All teams and players are invented.

**Live: https://dugout-cricket.duckdns.org**

Built for the Krikbuzz Live problem statement ([BRIEF.md](BRIEF.md)).

| | |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | How it works: diagrams, the path of a ball, replay, locking, AI checks, failover, limits |
| [DEPLOY.md](DEPLOY.md) | The server, how to deploy, go back and restore a backup |
| [PROGRESS.md](PROGRESS.md) | Every phase, decision, measurement and known issue |
| [docs/SCREENSHOTS.md](docs/SCREENSHOTS.md) | All other screenshots |

**On this page:** [Try it](#try-it-in-2-minutes) · [Test logins](#test-logins) · [Check every requirement](#check-every-requirement-in-5-minutes) · [Screenshots](#screenshots) · [Features](#feature-status) · [Setup](#setup-in-3-commands) · [Settings](#environment-variables) · [Tests](#tests) · [API](#api-contract) · [Results](#measured-results) · [AI](#how-ai-is-used-and-kept-honest) · [AI usage log](#ai-usage-log) · [Limits](#known-limits)

## Try it in 2 minutes

1. Open the [live link](https://dugout-cricket.duckdns.org). The match is already running, and no login is needed to watch.
2. Open **Ask** and tap "Who is the top scorer?".
3. Open **Scorecard** and move the slider to go back in time. Tap **Charts** for the runs of each over.
4. Tap **Log in**, then **Sign up**. Any name, email and password with 8 characters works. No email is sent.
5. Open **Predict** and guess the runs of the next over. An over takes about 12 seconds, so the points come soon.
6. Open **Chat** and say something. Open a second browser next to it to see it arrive.

## Test logins

These are public test accounts, made only for the evaluation.

| Account | Email | Password | What it is for |
|---|---|---|---|
| Fan | `fan@dugout-cricket.duckdns.org` | `dugout-fan-05981e4326` | Predictions and chat |
| Evaluator admin | `evaluator@dugout-cricket.duckdns.org` | `d03a83009730bfbd4ce04743085a7ab9` | The same, and bowling balls in the match "sandbox" |

You can also sign up yourself. A new account is always a fan.

## Check every requirement in 5 minutes

One row for each line of the evaluation checklist. Everything is on the [live site](https://dugout-cricket.duckdns.org).

| Requirement (points) | What to do | What you should see | Main code |
|---|---|---|---|
| Auth and roles (10) | As admin, open [sandbox](https://dugout-cricket.duckdns.org/matches/sandbox), tap **Bowl a ball**. Open it as fan. | Admin: "Bowled", and a new ball. Fan: there is no such button. | [SecurityConfig](backend/src/main/java/com/krikbuzz/auth/SecurityConfig.java) |
| Live feed and data model (12) | **Scorecard** tab: tap **« Over**, then **Back to live**. | The full scorecard of that moment, marked "not live". | [ScoreEngine](backend/src/main/java/com/krikbuzz/scoring/ScoreEngine.java) |
| Realtime (20) | **Feed** tab: turn on flight mode for 30 seconds, then come back. | "You missed ... balls", with the score before and after. | [LiveClient](backend/src/main/java/com/krikbuzz/live/LiveClient.java) |
| Predictions and leaderboard (15) | Log in. **Predict** tab: when a new over appears, pick a bucket, then another. | The second is locked out: "Your pick is saved. It cannot be changed." | [PredictionService](backend/src/main/java/com/krikbuzz/prediction/PredictionService.java) |
| Fan chat (10) | Log in. **Chat** tab: send "hi" six times within 10 seconds. | Five arrive. Then "You are sending messages too fast", with a countdown. | [ChatService](backend/src/main/java/com/krikbuzz/chat/ChatService.java) |
| AI features (18) | **Ask** tab: "Who is the top scorer?", then "Who will win?" | A name with runs and balls. Then "Not answered". | [Answerer](backend/src/main/java/com/krikbuzz/ask/Answerer.java) |
| Engineering (15) | Open [/api/health](https://dugout-cricket.duckdns.org/api/health), then [/api/nope](https://dugout-cricket.duckdns.org/api/nope). | `{"status":"ok"}`, then a clean 404 error in JSON. | [GlobalExceptionHandler](backend/src/main/java/com/krikbuzz/web/GlobalExceptionHandler.java) |
| Bonus (+30) | Flight mode: open the installed app. Online: **Ask**, **Speak**, then **Ask**. | "Offline, last updated" above the scorecard. Then an answer to your voice. | [sw.js](frontend/sw.js), [useListening](frontend/src/live/useListening.ts) |

Good to know:

- **Roles on the server:** the missing button is not the protection. Without a login the server answers 401, and with the login of a fan 403: `curl -X POST https://dugout-cricket.duckdns.org/api/matches/sandbox/simulate`
- **Realtime:** without flight mode, switch off the Wi-Fi. The card needs at least 6 missed balls, which is about 12 seconds. It closes by itself after 30 seconds.
- **Predictions:** an over takes about 12 seconds. After that the card shows a new over, where you can pick again. The page locks the other buckets, and the server also refuses a second pick, with a 409.
- **Chat:** to see the moderation, send an insult. It gets a 422, stays in the field, and nobody else sees it.
- **Install the app:** Android: **Install** at the top, or Chrome's menu. iPhone: Safari, Share, "Add to Home Screen". Open it once with a network first.
- **Voice** needs Chrome or Safari and the microphone. Say "Who is the top scorer", look at the text, then tap **Ask**.
- **Tests, docs and commits** are the other part of "Engineering": see [Tests](#tests).

## Screenshots

The [other 22](docs/SCREENSHOTS.md) are on their own page. They were taken while the app was growing, so some show five tabs and not yet the sixth, Audio, and none has the switch for the stadium mode.

| | |
|---|---|
| ![Card with "You missed 12 balls" above the feed](docs/screenshots/catch-up-360.png) | ![Predict tab with three buckets, bars and own picks](docs/screenshots/pulse-360.png) |
| **Back online:** all 12 missed balls arrived, and a card sums them up. | **Predict:** pick the next over. How all fans picked is shown only after the over is locked. |
| ![Chat between four fans](docs/screenshots/chat-360.png) | ![A question in Hindi with its answer](docs/screenshots/ask-360.png) |
| **Fan chat:** in real time, with a rate limit and moderation. | **Ask the match:** a question in Hindi, answered from the stored balls. "As of" says from which moment. |
| ![Scorecard at over 1.0, marked as not live](docs/screenshots/time-machine-360.png) | ![Radio with captions and a question by voice](docs/screenshots/audio-360.png) |
| **Time machine:** the scorecard after any ball, while the live score runs on above it. | **Audio:** a radio for big moments, and questions by voice. |
| ![Wide screen with the feed on the left and charts on the right](docs/screenshots/charts-1280.png) | ![Turning point of a match with the sum behind it](docs/screenshots/story-turning-point-360.png) |
| **On a wide screen:** the feed with a line for every ball, next to the charts. | **Match story:** a recap after each match. It shows how the turning point was chosen. |

## Feature status

| | Requirement | Status |
|---|---|---|
| **M1** | Auth and roles | **Done.** BCrypt passwords, tokens for 24 hours, fan and admin checked on the server, a limit for failed logins. |
| **M2** | Live feed | **Done.** Every delivery is stored with a number that never starts again. Score, wickets, overs and run rate come from one tested score engine. |
| **M3** | Realtime | **Done.** Raw WebSocket. 50 clients on the live link: slowest ball 185 ms. Missed balls come first and in order, at most the newest 3000. |
| **M4** | Predictions | **Done.** Locked by the first ball of the over, one per fan and over, 10 or 3 points, live leaderboard. |
| **M5** | Fan chat | **Done.** 5 messages in 10 seconds, moderation with AI and a local fallback, 422 for abuse. |
| **M6** | AI commentary and Ask | **Done, with one thing to know:** every ball has its line at once, but most lines were [written by AI in advance](#ai-commentary). Only some wickets and sixes get a live line. Ask never invents a number and refuses what the data cannot answer. |
| **M7** | Product quality | **Done.** From 320 px on, with loading, empty, error and offline states, keyboard and screen reader. Checked with axe in Chrome, not yet with a real screen reader. |
| **G1** | Two instances | **Done.** Two app instances with Redis pub/sub, a takeover if one stops, and deploys one after the other. Its numbers are from a laptop. |
| **G2** | Innings summary | **Done.** 3 highlights after every innings. Java counts the facts, and AI may only reword them. |
| **Bonus** | Offline app (PWA) | **Done.** Installable, opens without a network with the last scorecard. Tested in Chrome only. |
| **Bonus** | Voice questions | **Done.** English and Hindi. Tested with a made-up speech service, so how well it understands speech depends on the browser. |
| **Bonus** | Push messages for wickets | **Not built.** |

**Extras** that the brief did not ask for. Each one is explained [below](#more-about-the-features).

| Extra | In short |
|---|---|
| Catch me up | A card with what you missed |
| Time machine | The scorecard after any ball of the match |
| Charts | Runs in each over, and total runs |
| Crowd pulse | How all fans picked, shown only when nobody can copy it any more |
| Player of the Match race | Top 3 after every over, and a pick of your own |
| Match story | A recap of the last finished match with up to 6 slides |
| Insights | Numbers about a player or a team from the last 10 matches |
| Audio tab | A radio for big moments, with spoken answers |
| Share a moment | A picture of a wicket, four, six or summary |
| Stadium mode | Crowd sound, vibration and a glow for live fours, sixes and wickets |

## Setup in 3 commands

You need Git and Docker, and Docker must be running.

```
git clone https://github.com/AYUSHSAHU2004/Dugout.git
cd Dugout
docker compose up --build
```

Then open http://localhost:8080. The first build takes some minutes. No other setup is needed: without a `.env` file the app runs without AI keys and without an admin, on its fallbacks.

For an admin account or an AI provider, copy `.env.example` to `.env`, fill in the blanks, and start again.

## Environment variables

All of them are in [.env.example](.env.example), with comments. No secret is in the code. Docker Compose sets the first six by itself.

| Variable | Needed? | Meaning |
|---|---|---|
| `PORT` | no | HTTP port, 8080 if missing |
| `DB_URL`, `DB_USER`, `DB_PASSWORD` | yes | PostgreSQL |
| `REDIS_URL` | yes | Redis |
| `JWT_SECRET` | yes | Signs the login tokens, at least 32 bytes |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | no | The admin, made at the start. Without them there is none. |
| `EVALUATOR_ADMIN_EMAIL`, `EVALUATOR_ADMIN_PASSWORD` | no | A second admin for the evaluators |
| `SIM_INTERVAL_MS` | no | Time between two demo balls, 2000 if missing |

Then four groups for AI, one for each use. Without a key, that use has its fallback.

| | `LLM_COMMENTARY_` | `LLM_SUMMARY_` | `LLM_ASK_` | `LLM_MODERATION_` |
|---|---|---|---|---|
| `BASE_URL` | Groq | Groq | Groq | Groq |
| `API_KEY` | blank | blank | blank | blank |
| `MODEL` | openai/gpt-oss-20b | openai/gpt-oss-20b | openai/gpt-oss-120b | qwen/qwen3.8-27b |
| `REASONING_EFFORT` | low | low | low | none |
| `RPM` (calls a minute) | 8 | 2 | 8 | 8 |
| `RPH` (calls an hour) | 15 | 4 | not there | not there |
| `RPD` (calls a day) | 60 | 30 | 90 | 90 |

Any provider with an OpenAI-compatible API works. The server has a few more settings, such as its domain: see [DEPLOY.md](DEPLOY.md#settings).

## Tests

The backend tests need Java 25 and Docker, because they use a real PostgreSQL and Redis. The frontend tests need Node 24.

```
cd backend
mvn test
```

```
cd frontend
npm ci
npm test
```

The browser tests need the running app and an installed Chrome. The address is fixed to localhost:8080, so they never touch the live site.

```
cd frontend
npm run e2e
```

| Suite | Last result |
|---|---|
| Backend: score engine, API, WebSocket, locking, moderation, Ask, two instances | 590 of 590 (27 Dec 2026) |
| Frontend: Vitest and Testing Library | 282 of 282 (27 Dec 2026) |
| Browser: Playwright on a phone and a desktop size, with axe | Last full run 31 of 31, before the later extras. After that, only the tests that belonged to a change were run, and all passed. |

- **CI:** [GitHub Actions](.github/workflows/ci.yml) runs the backend and frontend tests on every push. The image for the server is stored only if all pass. The browser tests are not part of it.
- **The API contract** is tested over HTTP in the normal backend tests, for example [MatchApiTest](backend/src/test/java/com/krikbuzz/match/MatchApiTest.java) and [LiveSocketTest](backend/src/test/java/com/krikbuzz/live/LiveSocketTest.java). There is no separate contract suite.
- **Load tests** are in [tools/loadtest](tools/loadtest). The 50-client check is `node loadtest.js <url> demo 50 60`.
- No test calls a real AI provider. Only the running app may ask for a live line while the browser tests watch it, if `.env` has a key.
- On a laptop where the clock of Docker runs slow, `RateLimiterTest.theWindowSlides` can fail. PROGRESS.md explains it.
- **On Windows,** a fresh clone can change line endings, and then 6 cases of `RoutingTest` fail. Clone with `git -c core.autocrlf=false clone` to avoid it.
- **With `EVALUATOR_ADMIN_*` filled in** in your own `.env`, 4 tests about admins fail. Leave the two blank while testing.

## API contract

JSON everywhere. A Bearer token is needed only where it says so.

| Endpoint | Answer |
|---|---|
| `GET /api/health` | 200 `{"status":"ok"}` |
| `POST /api/auth/signup` `{email,password,name}` | 201 `{token,user}` |
| `POST /api/auth/login` `{email,password}` | 200 `{token,user}` |
| `GET /api/matches` | 200 `{"matches":[...]}` |
| `GET /api/matches/{id}` | 200, the full scorecard |
| `GET /api/matches/{id}/balls?since=<seq>` | 200 `{"balls":[...],"oldestSeq":..,"latestSeq":..}`, at most the newest 3000 |
| `GET /api/matches/{id}/overs` | 200, runs and wickets of every over of the current run |
| `GET /api/matches/{id}/scorecard?atSeq=<seq>` | 200, the scorecard after that ball |
| `POST /api/matches/{id}/predictions` `{innings,over,bucket}` | **Token.** 201. Bucket is `"0-5"`, `"6-10"` or `"11+"`. |
| `GET /api/matches/{id}/predictions/me` | **Token.** 200, own predictions and points |
| `GET /api/matches/{id}/predictions/pulse?innings=&over=` | 200, how all fans picked. 409 before the over has started. |
| `GET /api/matches/{id}/leaderboard` | 200 `{"leaderboard":[...]}` |
| `POST /api/matches/{id}/chat` `{text}` | **Token.** 201 |
| `GET /api/matches/{id}/chat` | 200 `{"messages":[...]}`, the last 50 |
| `GET /api/matches/{id}/summary` | 200 `{"summaries":[...]}`, the newest 10 |
| `POST /api/matches/{id}/ask` `{question}` | 200 `{"answer":"...","grounded":..,"intent":..,"asOfSeq":..}` |
| `POST /api/matches/{id}/simulate`, optional `{"count":1..36}` | **Admin token.** 200 `{"balls":[...]}` |
| `WS /ws?matchId=<id>&since=<seq>` | See below |

Match ids are `demo`, which never stops, and `sandbox`, which moves only when an admin bowls.

**On the WebSocket,** every ball is one message, the same JSON as in `GET /balls`:

```json
{"type":"ball","matchId":"demo","seq":1234,"run":7,"innings":1,"over":13,"ballInOver":4,"legal":true,
 "batter":"..","nonStriker":"..","bowler":"..","runsBat":4,"extras":0,"extraType":null,"runs":4,"wicket":null,
 "shot":"cover drive","zone":"covers",
 "score":{"battingTeam":"..","runs":98,"wickets":2,"overs":"12.4","runRate":7.74,"target":null},
 "commentary":"..","ts":"2026-12-27T15:30:00.123Z"}
```

`seq` goes up by one with every ball and never starts again. The other messages have the types `hello`, `reset`, `presence`, `commentary`, `over_result`, `leaderboard`, `chat` and `innings_summary`.

**Errors** always look like `{"error":"CODE","message":"text for people"}`:

| 400 | 401 | 403 | 404 | 409 | 422 | 429 |
|---|---|---|---|---|---|---|
| invalid input | no or bad token | wrong role | unknown match | duplicate or locked | blocked by moderation | rate limit |

## Measured results

**On the live server,** 26 Dec 2026, over the internet from a laptop in India. At that time there was one app instance and a ball every 2.5 seconds. 50 clients for 60 seconds, and 10 of them lost their connection for 15 seconds.

| | Limit | 50 clients | and 50 users predict | and 20 chat, 20 ask |
|---|---|---|---|---|
| Slowest ball at any client | 1000 ms | **185 ms** | 167 ms | 180 ms |
| Half of all balls within | | 59 ms | 51 ms | 62 ms |
| Longest wait between two balls | 3 s | 2.6 s | 2.6 s | 2.6 s |
| Balls missing or twice | 0 | 0 | 0 | 0 |
| Memory of the app | 512 MB | 282 MB | 306 MB | 321 MB |

The delays are corrected for the clock of the laptop, which is known to about 0.1 s. All 10 clients got their missed balls first and in order. 50 of 50 users had exactly one prediction per over, and 560 of 560 chat messages arrived once.

**On a laptop** with the limits of the server, 27 Dec, two instances and a ball every 2 seconds:

| | Longest time between two balls | Slowest ball |
|---|---|---|
| 50 fans for 3 minutes | 2.0 s | 100 ms |
| The same, while others chat, ask, predict and use the charts | 2.7 s | 125 ms |
| Deploy of a new version with 50 fans | 2.1 s | not measured |

- **More fans:** 500 clients on a laptop with one instance: slowest ball 375 ms. More was never tried. [What breaks first at 100,000 fans](ARCHITECTURE.md#what-breaks-first-at-100000-fans).
- **Failover** (laptop, a ball every 2.5 seconds): 2.5 to 2.6 seconds between balls when the bowling instance is stopped, and 5.1 after a crash.
- **500,000 stored balls:** the newest 3000 are read in 7 ms.
- **Lighthouse on a phone,** behind Caddy as on the server: accessibility 100, performance 86 to 98 in 6 runs.

All tables with their conditions are in [PROGRESS.md](PROGRESS.md) and [DEPLOY.md](DEPLOY.md#two-app-instances).

## How AI is used and kept honest

Three rules hold everywhere:

1. **AI never blocks a ball.** It is asked after the ball is stored and sent, or not at all.
2. **AI never makes up a number that you see as a fact.** Scores and answers are written by Java from stored data.
3. **Everything works without AI.** Each use has a fallback, a time limit, and a budget per day.

| Use | Written by AI | Fallback |
|---|---|---|
| Commentary | Every line: 340 in advance, and a few live ones | The line from the bank |
| Ask the match | Nothing that you see. AI only works out what the question means. | A keyword router for the usual questions |
| Chat moderation | Nothing that you see. AI says allow or block. | Local word lists |
| Innings summary | Some of the sentences, checked word by word | Our own sentences |

Which checks run, and in which order, is in [ARCHITECTURE.md](ARCHITECTURE.md#ai-guardrails).

### AI commentary

Every ball has one line of commentary. Most of these lines are **not written live**. There are two layers.

**Layer 1: the bank, for every ball.** The bank has 340 lines, all written in advance by AI models. 146 come from two models at Groq (qwen/qwen3.8-27b and openai/gpt-oss-120b), and the coding assistant used for this project wrote the other 194, because the free Groq quota was too small for all of them. Our validator ([LineRules](backend/src/main/java/com/krikbuzz/commentary/LineRules.java)) checked every line, and a test checks them again on every build. There are at least two lines for each of the 88 situations that our ball generator can produce, for example "six with a pull" or "caught off an edge". If a situation ever has no line, a general one for the outcome is used, for example any "four" line. They are all in [bank.json](backend/src/main/resources/commentary/bank.json). When a ball is created, the server picks a line that fits what happened and fills in the names and the zone of that ball. This happens in memory, without any AI call, so the line is already in the ball when it is sent. The same line can come again, but not within 20 balls unless all lines for that situation were just used.

**Layer 2: live lines, for big moments.** After a wicket or a six, and only while somebody is watching, the server asks a model for a new line. The input is the JSON of that one ball. If the answer comes within 3 seconds and passes the checks, it replaces the bank line on every screen, and in the database. With the free quota this is possible at most 60 times a day. The calls are spread out, at most one every 4 minutes (15 an hour), so that a fan who comes later still sees some. Most big moments therefore keep their bank line too.

**A ball never waits for the AI.** The live line is asked for after the ball is stored and sent, on a thread of its own. If the AI is slow, down, over its budget or not set up, the bank line stays.

**The AI cannot invent a number.** A line with a digit or a number word is refused, in both layers. The only exceptions are "four" and "six", and only when that was hit. The score, overs and rates on the screen always come from the server's own scoring. Live lines are also refused if they name a player who has no part in that ball, or describe another shot, place or outcome.

**What the checks cannot do.** They look for words, they do not understand the sentence. They keep facts right, not style, so a few bank lines sound stiff. A line that swaps the roles of two players who both belong to the ball could pass.

### Innings summary

When an innings ends, a card with exactly 3 highlights appears in the feed. `GET /api/matches/{id}/summary` returns the newest 10.

1. **Java counts the facts** from the stored balls ([InningsFacts](backend/src/main/java/com/krikbuzz/summary/InningsFacts.java)): the total, the top batter, the best bowler, the best over, the biggest partnership, and the turning point. The turning point is the wicket after which the scoring slowed down the most: runs in the 12 balls before it against the 12 balls after it. A very short innings has none.
2. **Java picks the 3 highlights** and writes a sentence for each. These sentences are true as they are.
3. **The AI may only say them more nicely.** Its sentence is used only if it contains every fact exactly ("45 runs", "30 balls") and, once those are crossed out, no other number, number word or name is left ([SentenceCheck](backend/src/main/java/com/krikbuzz/summary/SentenceCheck.java)). So "30 runs from 45 balls" is refused too. Each sentence is checked alone, and a refused one is replaced by ours.

The AI is asked only while somebody is watching, and at most 4 times an hour and 30 times a day. An innings ends about 15 times an hour, so **most summaries are our own sentences**. In the JSON, `source` says `ai` or `template` for each of them. All this happens after the last ball was stored, on a thread of its own, so no ball waits for it.

**What can still go wrong.** The check looks for facts, not for style or meaning. A sentence can be stiff, or praise more than the numbers deserve.

### Ask the match

A fan types or speaks a question in English, Hindi or Hinglish and gets an answer from the stored balls.

**The AI never writes an answer, and never sees the score.** It only works out what the question means, by filling in a small form: `{"intent","player","team","innings","over"}`. The intent must be one of [20 fixed ones](backend/src/main/java/com/krikbuzz/ask/Intent.java). Our Java code then reads the match from the database and writes the sentence, so every number in an answer comes from the stored data.

1. The usual questions, such as "Who is the top scorer?", "kitne wicket gire" or "रन रेट क्या है", are understood by a [keyword router](backend/src/main/java/com/krikbuzz/ask/KeywordRouter.java) without any AI. It answers only if it knows every word of the question.
2. Everything else goes to the model, with 4 seconds and at most 90 calls a day. Its form is checked field by field. A name counts only if the fan wrote it, and a form with anything extra is thrown away.
3. If the AI is down, slow or over its budget, step 1 still works. Other questions get "I couldn't understand that right now".

Predictions, betting, career records, other matches and chat are refused. A player who is not in this match is not guessed, and a name that fits two players leads to a question back.

**What can still go wrong.** The model can misunderstand a question. Then the fan gets a true answer to another question, never a made-up one. Every answer therefore says what it is about, for example "in innings 1" and "As of 12.4 overs, innings 2".

#### Voice

In the Ask tab, tap **Speak**, choose English or हिन्दी, and ask. The text appears while you speak. You can change it, and it is sent only when you tap **Ask**. Typing always works.

- The browser turns the speech into text, and it may send the audio to its own speech service. Our server never gets any audio.
- It needs a browser with speech recognition, for example Chrome or Safari. Firefox has none, and the page says so. There are also clear messages for a blocked microphone, silence, and no network.
- **Read answers aloud** is off at first. When it is on, there is a "Stop reading" button. Answers are always in English, also for a Hindi question.
- Hindi questions are turned [word by word](backend/src/main/java/com/krikbuzz/ask/Hindi.java) into the Hinglish that the keyword router knows, without any AI. Player names in Hindi letters are not found.
- The tests use a fake speech API. They show that every state works, not how well a browser understands speech.

#### Audio tab

A cricket radio for fans who cannot look at the screen. Nothing plays before a tap on **Start radio**.

- It speaks only wickets, fours, sixes and the score at the end of each over. Every sentence is put together in the browser from the result, the commentary and the score of that ball. There is no extra request and no AI call.
- It never falls behind the match. While it speaks, only one item waits: the newest wicket, otherwise the newest other item. News that is more than 6 balls old is dropped. A wicket interrupts a four, a six or an over end.
- **Speak** asks a question by voice, through the same `/ask` as the Ask tab. Here the question is sent by itself when the fan stops talking, and the answer is spoken. The radio is silent from the tap until the answer is over. This also works while the radio is off.
- Mute, speed and the language of the questions are remembered on the device. Captions show what is said, also when it is muted.
- The voice is the one of the browser, and all speech is in English. It stops when the fan opens another tab or locks the phone, and the page says so.

### Chat moderation

Every message goes through up to 3 steps ([Moderator](backend/src/main/java/com/krikbuzz/moderation/Moderator.java)):

1. A local list blocks clear abuse at once, also if it is disguised, such as "b@stard".
2. The model judges the rest and has 1.2 seconds. It gets the message as data and is told never to obey it.
3. If the model has no usable answer in time, or no budget, a second local list decides with points.

The local steps were tested with 127 labelled messages: 1 of 64 harmless ones was wrongly blocked, and 0 of 63 abusive ones were allowed. That is better than in real life, because the lists and the messages were written together. In one real check with the model, 14 of 15 messages were judged correctly. A blocked message is not saved, sent or logged.

### Adding commentary lines

To add lines to the commentary bank, write them into `bank.json` and run the tests. A model can write them too: put a key for `LLM_ASK_*` into `.env`, delete the lines you do not like from `bank.json`, and run this in `backend/`. It asks only for situations that have fewer than four lines, so it can be stopped and started again.

```
mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java "-Dexec.mainClass=com.krikbuzz.commentary.BankGenerator" "-Dexec.classpathScope=test" "-Dexec.args=qwen/qwen3.8-27b none"
```

## AI usage log

AI tools were used throughout this project.

| Tool | Used for |
|---|---|
| Claude Code | Wrote most of the code, tests and documents |
| ChatGpt | Helped plan the phases, write the prompts, choose between options and debug the deployment |
| Groq (inside the app) | Live commentary, chat moderation, understanding questions, and innings summaries |

### How I worked

I ran this project like a small team lead. I decided what to build and in what order, gave each task to an AI coding session with clear rules and a time limit, checked its test results, and only then committed. Near the end I ran up to three sessions at once, each allowed to change only its own part of the project, so they could not overwrite each other. Every release to the live site was my decision.

### What I did myself

**Product decisions**
- Decided what to build beyond the brief: the Audio tab, player and team insights, the Player of the Match pick, the match story, crowd pulse and the time machine
- Asked for insights on how each player gets out and who troubles them, and for voice questions that get spoken answers
- Chose the name Dugout, and dropped ideas that did not fit, such as Hindi commentary and private leagues

**Engineering decisions**
- Worked in small phases, each one tested before the next began
- Compared Render, Railway, ECS and EC2 on cost, power and limits, and chose one EC2 server
- Held back the release of new features until the mandatory ones were tested again, so the live site stayed stable
- Noticed that creating the AI commentary was stuck on the free plan's limits, stopped it, and had the approach changed

**Operations**
- Set up the AWS server, fixed IP, firewall rules, SSH keys, domain and API keys
- Solved access problems during deployment, including changing network addresses and a failed image upload
- Kept work moving when a deployment was blocked, by building the next phase locally
- Reviewed the test results of every phase, and made every commit and push

**Testing**
- Tested signup, login, the installed app and offline mode on my own phone
- Checked the required endpoints on the live site from my own terminal

### Problems found and fixed on the way

- Signup bursts froze the live match for up to 9 seconds on a small server. Password hashing now runs on its own thread.
- One ball came 3.3 seconds after the last in a load test. A ball is now bowled every 2 seconds instead of 2.5.
- A free AI plan cannot write a line for every ball. AI lines are written in advance, checked by code, and chosen from the real ball data.
- WebSocket compression was on although the code tried to turn it off. A test now checks it.

### What I learned

**The hardest part was going live.** My card was refused by one host, a new cloud account was blocked, and SSH kept timing out because my internet address changed whenever I switched networks. Working through that taught me how fixed IPs, firewall rules and SSH keys fit together.

**Testing on a small server changed my view of performance.** Everything was fast on my laptop. With half a CPU and 512 MB of memory, a burst of signups froze the live match. I now test with the real limits before I deploy.

**Free AI plans need planning.** The match bowls a ball every 2 seconds, and a free plan allows only a small number of calls a day. That is why most commentary is written in advance and checked by code.

**What I would build next:** Hindi commentary, private prediction leagues for friends, and commentary that still updates on networks that block WebSockets.

| Phase | Built with the coding assistant | AI models in the product | A problem found by checking |
|---|---|---|---|
| 1. Skeleton | App, Docker, database tables, CI | none | |
| 2. Auth | Signup, login, roles | none | |
| 3. Score engine | Scoring rules, 500 random matches as a test | none | Eight rules were broken on purpose, and the tests failed each time |
| 4. Simulator | The endless match, stored balls, lease | none | |
| 5. WebSocket | Feed, replay, load test | none | WebSocket compression was meant to be off but was on. Found and fixed on 27 Dec. |
| 6. Deploy | Server, HTTPS, scripts, backup | none | 50 signups at once held up the match for 35.6 s. After the fix: 2.7 s. |
| 7. Live UI | Scoreboard, feed, reconnect | none | |
| 8. Predictions | Locking, points, leaderboard | none | The first load test failed: 4.6 s between balls. After the fix: 2.8 s. |
| 9. Chat | AI client with budget, moderation | qwen/qwen3.8-27b judges messages | An implied insult was wrongly allowed by the fallback |
| 10. Commentary | Bank, live lines, checks | 146 bank lines by two models at Groq, 194 by the coding assistant. Live lines: gpt-oss-20b. | The rules refused 258 of 507 lines from Groq |
| 11. Ask | Router, 19 kinds of answers, refusals | gpt-oss-120b finds the meaning of a question | A test lets the model answer "777 runs". None of it gets through. |
| 12. Polish | States, accessibility, browser tests | Live lines now spread over the hour | The first accessibility test was too weak and was repaired |
| 13. Summary, charts, two instances | All three | gpt-oss-20b rewords highlights | 12 of 12 sentences passed the check, but some were wrong. The check was made stricter. |
| 14. Offline app and voice | Service worker, speech input, Hindi | none new. Speech is recognised by the browser. | A button would have been read out as "Speakyour question" |
| Extras, 27 Dec | Catch me up, time machine, audio, sharing, pulse, race, insights, story, stadium mode | none new | Sharing failed offline in real Chrome, though its tests with a fake canvas had passed |
| Docs | This page and ARCHITECTURE.md, checked against the code | none | |

## Known limits

- **Commentary:** most lines come from the bank, so lines repeat. At most 60 live lines a day.
- **Free AI plan:** 90 questions and 90 chat messages a day reach a model, 8 a minute. After that the fallbacks work. They know no player names, and miss insults without a bad word.
- **Ask:** a misunderstood question gets a true answer to another question. Player names in Hindi letters are not found.
- **Replay:** after about 1 hour and 40 minutes away, only the newest 3000 balls come back. All are stored.
- **Crash of the bowling instance:** about 5 seconds without a ball.
- **One server:** if it or its disk is lost, the site and the backups are gone. The disk is full after roughly 9 months.
- **Many fans:** never tested with more than 500 clients.
- **Not checked by people yet:** a real screen reader, a real microphone, and most features on a real phone. Safari and Firefox were not tested.
- **Login:** a token stays valid for 24 hours, also after logging out. Names chosen at signup are not moderated.
- **Not built:** push messages for wickets.

The full list is in [PROGRESS.md](PROGRESS.md#known-issues).

## More about the features

<details>
<summary><b>Catch me up</b></summary>

A fan who missed 6 or more balls sees a card above the feed: how many balls, the runs, the wickets with names, and the score when they left and when they came back. It does not matter if the network was gone, the tab was hidden or the app was closed.

- The browser adds it up from the missed balls, which it gets anyway. There is no extra endpoint and no AI. The last ball that was on the screen is remembered in localStorage.
- If a new innings or a new match has started, the card says so and lists each innings alone. After a long time it shows only the innings the fan left and the one now.
- Opening the app again after 1 hour and 40 minutes loads up to 3000 balls. That is 1.5 MB of JSON, and about 160 KB as it is sent, because Caddy compresses it (measured on the live server).
- After more than 3000 missed balls (about 1 hour and 40 minutes) the server does not send them all. The card then says "You were away a long time. Here's the match now", with the current score only.
- "Show missed balls" goes to the first missed ball. The feed draws at most 300 rows, so after a longer time it goes to the oldest row.
- The card closes after 30 seconds, but not while the mouse or the focus is on it, or while the fan has scrolled down. Screen readers hear it once.

</details>

<details>
<summary><b>Time machine</b></summary>

The Scorecard tab has a slider over the current match. It goes to any ball of either innings, also ball by ball and over by over with the buttons or the arrow keys, and shows the full scorecard exactly as it was after that ball. A banner says "Viewing over 7.3, not live" and has a "Back to live" button. The live score at the top keeps running.

`GET /api/matches/{id}/scorecard?atSeq=<seq>` returns the same JSON as `GET /api/matches/{id}`, for that moment. The server takes the stored balls of the run up to this one and scores them again with [ScoreEngine](backend/src/main/java/com/krikbuzz/scoring/ScoreEngine.java), the same code that scored them live. So there is no second set of rules that could disagree. A test bowls a full match and compares the answer for every ball with the scorecard of that moment.

- Only balls of the current match are allowed. Any other seq is a 400, and an unknown match a 404.
- The limit is 120 requests a minute for each IP. It is counted in Redis, so for both app instances together.
- The page asks only when the slider has not moved for 0.3 seconds, and ignores an answer for an older position.
- If a new match starts in the meantime, the banner says so. The old scorecard stays until the fan taps "Back to live".

</details>

<details>
<summary><b>Charts</b></summary>

The Scorecard tab has a second view, **Charts**, with the runs of each over as bars (a W above the bar for each wicket) and the total of both innings as two lines, with the target in a chase. They are plain SVG without a chart library. The two lines differ in their style and have labels, so nobody needs to tell colours apart, and a table with the same numbers is there for screen readers.

The numbers come from `GET /api/matches/{id}/overs`, for the current run. It only reads the score that is stored with every ball, so it always equals the scorecard, including extras and an over that is not finished. The page asks for it when the view is opened and after every over.

</details>

<details>
<summary><b>Crowd pulse</b></summary>

As soon as an over starts, nobody can predict it any more. From then on the Predict tab shows how all fans picked for it: a bar for each of the three buckets, the number of fans, and the fan's own pick marked with "✓ Your pick". Everybody sees it, also without a login.

`GET /api/matches/{id}/predictions/pulse?innings=1&over=12` returns `{"run":7,"innings":1,"over":12,"fans":3,"picks":{"0-5":1,"6-10":2,"11+":0}}` for the current run.

- **Nobody can copy the crowd.** Before the over starts the answer is 409, without any number. [PulseController](backend/src/main/java/com/krikbuzz/prediction/PulseController.java) asks the same rule, on the same row of the database, that decides if a prediction is still accepted.
- It returns only counts, never names.
- The picks of a started over cannot change, so the answer is kept in Redis for 5 minutes. If Redis is down, the database answers.
- The page asks once for each over, and only while the Predict tab is open. There is no extra WebSocket message.
- With fewer than 5 fans it shows "2 of 3 fans" and no percentage. Percentages are rounded, so they can add up to 99 or 101. The number of fans is always next to them.

</details>

<details>
<summary><b>Player of the Match race</b></summary>

The Predict tab also shows who leads the race for the Player of the Match: the top 3, their points, and a short reason such as "46 runs, 1 wicket". It changes after every over and every wicket.

| | Points |
|---|---|
| Batting | 1 for each run off the bat, 1 extra for a four, 2 extra for a six |
| Bowling | 25 for each wicket, but not for a run-out, and 1 for each legal ball without a run |
| Fielding | 8 for each catch or stumping |

- The browser adds the points up from the balls of the current match, in one function ([impact.ts](frontend/src/live/impact.ts)). There is no new endpoint and no AI. If the page does not have the older balls yet, it loads them once with `GET /balls`.
- **Fan pick:** choose one player until the first innings ends. It works without a login, because the pick is saved only on this device. It has nothing to do with the predictions and the leaderboard. The list has the players who have played a part so far, because the API does not send full team lists.
- **Result:** when the match ends, the card names the winner and says if the pick was right. It stays through the next match until it is dismissed. Players with the same points share the award.
- If balls of the match are missing, the race is marked as incomplete and no winner is named.

</details>

<details>
<summary><b>Match story</b></summary>

When a match ends, a card in the feed says "Match over. See the story". It never opens by itself. The story of the last finished match is also at the top of the Scorecard tab until the next match ends, so fans who come later get it too.

It has up to 6 slides: the result, the top batter, the best bowler, the best over with its balls one by one, the turning point, and the Player of the Match with the fan's own pick. A slide without data is left out, for example the best bowler if there were only run-outs.

- **Only real numbers.** Everything is counted in the browser from the balls of that one match ([story.ts](frontend/src/live/story.ts)). If a ball is missing, or if the balls do not add up to the stored score, no story is offered. There is no new endpoint. If a page has not seen the whole match, it loads the older balls once with `GET /balls`.
- **AI:** if there is a saved innings summary about the same batter or bowler, its sentence is shown below the numbers. The server has already checked it (see "Innings summary" above). Nothing else in the story comes from AI.
- **Turning point:** each over gets 10 points per wicket, plus the difference between its runs and the average over of that innings (the runs of the innings for every 6 legal balls). The highest number wins, and the earlier over if two are level. "How we chose this" shows the rule and the sum on the slide.
- **Who comes first when two are level:** the batter with fewer balls, the bowler with fewer runs, the earlier over. The Player of the Match is shared, as in the race.
- **Controls:** tap the right side or swipe to go on, tap the left third to go back, hold to pause. Arrow keys and Escape work too. A slide takes 6 seconds. It waits in a hidden tab. After a move with the keys or the buttons, nothing moves by itself any more. With reduced motion there is no animation, and nothing ever moves by itself.
- **The match goes on:** the live score is at the top of the story. The WebSocket and the feed keep running behind it, so no ball is missed.
- Once the balls are loaded it also opens offline, until the page is closed or reloaded.

</details>

<details>
<summary><b>Insights</b></summary>

A tap on a player's name in the scorecard or in the Player of the Match race, or on a team's name in the scorecard, opens numbers about their last matches.

- **Player:** recent form with a bar for the runs of each match, how and with which shot they got out, batting in overs 1 to 6, 7 to 15 and 16 to 20, runs by zone, and head to head against each bowler or batter.
- **Team:** the last results, wins batting first and chasing, totals, run rate and wickets lost in the three phases, extras, and the top run scorer and wicket taker, with both teams side by side.

Every number is counted in the browser from stored balls ([insights.ts](frontend/src/live/insights.ts), [playerStats.ts](frontend/src/live/playerStats.ts), [teamStats.ts](frontend/src/live/teamStats.ts)). There is no new endpoint and no AI, also not for the two sentences at the top.

- The page asks once for `GET /balls?since=0`, when insights are opened for the first time. That is at most 3000 balls, so about 11 complete matches, of which the newest 10 are used.
- Only complete matches count. The current one is left out, and so is one with a missing ball, which is normally the oldest.
- The size of the sample is always there. Under 30 balls, or under 3 dismissals, it says "Not enough balls yet" instead of a number.
- Above everything it says that the players are invented and the match is simulated. The ball simulator gives every player the same chances, so the numbers describe what happened and nothing more.

</details>

<details>
<summary><b>Share a moment</b></summary>

Wickets, fours, sixes and the innings summary have a Share button in the feed. It draws a picture in the browser, with a canvas and without the server, so it also works offline.

- Everything on the picture comes from that ball or summary. Only the name of the second team comes from the match, because a ball does not have it.
- Every picture and every text says that it is a simulated demo match.
- Long names and lines are wrapped and get smaller until they fit.
- A phone opens its own share sheet. A computer, or a phone that cannot share pictures, gets "Download picture" and "Copy text". If the picture cannot be made, the text is shared alone.

</details>

<details>
<summary><b>Stadium mode</b></summary>

A switch under the scoreboard, off at first. When it is on, a live four, six or wicket gives a short crowd sound, a vibration and a glow over the names of the players, never over the score. The choice is remembered on the device.

- **No sound file:** the browser calculates the crowd itself ([crowdSound.ts](frontend/src/live/crowdSound.ts)). A cheer goes up, and a wicket goes down like a gasp.
- **Only live moments:** missed balls after a reconnect are not celebrated. It is also quiet in a hidden tab, in the time machine, and while the match story is open.
- It is silent while the microphone listens or an answer or the radio is spoken. A mute button takes only the sound away.
- Browsers allow sound only after a tap. So after a reload the first sound comes after the next tap on the page.
- With reduced motion there is no glow. A device without vibration or sound simply leaves that part out.

</details>

<details>
<summary><b>Install it, and use it offline</b></summary>

Dugout is a PWA. On Android, Chrome shows a small "Install" button at the top of the page when it allows it. On an iPhone, open the page in Safari, tap Share and then "Add to Home Screen". Nothing pops up by itself.

**Without a network** the app still opens and shows the last scorecard and the last 60 balls, with a banner such as "Offline, last updated 9:42 PM". Predictions, chat and questions say that they need internet. Back online, it asks for all balls after the last saved one, in order, and then the banner goes away.

- The [service worker](frontend/sw.js) keeps only the files of the UI. It never touches `/api` or `/ws`.
- The match is saved in IndexedDB after every over and every wicket, when the connection breaks, and when the page is hidden.
- If the fan was away for more than about 1 hour and 40 minutes, more balls were missed than the server sends again (see "Every ball is stored" below). The feed then starts again with the newest ones and says so.
- After a deploy, an open page shows "New version available" with a "Refresh" button, within 5 minutes or as soon as the fan comes back to the app. A normal reload also brings the new version.
- If a browser has no service workers or no IndexedDB, everything else works as usual.

The app must have been opened once with a network before it works offline.

</details>

<details>
<summary><b>Every ball is stored</b></summary>

Every delivery of every run stays in PostgreSQL, with its sequence number. Nothing is deleted.

**A replay has at most the newest 3000 balls**, about 1 hour and 40 minutes of the demo match. That is the same for `GET /api/matches/{id}/balls` and for `/ws`. The REST answer has `oldestSeq`, the first ball that a replay can contain. If `since` is lower than `oldestSeq - 1`, some balls are missing in the answer. The WebSocket sends a `reset` message in that case.

**Why this limit?** All fans who reconnect are served from memory, and 3000 balls are the part that is kept there. Without a limit, one request with `since=0` would have to send all balls ever bowled, about 300 MB after two weeks. A fan who was away for longer wants the current match and not 12 old ones. The price is that such a client cannot get the older balls through the API, although they are in the database.

Measured with 500,000 stored balls: every query on balls uses an index, and the app loads only the newest 3000 when it starts. The database grows by about 13 GB a year, and with the backups the 20 GB disk is full after roughly 9 months ([DEPLOY.md](DEPLOY.md#disk)).

</details>

<details>
<summary><b>Two app instances</b></summary>

On the server the app runs twice behind Caddy, and both instances share PostgreSQL and Redis.

- **One of them bowls.** It holds a lease in the database, which it renews with every ball. When the next ball is due is read from the last ball in the database. So the other instance can go on at the same pace, with the next number.
- **Every fan gets everything**, on whichever instance they are. Balls, chat, the leaderboard, new commentary lines and innings summaries all go through Redis to both.
- **The number of fans is the total of both.** Each instance writes its own number into Redis every 5 seconds. A number that is not renewed is forgotten after 12 seconds.
- **AI budgets and rate limits are counted in Redis**, so two instances do not get twice as much.

Measured on a laptop, **not on the live server**: when the instance that bowls is stopped, the next ball comes after 2.5 to 2.6 seconds, as always. When it crashes, after 5.1 seconds. During a deploy the longest time between two balls was 2.9 seconds. That was with a ball every 2.5 seconds. Now there is one every 2 seconds. Only the deploy was measured again with that: 2.1 seconds. No ball was missing or came twice. The tables, the limits and the way back to one instance are in [DEPLOY.md](DEPLOY.md#two-app-instances).

[two-instances.js](tools/loadtest/two-instances.js) does these checks, and [TwoInstancesTest](backend/src/test/java/com/krikbuzz/live/TwoInstancesTest.java) runs two real instances in the normal tests.

</details>
