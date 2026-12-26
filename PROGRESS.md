# PROGRESS

Status: Phase 7 (Live UI) is done. Phase 6 is paused before the deploy (see below).
Deadline: 27 Dec, 11:59 PM IST.

## OPEN: the deploy is still pending

Phase 6 is paused since 26 Dec, because no payment card is at hand. Steps 1 (local limit test) and 2 (render.yaml and DEPLOY.md) are done and pushed. Nothing was created on Render.

**Still to do in Phase 6**

- Step 3: create the Blueprint in the dashboard, as described in DEPLOY.md under "First deploy".
- Step 4: the checks on the live link, listed below.
- Then write the EXPLAIN section for Phase 6.

**Rules until the deploy**

- Work goes on against the local docker compose stack.
- At the end of every phase, also run the app with `--memory=512m --cpus=0.5` and the 50-client load test. Targets: under 420 MB, no ball slower than 500 ms, no gap over 3 seconds.
- At the end of every phase, remind me that the deploy is still pending.
- Skip every check on the live link, and add it to this list.

**To check on the live link after the deploy**

- [ ] /api/health is exactly {"status":"ok"}
- [ ] Signup and login work. Simulate gives a fan 403, and 401 without a token.
- [ ] The login limit cannot be avoided with made-up IP headers
- [ ] 5 minutes of demo with no gap over 3 seconds
- [ ] 50-client load test for 60 seconds, with the reconnect replay
- [ ] After a restart, seq continues with no repeat
- [ ] How long a deploy pauses demo (write it in DEPLOY.md)
- [ ] Memory use from Render's metrics
- [ ] Live URL and expiry date of the database are in DEPLOY.md
- [ ] The UI on a real phone: feed, login, and 20 seconds in flight mode

## Phases

Each phase starts only when its prompt is pasted.

- [x] 1. Skeleton
- [x] 2. Auth
- [x] 3. Score engine
- [x] 4. Simulator + storage + REST
- [x] 5. WebSocket hub
- [ ] 6. Deploy (Render): paused, steps 3 and 4 pending
- [x] 7. Live UI
- [ ] 8. Predictions
- [ ] 9. LLM client + chat
- [ ] 10. AI commentary
- [ ] 11. Ask the match
- [ ] 12. Polish
- [ ] 13. Two instances + innings summary
- [ ] 14. Bonus
- [ ] 15. Contract tests
- [ ] 16. Docs

## Done

- BRIEF.md read fully and compared with CLAUDE.md
- CLAUDE.md, .gitignore and .env.example created, then updated with the decisions below
- Phase 1: Spring Boot app with GET /api/health, JSON errors and SPA fallback; Flyway V1 with 8 tables; React + Tailwind placeholder page; Dockerfile; docker-compose.yml; CI workflow; 16 backend tests on a real PostgreSQL
- Phase 2: signup, login, JWT with fan and admin roles, admin seeding, failed-login rate limit in Redis; 49 backend tests in total
- Phase 3: scoring engine in plain Java; 25 tests, including a hand-scored 2-over fixture and 500 random matches; 74 backend tests in total
- Phase 4: ball generator, advanceBall, always-live demo match with a lease, hourly cleanup, matches, scorecard, balls and simulate endpoints; 102 backend tests in total
- Phase 5: WebSocket hub at /ws with one loop for replay and live, Redis fan-out, 500 ms database safety net, presence, and tools/loadtest; 122 backend tests in total
- Phase 7: the UI "Dugout" with live scoreboard, feed, scorecard, signup, login and an admin panel for sandbox; the useMatchSocket hook; 28 frontend tests, which also run in CI. The backend was not changed (125 tests).

## Decisions

Full wording is in CLAUDE.md.

