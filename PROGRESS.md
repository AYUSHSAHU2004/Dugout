# PROGRESS

Status: Phase 1 finished. Phase 2 not started.
Deadline: 27 Dec, 11:59 PM IST.

## Phases

Each phase starts only when its prompt is pasted.

- [x] 1. Skeleton
- [ ] 2. Auth
- [ ] 3. Score engine
- [ ] 4. Simulator + storage + REST
- [ ] 5. WebSocket hub
- [ ] 6. Deploy
- [ ] 7. Live UI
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

## Closed questions

All items from the comparison with BRIEF.md are decided: predictable overs, simulate on demo, live commentary, live leaderboard, bucket points, AI limits, replay size, the gap between loops, lost commentary after a reconnect, and how bank lines are picked.

## Known trade-offs (accepted)

- Replay: the brief asks for every ball after since. Demo balls older than the retained 3000 are deleted, so a client away for more than about 2 hours cannot get them all.
- Loop gap: if a chase ends early, fans have under 3 seconds to predict innings 1 over 1 of the next run. Over 2 is still open.

## Phase 1 decisions

- Spring Boot 4.2.1, PostgreSQL 17, Redis 8, Node 24.
- Spring Security, JPA and the Redis client are not in the pom yet. Each is added in the first phase that uses it.
- Compose publishes PostgreSQL on 5433 and Redis on 6380, on this computer only, so they do not clash with other projects.
- Compose has a default database password (local-dev-only) so that a clean clone starts without a .env file. Any deployed database must use a real one.
- Tests are not run inside the Docker build, because they need Docker themselves. CI runs them in their own job.
- Wrong content type returns 400, and wrong HTTP method returns 405 in the same error shape. 405 is not in the contract's status list.

## Known issues

- The CI workflow has not run yet. It runs on the first push to GitHub.
- JAVA_HOME on this computer points to Java 21. Maven needs it set to the installed JDK 25.
- The first Docker build takes several minutes because it downloads all Maven dependencies. Later builds reuse them unless pom.xml changes.

## Next

- Phase 2 (auth), when its prompt is pasted.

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
2. *What do virtual threads give you here?* Each request gets a cheap thread that does not hold an operating system thread while it waits for the database. Many slow requests can wait at once. The database connection pool is still a limit.
3. *Why is the primary key of balls (match_id, seq)?* The database itself then refuses two balls with the same number in a match. The same index also makes "all balls after seq N, in order" fast, which is what a reconnecting fan needs.
