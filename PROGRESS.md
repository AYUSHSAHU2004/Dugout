# PROGRESS

Status: project setup only. No app code exists yet.
Deadline: 27 Dec, 11:59 PM IST.

## Phases

Each phase starts only when its prompt is pasted.

- [ ] 1. Skeleton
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

## Decisions

Full wording is in CLAUDE.md.

- Simulate: optional count of 1 to 36, default 1. Returns 200 with the created balls. Allowed on demo and sandbox, through the same advanceBall method and row lock as the scheduler. Our tests use only sandbox.
- Chat: live messages over the WebSocket, plus a public GET for the last 50.
- Predictions: the server works out the run. The API accepts any over that has not started; the UI offers only the next over.
- Points: exact bucket 10, either neighbouring bucket 3, otherwise 0.
- Leaderboard: over_result and leaderboard are broadcast after an over is scored. The UI also fetches on page load and after a reconnect.
- Commentary: a separate WebSocket message. A ball is never resent. Replays include the saved line.
- Replay size: the newest 3000 demo balls are kept, never deleting the current run. GET /balls also returns oldestSeq and latestSeq.
- Admin: one account seeded from env vars. Signup always creates a fan.
- AI: any OpenAI-compatible provider, with separate settings for commentary, ask and moderation. The app runs without keys.
- AI limits: a pre-generated AI commentary bank, plus live LLM calls within a budget (Phase 10).
- SIM_INTERVAL_MS=2500. The brief requires at least one ball every 3 seconds, so demo never pauses between loops.

## Closed questions

All items from the comparison with BRIEF.md are decided: predictable overs, simulate on demo, live commentary, live leaderboard, bucket points, AI limits, replay size, and the gap between loops.

## Known trade-offs (accepted)

- Replay: the brief asks for every ball after since. Demo balls older than the retained 3000 are deleted, so a client away for more than about 2 hours cannot get them all.
- Loop gap: if a chase ends early, fans have under 3 seconds to predict innings 1 over 1 of the next run. Over 2 is still open.

## Known issues

- Phase 5/10: if a client drops after getting a ball but before its commentary message, reconnecting with since=<last seq> does not bring that line back, because the ball itself is not replayed.
- Phase 10: the brief wants commentary "generated from the ball data only". Bank lines are written before the ball exists, so they must be picked and filled in from that ball's data.

## Next

- Phase 1 (skeleton), when its prompt is pasted.