- Simulate: optional count of 1 to 36, default 1. Returns 200 with the created balls. Allowed on demo and sandbox, through the same advanceBall method and row lock as the scheduler. Our tests use only sandbox.
- Chat: live messages over the WebSocket, plus a public GET for the last 50.
- Predictions: the server works out the run. The API accepts any over that has not started; the UI offers only the next over.
- Points: exact bucket 10, either neighbouring bucket 3, otherwise 0.
- Leaderboard: over_result and leaderboard are broadcast after an over is scored. The UI also fetches on page load and after a reconnect.
- Commentary: a separate WebSocket message. A ball is never resent. Replays include the saved line.
- Lost commentary: after a reconnect the UI refetches from lastSeq - 10 and only fills in missing lines on balls it already has.
- Commentary bank: a line is picked by what happened on that ball, and only names are filled in. Bank lines contain no numbers. README must describe the bank and the live LLM layer honestly.
- Replay size: the newest 3000 demo balls are kept, never deleting the current run. GET /balls also returns oldestSeq and latestSeq.
- Admin: one account seeded from env vars. Signup always creates a fan.
- AI: any OpenAI-compatible provider, with separate settings for commentary, ask and moderation. The app runs without keys.
- AI limits: a pre-generated AI commentary bank, plus live LLM calls within a budget (Phase 10).
- SIM_INTERVAL_MS=2500. The brief requires at least one ball every 3 seconds, so demo never pauses between loops.
- Hosting: Render in Singapore, instead of EC2. App on Starter (512 MB, 0.5 CPU), PostgreSQL on the free plan, Redis on free Key Value. Nothing else that costs money. The 30-day expiry of the database is accepted.

## Closed questions

All items from the comparison with BRIEF.md are decided: predictable overs, simulate on demo, live commentary, live leaderboard, bucket points, AI limits, replay size, the gap between loops, lost commentary after a reconnect, and how bank lines are picked.

## Known trade-offs (accepted)

- Replay: the brief asks for every ball after since. Demo balls older than the retained 3000 are deleted, so a client away for more than about 2 hours cannot get them all.
- Loop gap: if a chase ends early, fans have under 3 seconds to predict innings 1 over 1 of the next run. Over 2 is still open.

## Phase 1 decisions

- Spring Boot 4.2.1, PostgreSQL 17, Redis 8, Node 24.
- Compose publishes PostgreSQL on 5433 and Redis on 6380, on this computer only, so they do not clash with other projects.
- Compose has a default database password (local-dev-only) so that a clean clone starts without a .env file. Any deployed database must use a real one.
- Tests are not run inside the Docker build, because they need Docker themselves. CI runs them in their own job.
- Wrong content type returns 400, and wrong HTTP method returns 405 in the same error shape. 405 is not in the contract's status list.

## Phase 2 decisions

- A bad token is treated like no token. Protected paths answer 401, and public paths still work for a browser that holds an expired token.
- Tokens expire exactly 24 hours after login. Spring's default 60 seconds of extra time is turned off.
- If the admin email already has an account, seeding makes it the admin and replaces its password. Changing ADMIN_PASSWORD and restarting therefore changes the admin password.
- If ADMIN_EMAIL or ADMIN_PASSWORD is blank, the app starts without an admin and logs a warning.
- After 10 failed logins, that IP and email pair must wait even with the right password, until 60 seconds after the first failure.
- Compose makes up a random JWT_SECRET at each start if none is set, so a clean clone starts and no secret is in the repo.
- Security errors go through the same GlobalExceptionHandler as all others.

## Phase 3 decisions

- The engine picks the next bowler, not the caller. The bowlers take turns in a fixed order, and a team must have at least 5. So nobody can bowl two overs in a row or more than 4 overs.
- The state always describes the NEXT ball: who faces, who bowls, and which balls of the current over are already bowled. After the last ball of innings 1 it already describes innings 2, and the final innings 1 score stays in firstInnings.
- For the ball JSON, the batters, bowler and over come from the state BEFORE the ball. The score comes from the state after it, from the innings the ball was bowled in.
- The winning run ends the match, so a wicket on that same ball does not count. All runs of the winning ball are added.
- Run out: runs completed before it count, and the new batter takes the place of the one who is out.
- 4 and 6 off the bat always count as boundaries. An all-run four is not modelled.
- Impossible balls are refused with an exception, for example bowled on a wide.

## Phase 4 decisions

