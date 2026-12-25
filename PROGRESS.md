# PROGRESS

Status: Phase 2 finished. Phase 3 not started.
Deadline: 27 Dec, 11:59 PM IST.

## Phases

Each phase starts only when its prompt is pasted.

- [x] 1. Skeleton
- [x] 2. Auth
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
- Phase 2: signup, login, JWT with fan and admin roles, admin seeding, failed-login rate limit in Redis; 49 backend tests in total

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

## Known issues

- POST /api/matches/{id}/simulate is a STUB. It checks the role and always returns {"balls":[]}, even for an unknown match. Phase 4 replaces it.
- If Redis is down, login fails with a 500 after about 2 seconds. Signup and existing tokens still work.
- Phase 6: behind a hosting proxy, every fan would seem to have the proxy's IP, so the login limit would count per email only. The app must be told to trust the proxy's forwarded address.
- Phase 13: two app instances need the same JWT_SECRET, so it must be set in .env there.
- A token stays valid until it expires. There is no logout on the server, and changing the admin password does not end old admin tokens.
- If ADMIN_EMAIL is changed, the old admin account stays an admin.
- Phase 12: Spring Security marks every response, including the JS and CSS files, as not cacheable.
- JAVA_HOME on this computer points to Java 21. Maven needs it set to the installed JDK 25.
- The first Docker build after a pom.xml change takes several minutes because it downloads all Maven dependencies.

## Next

- Phase 3 (score engine), when its prompt is pasted.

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
