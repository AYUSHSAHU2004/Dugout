# Architecture

How Dugout works inside. [README.md](README.md) says what it does and how to run it, [DEPLOY.md](DEPLOY.md) is about the server, and [PROGRESS.md](PROGRESS.md) has every decision with its reason.

**In short:** PostgreSQL is the source of truth. A ball is saved there first and only then sent to anyone. Redis passes messages between the two app instances and counts limits. AI is never in the way of a ball.

- [The system](#the-system)
- [Data model](#data-model)
- [The path of one ball](#the-path-of-one-ball)
- [Reconnect replay](#reconnect-replay)
- [Prediction locking](#prediction-locking)
- [AI guardrails](#ai-guardrails)
- [Two instances and failover](#two-instances-and-failover)
- [Trade-offs](#trade-offs)
- [What breaks first at 100,000 fans](#what-breaks-first-at-100000-fans)

## The system

```mermaid
flowchart TB
    fan["Browser or installed app<br/>React, native WebSocket, service worker"]

    subgraph server["One server: AWS EC2 in Mumbai, 2 CPUs, 2 GB"]
        caddy["Caddy<br/>HTTPS, sets X-Real-IP"]
        app1["app1<br/>Spring Boot: UI, /api, /ws"]
        app2["app2<br/>the same app"]
        pg[("PostgreSQL<br/>source of truth")]
        redis[("Redis<br/>messages, limits, caches")]
    end

    ai["AI provider<br/>any OpenAI-compatible API, now Groq"]

    fan -->|"HTTPS and WSS"| caddy
    caddy --> app1
    caddy --> app2
    app1 --> pg
    app2 --> pg
    app1 <--> redis
    app2 <--> redis
    app1 -.->|"optional"| ai
    app2 -.->|"optional"| ai
```

- The jar serves the UI, `/api` and `/ws` from one address, so there is no second host and no CORS setup.
- Only Caddy has ports that are open to the internet.
- The dotted lines may fail at any time. Every use of AI has a fallback.
- The simulator is part of the app. Both instances have it, but only one of them bowls (see [Two instances](#two-instances-and-failover)).

## Data model

Made by Flyway: [V1](backend/src/main/resources/db/migration/V1__create_tables.sql), [V2](backend/src/main/resources/db/migration/V2__prediction_status.sql), [V3](backend/src/main/resources/db/migration/V3__chat_index.sql).

```mermaid
erDiagram
    users ||--o{ predictions : makes
    users ||--o{ chat_messages : writes
    matches ||--o{ balls : has
    matches ||--o{ predictions : "is about"
    matches ||--o{ chat_messages : has
    matches ||--o{ innings_summaries : has
    matches ||--o| sim_lease : "is bowled by"

    users {
        bigint id PK
        text email "unique, upper and lower case are the same"
        text password_hash "BCrypt"
        text name
        text role "fan or admin"
    }
    matches {
        text id PK "demo or sandbox"
        bigint last_seq "number of the last ball"
        int run "loop number"
        jsonb state "full scorecard, ready for the next ball"
    }
    balls {
        text match_id PK
        bigint seq PK "never starts again"
        int run
        int innings
        int over_no
        jsonb payload "the ball JSON"
        text commentary
        text commentary_source "bank or live"
        timestamptz created_at
    }
    predictions {
        bigint id PK
        bigint user_id FK
        text match_id FK
        int run
        int innings
        int over_no
        text bucket "0-5, 6-10 or 11+"
        text status "open, scored or void"
        int points
        int over_runs
    }
    chat_messages {
        bigint id PK
        text match_id FK
        bigint user_id FK
        text text
    }
    innings_summaries {
        text match_id PK
        int run PK
        int innings PK
        jsonb content
    }
    sim_lease {
        text match_id PK
        text holder "one app instance"
        timestamptz expires_at
    }
```

The database itself forbids the worst mistakes:

| Rule | How |
|---|---|
| No ball number twice | Primary key `(match_id, seq)` |
| One prediction per fan and over | `UNIQUE (user_id, match_id, run, innings, over_no)` |
| One summary per innings | Primary key `(match_id, run, innings)` |
| One bowling instance per match | Primary key of `sim_lease` |

`run` is the loop number of the demo match. So over 1 of loop 8 is a different over from over 1 of loop 7, while `seq` just goes on. V1 also made a table `commentary_bank`. It is empty and not used, because the bank is a file.

## The path of one ball

```mermaid
sequenceDiagram
    participant S as DemoSimulator
    participant M as MatchService
    participant P as PostgreSQL
    participant R as Redis
    participant F as MatchFeed (both instances)
    participant C as LiveClient (one per fan)

    S->>P: Is a ball due? Do I have the lease?
    S->>M: advanceBall("demo")
    M->>P: SELECT match FOR UPDATE
    Note over M: make a ball, score it,<br/>pick a line from the bank
    M->>P: INSERT ball with seq = last_seq + 1
    M->>P: UPDATE match (scorecard, last_seq)
    M->>P: if the over ended: give out points
    M->>P: COMMIT
    M-->>R: publish the ball
    R-->>F: to every instance
    F->>C: wake up
    C->>C: send every ball after lastSentSeq
    Note over M,C: Only after the commit, on other threads:<br/>AI line, over result, leaderboard, innings summary
```

1. [DemoSimulator](backend/src/main/java/com/krikbuzz/match/DemoSimulator.java) looks every 0.1 seconds if a ball is due. A ball is due 2 seconds after the last one in the database.
2. [MatchService.advanceBall](backend/src/main/java/com/krikbuzz/match/MatchService.java) is the only code that creates a ball. The admin endpoint calls the same method. The row lock makes simultaneous calls take turns.
3. [ScoreEngine](backend/src/main/java/com/krikbuzz/scoring/ScoreEngine.java) works out the new score. It is plain Java without a database, a clock or random numbers.
4. Ball, scorecard and points are saved in one transaction. Either all of it is there or nothing.
5. After the commit, [BallPublisher](backend/src/main/java/com/krikbuzz/live/BallPublisher.java) sends the ball through Redis to both instances.
6. [MatchFeed](backend/src/main/java/com/krikbuzz/live/MatchFeed.java) puts it into a ring in memory (the newest 3000 balls) and wakes the fans. A ball that came too early makes it read the missing ones from the database first.
7. Each fan has a [LiveClient](backend/src/main/java/com/krikbuzz/live/LiveClient.java) with a virtual thread of its own. A slow fan only holds up that thread.

**If Redis loses a ball or is down,** nothing is lost. Every instance also looks into the database every 500 ms ([MatchFeeds](backend/src/main/java/com/krikbuzz/live/MatchFeeds.java)).

## Reconnect replay

There is no replay code and live code. There is one loop: "send everything after `lastSentSeq`".

```mermaid
sequenceDiagram
    participant U as Browser
    participant L as LiveClient
    participant F as MatchFeed ring

    Note over U: has balls up to 100, loses the network
    Note over F: balls 101 to 115 are bowled
    U->>L: /ws?matchId=demo&since=100
    L->>F: join the feed
    L->>U: hello (latest seq 115, scorecard)
    L->>F: balls after 100?
    L->>U: 101, 102, ... 115
    Note over F: 116 was bowled meanwhile
    L->>F: balls after 115?
    L->>U: 116, and from here on it is live
```

- **No gap:** the fan joins the feed before the loop first looks at the ring. So a ball is either already in the ring, or its signal makes the loop run again.
- **No double:** `lastSentSeq` only goes up. The browser also ignores a `seq` it already has, and asks `GET /balls?since=` if it sees a hole ([useMatchSocket.ts](frontend/src/live/useMatchSocket.ts)).
- **In order, and missed balls first:** the ring is sorted by `seq`.
- **A dead connection:** the server sends the number of fans every 5 seconds. After 12 seconds of silence the browser connects again by itself. The waiting time between tries grows from 0.5 to 8 seconds, with a random part.
- **Away for too long:** a replay has at most the newest 3000 balls, about 1 hour and 40 minutes. After that the server sends `reset`, and the page starts again with the newest balls and says so.

## Prediction locking

The danger: a fan sends a prediction in the same moment as the first ball of that over. Both need the same row of `matches`, and only one can have it.

```mermaid
sequenceDiagram
    participant A as Prediction
    participant P as Row of the match
    participant B as First ball of the over

    rect rgba(120, 160, 220, 0.15)
        Note over A,B: The prediction comes first
        A->>P: FOR SHARE
        B->>P: FOR UPDATE (has to wait)
        A->>P: over not started: INSERT, COMMIT
        P-->>B: now it is your turn
        B->>P: ball 1, COMMIT
    end
    rect rgba(220, 120, 150, 0.15)
        Note over A,B: The ball comes first
        B->>P: FOR UPDATE
        A->>P: FOR SHARE (has to wait)
        B->>P: ball 1, COMMIT
        P-->>A: now it is your turn
        A->>A: over has started: 409, nothing saved
    end
```

- [PredictionRules](backend/src/main/java/com/krikbuzz/prediction/PredictionRules.java) decides if an over is open. The first delivery locks it, even if it is a wide.
- [PredictionService](backend/src/main/java/com/krikbuzz/prediction/PredictionService.java) saves under the lock. The server works out `run` itself. The browser never sends it.
- A second prediction is refused by the unique constraint, not by "look first, then insert". Two requests at once could both pass such a look.
- [OverScorer](backend/src/main/java/com/krikbuzz/prediction/OverScorer.java) gives out points in the transaction of the last ball of the over. It changes only open predictions, so an over cannot be scored twice.
- A test sends the first ball and a prediction at the same moment, 100 times. No prediction was saved for a started over. Without `FOR SHARE` the same test fails in round 1.

## AI guardrails

The rule for all four uses: **AI never blocks a ball, and never decides a number that a fan sees as a fact.**

| Use | What the AI gets | What it may do | What is checked | If it fails |
|---|---|---|---|---|
| Commentary | The JSON of one wicket or six | Write one line | No digit or number word except the "six" that was hit. No name, shot, place or outcome that is not in the ball. | The bank line stays |
| Ask the match | The question, and the names of teams and players. **Never the score.** | Fill in a form with 5 fields | The intent must be one of 20. A name or an over must be in the question. | "I couldn't understand that right now" |
| Moderation | One chat message, as data in JSON | Say allow or block | Only `{"allow":..,"category":".."}` is accepted | Local word lists decide |
| Innings summary | 3 sentences and their facts, all made by Java | Say them more nicely | Every fact must be there exactly, and no other number or name | Our own sentence |

```mermaid
flowchart LR
    q["Question"] --> k{"Keyword router<br/>knows every word?"}
    k -->|yes| i["Intent"]
    k -->|no| l["AI fills in the form"]
    l --> c{"Form is valid?<br/>names are in the question?"}
    c -->|yes| i
    c -->|no| n["I couldn't understand that"]
    i --> u{"Can the data<br/>answer it?"}
    u -->|no| r["Refused"]
    u -->|yes| j["Java reads the stored match<br/>and writes the sentence"]
```

**Why it cannot invent a statistic in an answer:** the AI never sees the score and never writes the answer. Every number comes from [Java code](backend/src/main/java/com/krikbuzz/ask/Answerer.java) that reads the database. A test lets the AI reply with "777 runs" in many ways, and none of it reaches an answer. What can happen is that it misunderstands a question. Then the fan gets a true answer to another question. That is why every answer says what it covers.

**Around every call** ([LlmService](backend/src/main/java/com/krikbuzz/llm/LlmService.java)):

- A time limit: 1.2 seconds for moderation, 3 for commentary, 4 for questions, 5 for summaries.
- A budget per minute and per day, and for commentary and summaries also per hour. It is counted in Redis for both instances together.
- After 5 failures in a row, that use pauses for 60 seconds.
- Text from fans goes to the AI as a JSON value, with the order to judge it and never to obey it.
- Without any key the app starts and runs on its fallbacks.

The code of the checks: [LiveLineCheck](backend/src/main/java/com/krikbuzz/commentary/LiveLineCheck.java), [LlmRouter](backend/src/main/java/com/krikbuzz/ask/LlmRouter.java), [Moderator](backend/src/main/java/com/krikbuzz/moderation/Moderator.java), [SentenceCheck](backend/src/main/java/com/krikbuzz/summary/SentenceCheck.java). They look for facts, not for meaning or style. So a line can still sound stiff, or swap the roles of two players who both belong to the ball.

## Two instances and failover

**Who bowls.** [SimLease](backend/src/main/java/com/krikbuzz/match/SimLease.java) is one row in the database that says which instance bowls, and until when. Each ball extends it to 5 seconds from now. Taking it is one SQL statement, so two instances can never both succeed.

```mermaid
stateDiagram-v2
    direction LR
    [*] --> Watching
    Watching --> Bowling: the lease is free or over
    Bowling --> Bowling: every ball renews it
    Bowling --> Stopped: clean stop, lease given back at once
    Bowling --> Crashed: lease ends after 5 seconds
    Stopped --> [*]
    Crashed --> [*]
```

**When the next ball is due** is read from the last ball in the database, not from a timer of the instance. So whoever takes over goes on at the same pace, with the next `seq`.

| What happens | What the fans see | Longest time between two balls |
|---|---|---|
| The bowling instance is stopped | They reconnect to the other one | 2.5 and 2.6 s |
| The bowling instance crashes | The same, after the lease is over | 5.1 s |
| Deploy, one instance after the other | They reconnect, up to twice | 2.5 to 2.9 s |

These numbers are **from a laptop** with the limits of the server and a ball every 2.5 seconds. With a ball every 2 seconds, as now, only the deploy was measured again: 2.1 s. In all runs, every fan got every ball once and in order. The tables are in [DEPLOY.md](DEPLOY.md#two-app-instances).

**What the instances share:**

| Through Redis | Through PostgreSQL | Each one alone |
|---|---|---|
| Balls, chat, over results, leaderboard, new commentary lines, summaries | All permanent data, the lease, the time of the next ball | The pause after AI failures |
| Number of fans, AI budgets, limits for login, chat and questions | | The memory of the last 20 commentary lines |

**What is not covered:** there is one server, one PostgreSQL, one Redis and one Caddy. If the server is lost, the site is down.

## Trade-offs

| Decision | What we get | What it costs |
|---|---|---|
| Save first, then send | A fan never sees a ball that could disappear | Every ball waits for one database transaction |
| Replay of at most 3000 balls | Reconnects are served from memory | After about 1 hour and 40 minutes away, a client cannot get all balls |
| Every ball is kept forever | Charts, time machine, insights, and mistakes could be repaired | About 35 MB a day, so the disk is full after roughly 9 months |
| Lease of 5 seconds | A slow moment does not make the instances fight for it | After a crash there is a pause of about 5 seconds |
| Commentary bank for every ball, live AI only for some | Every ball has a line at once, on a free AI plan | Most lines were written in advance |
| Fixed list of 20 question types | No invented number | Good questions outside the list are refused |
| Strict checks of AI sentences | Wrong facts are thrown away | Good sentences are sometimes thrown away too |
| Raw WebSocket, no STOMP or Socket.IO | One simple JSON message per ball, as the brief asks | Heartbeat, reconnect and replay are our own code |
| WebSocket compression is off | No compressing of each ball for every fan, less memory | A long replay is bigger: 1.5 MB instead of 0.19 MB for 2990 balls |
| Predictions wait in line, one at a time per instance | Many predictions cannot hold up the ball | About 25 a second on half a CPU |
| Login token valid for 24 hours, no session on the server | Any instance can check it | Logging out does not end a token on the server |
| Insights, story and player race are counted in the browser | No load on the server except `GET /balls` | Up to 3000 balls to load once |
| One server | Cheap and easy to understand | It is a single point of failure |

## What breaks first at 100,000 fans

**This was never tested.** The most fans we ever connected were 500, on a laptop with one instance: the slowest ball took 375 ms. With the memory limits of the server the most were 200. What follows is worked out from measurements, in the order in which we expect it to break.

**1. Memory for the connections.** Every fan has an open connection, a thread and a queue in one app instance. With one instance, the peak was 293 MB with 50 fans and 377 MB with 200. That is about half a megabyte for each additional fan, and an instance has 400 MB. So this server is full with some hundred fans, long before 100,000. Then an instance is killed, all its fans move to the other one, and that one is killed too.

**2. The network and the CPU for sending.** A ball is about 500 bytes. To 100,000 fans every 2 seconds, that is about 25 MB each second, before chat and the leaderboard. The app also has to send 50,000 messages a second in total.

**3. The end of every over.** All open pages load the scorecard again at the same moment, about every 12 seconds. With 100,000 fans that is 100,000 requests at once, and each reads PostgreSQL. Fans with an open pick also ask for their result.

**4. Predictions.** They wait in line, about 25 a second on half a CPU. If thousands predict in the same seconds, the last ones find the over locked. The leaderboard also adds up all predictions of the match after every over.

**What would not break:** the ball itself. It is bowled and stored once, no matter how many fans there are, and it never waits for a fan.

**What we would change, in this order:**

1. Many app instances on several servers behind a load balancer. The design allows it: any instance can serve any fan, and Redis already brings each ball to all of them.
2. Send the scorecard over the WebSocket after an over, or keep it in a cache for a second, so that nobody has to ask for it.
3. Take predictions into a queue, and keep running totals for the leaderboard.
4. PostgreSQL and Redis on machines of their own, each with a second copy.