- payload in the balls table holds the ball JSON. The commentary and ts fields are read from their own columns, so adding commentary later never rewrites the ball.
- ts is taken from the database just before the commit, while the row is locked, so it rises together with seq.
- GET /balls reads latestSeq first and returns balls up to exactly that seq. So latestSeq always matches the last ball in a full answer.
- For a match without balls, oldestSeq and latestSeq are 0.
- The lease is one INSERT ... ON CONFLICT DO UPDATE statement. It creates, renews or takes over the lease, using only the database's clock.
- nextPrediction is the next over that has not started. Between two overs that is the over about to start. It is never null, because after the last over comes innings 1 over 1 of the next run.
- Cleanup runs once an hour, so between two cleanups there can be up to about 1440 balls more than the limit.
- The generator never creates a wicket on the winning run.
- In the tests the demo match bowls one ball at startup and then stays still.

## Phase 5 decisions

- The order on a connection is: hello, then reset if balls are missing, then the balls. hello.latestSeq is the last ball counted in the scorecard inside hello. Both come from the same database row.
- "Latest" for a new connection is the last seq in the database, not in the ring. So a fan who comes from another instance that is slightly ahead is not treated as being from the future.
- A fan who falls more than 3000 balls behind while connected also gets a reset, because the check is inside the sending loop.
- Each ball is published to Redis on its own virtual thread. With Redis down a publish waits 2 seconds, and that must not slow down the match. Messages can then arrive in the wrong order, which the ingest rule handles.
- If Redis is down when the app starts, the app starts anyway and tries to listen again every 5 seconds.
- WebSocket compression is off. It would compress the same ball again for every fan and keep a buffer in memory for each.
- /ws accepts connections from any website. The feed is public and uses no cookies, so there is nothing to steal.
- A since that is not a whole number, is negative, or is too big for a 64-bit number is closed with 4400. A matchId that is missing is closed with 4404.
- The server closes a fan with 1001 when nothing was heard for 60 seconds.
- Load test on this laptop, 60 seconds, app and script both in Docker so that they share one clock. 50 clients: p50 19 ms, p95 37 ms, max 44 ms. 500 clients: p50 141 ms, p95 279 ms, max 375 ms. No gap or duplicate, and all 10 clients that went offline got their missed balls first.
- Also checked by hand: Redis stopped for 20 seconds during the match (no ball lost, still about 2.6 seconds between balls), app started with Redis down, a client that never answers pings (dropped after 62 seconds), and since=0 after old balls were deleted (reset, then the rest).
- The load script watches for `seconds`, then 15 seconds offline, then 10 seconds after the reconnect. Balls from before a reconnect do not count in the delay numbers.

## Phase 6 decisions

Step 1: the app in Docker with 512 MB and 0.5 CPU, next to a database with 0.1 CPU and 256 MB like Render's free plan, holding more than 3000 balls. 50 clients for 3 minutes. Meanwhile 50 users signed up and logged in at the same moment, and later 50 more over one minute.

| | Target | Before | After |
|---|---|---|---|
| Startup | - | 69 s | 53 s |
| Peak memory | under 420 MB | 305 MB | 293 MB |
| Slowest ball | under 500 ms | 2905 ms | 193 ms |
| Longest wait between balls | 3 s at most | 35.6 s | 2.7 s |
| Restarts | 0 | 0 | 0 |

"Before" is a shorter run (40 seconds, one burst of 50 users).

- Requests and timers run on ordinary threads now, and only the live feed uses virtual threads. This replaces the Phase 1 choice. On half a CPU all virtual threads share one real thread, so 50 signups kept it busy and the next ball had to wait.
- Passwords are hashed one at a time on a thread of their own (OwnThreadPasswordEncoder). Without it, the same 3-minute run had waits of up to 9.3 seconds between balls.
- Java uses only its quick compiler (C1), and the heap gets at most half of the memory. Both are in the Dockerfile.
- The database pool stays at 10 connections. The database was not the limit: with an unlimited database the gap was the same.
- tools/loadtest has a new script, logins.js. loadtest.js now also fails if a client waits more than 3 seconds between two live balls.

Step 2: render.yaml, DEPLOY.md and the settings for Render.

- The database address: Render gives the host, port and name separately too, so application.yml puts the JDBC address together from them. No code has to take a URL apart. DB_URL still works and wins if it is set.
- The fan's real IP comes from the header CF-Connecting-IP. Render's docs do not say how the IP arrives, so this was checked: all sites on onrender.com are behind Cloudflare, and a request that brings its own CF-Connecting-IP is refused with 403 before it reaches any app. X-Forwarded-For is not used, because it keeps what the caller wrote. Step 4 checks this again on the live site.
- onrender.com has no IPv6 addresses. With IPv6, one person could use a new IP for every login.
- The database and Redis accept no connections from the internet. For a backup, the own IP is added in the dashboard for a few minutes.
- Admin email and password are typed into the dashboard while the Blueprint is created, so the first deploy is done there by hand.
- render.yaml was checked against Render's official schema. The backup and restore commands in DEPLOY.md were run locally, and the match continued after the restored ball.

## Phase 7 decisions

- The app is called "Dugout" in the UI, with the tagline "Never miss a ball". The repository, the jar and the brief still say Krikbuzz Live.
- The score, wickets, overs, run rate and target are always the server's own, from the latest ball. The server sends no required rate, and the ball JSON is frozen, so requiredRate() in ballText.ts works it out from the server's target, runs and overs.
- The over total in the feed is the sum of "runs" of that over's balls. If the start of the over is not loaded, no total is shown.
- Opening the page loads the newest 60 balls. The hook keeps up to 600, and the feed draws at most 300 rows, separators included.
- While the fan has scrolled down, new balls are not drawn at all but wait behind the button. So nothing can move on the screen, in any browser.
- While catching up, the balls are drawn all at once at the end, because there can be hundreds.
- The server sends presence every 5 seconds, so 12 seconds of silence mean that the connection is dead. Browsers often do not notice this by themselves.
- While the browser says it is offline, the hook does not try to connect. It waits for the "online" event.
- After a reset (balls deleted on the server), or if the server's latest seq is lower than ours (a new database), the hook starts over with the newest balls. Without the second rule the feed would stay frozen after the free database is replaced.
- The scorecard comes with every hello, and is loaded again after an over, a wicket or a winning run.
- No router or state library. router.tsx is about 35 lines. Pages: /, /matches/{id}, /login and /signup.
- The login is kept in localStorage, so it survives a reload. The UI reads the expiry time from the token and logs out at that moment. A 401 from the server does the same.
- The admin panel is on /matches/sandbox and is only drawn for the admin. The server checks the role anyway: a fan who calls simulate directly gets 403.
- The font Archivo is part of the build (93 KB), so no other website is contacted.

Checked in Chrome, with the app at 512 MB and 0.5 CPU:

| Check | Result |
|---|---|
| Offline for 20 seconds, at 360 px and 1280 px | 8 balls missed, all shown once, equal to GET /balls |
| Network dead for 20 seconds without the browser noticing | noticed after about 12 seconds, then the same result |
| App container restarted while the page is open | recovered by itself, no ball missing or repeated |
| Scorecard compared with GET /api/matches/demo | equal, after two overs and at both widths |
| Horizontal scroll at 320, 360 and 1280 px | none, on every page and tab |
| Tap targets | all at least 44 px, except the link inside the "login has expired" sentence |
| Load test, 50 clients | p50 10 ms, p95 16 ms, max 21 ms, longest wait between balls 2.5 s, peak memory 273 MB |

## Known issues

- Phase 7: after a single, the scoreboard still names the batter who faced the last ball as striker, until the next ball. The ball JSON does not say who faces next, and the client does not work it out. After an over or a wicket it is right at once, because the scorecard is loaded again.
- Phase 7: after a restart the page can take up to 12 seconds longer than the server to come back, because of the waiting time between two tries (8 seconds plus the random part).
- Phase 7: Chrome itself writes a line to the console for a failed connection during a server restart, and for a 401 after a wrong password. A page cannot prevent that. In normal use the console is empty.
- Phase 7: only Chrome was checked. Safari, Firefox and a real phone were not.
- Phase 7: commentary messages are tested only with a fake socket, because the server sends none before Phase 10.
- Phase 7: a script injected into the page could read the token from localStorage. React escapes all text, and there is no code that inserts HTML.
- Phase 7: every open page loads the scorecard at the same moment after each over. With very many fans this is a burst of requests. Sending it over the WebSocket, or a short cache, would solve it.

- When 50 people sign up in the same second, the last one waits about 24 seconds. The match is not affected. Spread over a minute, each signup or login takes about 0.4 seconds.
- Anyone who sends very many logins with different emails makes all other logins wait, because the limit counts per IP and email pair.
- After a crash the app needs about a minute to start on 0.5 CPU, and no balls are bowled in that time.
- The local limit test ran on this laptop. Render's CPU may be slower, so step 4 repeats it on the live server.

- Phase 13: presence counts only the fans on the same instance. With two instances the counts must be added up, for example in Redis.
- Phase 10: the ring keeps the ball as it was when it was bowled, with "commentary":null. When a line is saved, the ball in the ring must be replaced, or a replay over the WebSocket would not include it.
- The WebSocket replays at most the newest 3000 balls (the ring). GET /balls can return a few more, because the database is cleaned up only once an hour and sandbox is never cleaned up.

- Phase 13: if the instance holding the lease crashes, the lease must expire before another takes over. That gap is up to about 7.5 seconds (7.4 measured). A normal shutdown releases the lease, so the gap is then at most one tick.
- While a single instance restarts, no balls are bowled. The match continues with the next seq once it is up.
- An over offered for prediction may never be bowled if the innings ends early. Phase 8 must decide what happens to those predictions.
- From Windows, the load script measures a moving clock offset (316 ms at the start, 136 ms at the end of one run), because of Docker's clock on this laptop. The order checks are still right, but the delays are only reliable when the script also runs in Docker, or against the live server.
- The load script corrects for the web server's clock. In Phase 6, if the database runs on another machine with a different clock, the delays are off by that difference.
- A plain GET /ws without a WebSocket upgrade answers 400 with plain text, not with the JSON error shape.
- On this laptop, Docker has a clock that runs slow and jumps forward about half a second every 30 seconds. Stored ball times then show some gaps of up to 3.2 seconds, although the real gaps stay near 2.5 seconds. Phase 6: measure the gaps on the live server, where this should not happen.
- If Redis is down, login fails with a 500 after about 2 seconds. Signup and existing tokens still work.
- Phase 6, Render: a free database expires 30 days after it is created.
- Phase 13: two app instances need the same JWT_SECRET, so it must be set in .env there.
- A token stays valid until it expires. There is no logout on the server, and changing the admin password does not end old admin tokens.
- If ADMIN_EMAIL is changed, the old admin account stays an admin.
- Phase 12: Spring Security marks every response, including the JS and CSS files, as not cacheable.
- JAVA_HOME on this computer points to Java 21. Maven needs it set to the installed JDK 25.
- The first Docker build after a pom.xml change takes several minutes because it downloads all Maven dependencies.

## Next

- Phase 8 (Predictions), when its prompt is pasted.
- Phase 6, steps 3 and 4, as soon as a payment card is at hand.

## EXPLAIN: Phase 1

**What was built.** One Spring Boot jar that serves both the UI and the API on port 8080, with its database tables created by Flyway. Docker Compose starts it together with PostgreSQL and Redis.

**How the data flows.**

1. `docker compose up --build` builds the frontend, copies it into the backend's static folder, and builds one jar.
2. PostgreSQL and Redis must report healthy before the app starts. Flyway then runs V1 before the app accepts requests.
3. A request to /api/health goes to HealthController, which returns {"status":"ok"}.
4. Any path without a controller goes to SpaResourceResolver. A real file is returned as it is. A page path such as /matches/demo returns index.html. An unknown /api, /ws or file path returns nothing, so Spring throws NoResourceFoundException.
5. GlobalExceptionHandler turns that exception, and any other, into {"error","message"}.

**Questions an interviewer may ask.**

1. *Why does an unknown /api path not return index.html?* A client expecting JSON would get a 200 with HTML and fail in a confusing way. A JSON 404 says what is wrong.
2. *Where do you use virtual threads, and where not?* Each connected fan has one, because it mostly waits and is cheap. Requests use ordinary threads. On half a CPU all virtual threads share one real thread, and a burst of signups made the balls late (measured in Phase 6).
3. *Why is the primary key of balls (match_id, seq)?* The database itself then refuses two balls with the same number in a match. The same index also makes "all balls after seq N, in order" fast, which is what a reconnecting fan needs.

## EXPLAIN: Phase 2

**What was built.** Fans can sign up and log in. Both return a signed token that holds the user id and role. The server checks the role on every request to a protected path.

**How the data flows.**

1. Signup: AuthController passes the body to AuthService. AccountRules cleans and checks the values. The password is hashed with BCrypt, the user is saved as a fan, and JwtService creates the token.
2. Login: LoginRateLimiter first asks Redis how often this IP and email failed in the last minute. Then the password is checked against the stored hash. A failure adds one to the Redis counter.
3. Later requests send "Authorization: Bearer token". JwtFilter checks the signature and expiry, then tells Spring Security the user id and role.
4. SecurityConfig has the rules. /simulate needs the admin role. No valid token gives 401 and a fan token gives 403.
5. At startup, AdminSeeder creates the admin from the env vars.

**Questions an interviewer may ask.**

1. *Can a fan make themselves admin?* No. SignupRequest has no role field, so a role in the body is dropped, and the User constructor always sets "fan". Editing the role inside a token breaks its signature, so it gets 401.
2. *Why count failures in Redis and not in memory?* All app instances share the count, and it survives an app restart. Redis also deletes the counter by itself after 60 seconds.
3. *Why check a password hash when the email does not exist?* BCrypt is slow on purpose. Without that check, unknown emails would be answered faster, and the timing would show which emails have accounts.

## EXPLAIN: Phase 3

**What was built.** ScoreEngine.apply takes the match as it is and one ball, and returns the match after that ball. It uses no Spring, database, clock or random numbers.

**How the data flows.** apply works in five steps:

1. Add the ball to the scorecard: team, batter and bowler.
2. Swap the batters if they ran an odd number.
3. Check whether the innings is over: target reached, 10 wickets, or 120 legal balls. If so, start innings 2 or finish the match.
4. After a wicket, bring in the next batter.
5. After 6 legal balls, swap the batters again and bring on the next bowler.

**One wide, step by step.** This is ball 3 of the fixture. The score is 5/0 after 0.2 overs. A2 faces B7 and has 4 runs from 1 ball. The ball is Delivery(runsBat 0, extras 1, WIDE, no wicket).

1. Team runs go from 5 to 6 and extras from 0 to 1. legal() is false for a wide, so legal balls stay at 2 and the overs text stays "0.2". A2 still has 4 from 1 ball, because a wide is not a ball faced. B7 is charged 1 run, from 5 to 6.
2. runsRun() is the extras minus the penalty run: 1 - 1 = 0. The batters did not run, so A2 keeps the strike.
3. No target, no wickets, 2 legal balls: the innings goes on.
4. No wicket, so nobody comes in.
5. The ball is not legal, so the over cannot end on it. thisOver now has 3 balls but only 2 legal ones, so the over will have at least 7 balls.

**One wicket, step by step.** This is ball 6 of the fixture. The score is 7/0 after 0.4 overs. A1 faces B7 and has 1 run from 1 ball. The ball is Delivery(runsBat 0, extras 0, null, Wicket(A1, CAUGHT, B3)).

1. checkPlayerOut confirms that A1 is the striker, because only a run out can remove the other batter. Runs stay at 7, wickets go from 0 to 1, and legal balls from 4 to 5, so the overs text is "0.5". A1's card becomes 1 from 2 balls, "c B3 b B7". B7 gets the wicket, because it is not a run out.
2. No runs, so no swap.
3. 1 wicket and 5 legal balls: the innings goes on.
4. nextBatter is 2, which is the third name in the batting order: A3. A3 gets a new card and takes A1's place, so A3 faces the next ball. nextBatter becomes 3.
5. Only 5 legal balls, so the over continues.

**Questions an interviewer may ask.**

1. *Why is the engine separate from Spring and the database?* The rules can be tested in milliseconds, and the same balls always give the same score. The simulator only decides what happens on a ball. The engine alone decides what it means.
2. *Why store legal balls and not "12.4"?* "12.4" means 12 overs and 4 balls, not the number 12.4. 98 runs in 76 balls is 7.74 an over, but 98 / 12.4 gives 7.90, which is wrong. The text is made only for display.
3. *How do you know the scoring is right?* Three ways: a test for each rule, two overs scored by hand and compared field by field, and 500 random matches where the totals must agree after every ball. Breaking eight rules on purpose made the tests fail each time.

## EXPLAIN: Phase 4

**What was built.** The demo match runs by itself, one ball every 2.5 seconds, forever. Every ball is stored in PostgreSQL. Fans can read matches, scorecards and balls over REST, and the admin can add balls.

**How the data flows.**

1. Every 2.5 seconds DemoSimulator.tick runs. It first asks SimLease whether this instance may simulate. If not, it does nothing.
2. MatchService.advanceBall opens one transaction. It reads the match row with SELECT ... FOR UPDATE, which locks it. If the match is complete, it starts the next run with the teams swapped.
3. DeliveryGenerator invents a ball. ScoreEngine.apply works out the new score.
4. The ball is stored with seq = last_seq + 1, and the match row gets the new state and last_seq. Then the transaction commits, so either both are saved or neither.
5. Only after the commit is BallCommitted published. Phase 5 will listen to it.
6. GET /api/matches/{id}/balls?since=N reads the balls after N in seq order.

**Why a lease and not just @Scheduled on every instance.** @Scheduled knows nothing about other instances. With two instances, both would bowl every 2.5 seconds, so the match would run at double speed. The row lock would still keep seq correct, but the pace would be wrong. With the lease, all instances tick, but only the holder bowls. If the holder dies, it stops renewing, the lease expires after 5 seconds, and another instance takes over without anyone doing anything. A fixed setting such as "instance 1 simulates" would stop the match when instance 1 dies.

**Questions an interviewer may ask.**

1. *How can seq have no gaps and no repeats, even with parallel calls?* Each call locks the match row, so they take turns. Each reads the last_seq that the one before committed. If something fails, the ball and last_seq roll back together. The primary key (match_id, seq) is a second safety net.
2. *Why fixed rate and not fixed delay?* Fixed delay waits 2.5 seconds after the work ends, so slow work makes the gap longer. Fixed rate measures from start to start.
3. *What if an instance freezes, loses the lease, and then wakes up in the middle of a tick?* It might bowl one extra ball. The row lock still gives that ball the next seq, so nothing breaks. The lease controls the pace. The lock protects the data.

## EXPLAIN: Phase 5

**What was built.** /ws sends every ball to every connected fan. A fan who reconnects with the last seq they have gets exactly the balls they missed, and then the live ones.

**The classes.**

- BallPublisher sends each new ball to Redis.
- MatchFeeds receives balls from Redis and holds one MatchFeed per match. It also runs the 500 ms database check and sends presence.
- MatchFeed holds the newest 3000 balls as finished JSON (the ring) and the set of connected fans.
- LiveClient is one connected fan: the seq of the last ball sent, a small queue for other messages, and one virtual thread that sends.
- LiveSocketHandler checks matchId and since when a fan connects, and tells the LiveClient when the fan leaves.

**How the data flows.**

1. advanceBall commits a ball and publishes BallCommitted. BallPublisher turns the ball into JSON once and sends {matchId, seq, json} to the Redis channel "balls".
2. Every instance, including the one that bowled, gets it and calls MatchFeed.ingest. If it is the next seq, it is added. If it is old, it is ignored. If balls are missing before it, they are read from the database first.
3. MatchFeed then wakes every LiveClient. Waking only gives a signal. It never waits for a fan.
4. Each LiveClient thread sends all balls in the ring after lastSentSeq, in order. Then it sends one other message if there is one, and looks for balls again. With nothing left to do, it sleeps until the next signal or ping.
5. When anything fails or the fan leaves, the thread ends. Its finally block removes the fan from the feed and closes the socket. The queue and lastSentSeq belong to the LiveClient, so they go with it.

**Why there can be no gap between replay and live.** There is no replay code and live code, only one loop: "send everything after lastSentSeq". A fan with since=100 starts with lastSentSeq=100. If ball 105 is bowled while 101 to 104 are being sent, it is in the ring, and the loop reaches it in its turn. The fan joins the feed before the loop first looks at the ring, so a ball is either already in the ring at that first look, or its signal makes the loop run again.

**Questions an interviewer may ask.**

1. *How does a reconnecting fan get missed balls?* The browser remembers the last seq and connects with since=seq. The server sets that fan's lastSentSeq to it, and the normal sending loop does the rest. If the balls are older than the ring, the fan first gets a reset message, so the UI knows that there is a hole.
2. *What happens if Redis goes down?* Balls are still committed to PostgreSQL. Every instance asks the database for newer balls every 500 ms, so fans get them up to about half a second later. When Redis is back, old messages are ignored because their seq is not new.
3. *What if one fan has a very slow phone?* Only that fan's thread waits. Other threads never write to that socket, and the queue for other messages drops its oldest when it is full. If one send takes more than 5 seconds, that fan is disconnected and can come back with since. Balls need no queue per fan, because all fans read the same ring.

## EXPLAIN: Phase 7

**What was built.** The page a fan sees: a scoreboard that stays on top, a live feed, the full scorecard, and signup and login. It works on a 320 px phone and on a desktop. Predict, Chat and Ask only say that they are coming.

**The files.**

- live/useMatchSocket.ts: the connection. It returns the balls and the status, and draws nothing.
- live/useScorecard.ts: decides when the scorecard must be loaded again.
- live/ballText.ts: turns a ball into words and marks, for example "Wide, 2 runs" and "2wd".
- live/MatchPage.tsx puts Scoreboard, Feed, Scorecard and Tabs together.
- api.ts makes all REST calls and turns every failure into an ApiError with the server's code and message.
- session.ts knows who is logged in and ends the login when the token expires.

**How the data flows.**

1. The page opens. The hook asks GET /api/matches/demo for the latest seq, then GET /balls for the 60 balls before it. lastSeq is now the last ball it has.
2. It opens /ws with since=lastSeq. A ball that was bowled between the two steps has a higher seq, so the server sends it first.
3. For each ball: seq <= lastSeq is ignored. seq = lastSeq + 1 is added. Anything higher means a gap, so the hook asks GET /balls?since=lastSeq until the gap is closed.
4. The connection breaks. The hook waits 0.5, 1, 2, 4 and then 8 seconds between tries, plus a random part. "online" and a visible tab skip the wait.
5. It connects with since=lastSeq again. hello says what the latest ball is. Until the hook has that ball, the status is "catching up". Then it shows "Caught up 7 balls".
6. It then asks for the last 10 balls once more and copies only missing commentary into balls it already has.
7. React draws the new list. The scoreboard shows the score object of the last ball.

**Questions an interviewer may ask.**

1. *How do you make sure that no ball is missing or shown twice?* One number decides everything: lastSeq. A ball is only added if it is exactly the next one. A lower one is a repeat, and a higher one means a gap, which is filled before anything else is added.
2. *Why is lastSeq in a ref and not in state?* The socket's functions are created once and would keep seeing the old state value. A ref always gives the current value, and changing it does not draw the page again.
3. *Why a random part in the waiting time?* When the server restarts, all fans lose the connection in the same moment. Without it they would all come back in the same moment too, again and again.
