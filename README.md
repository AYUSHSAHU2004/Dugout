# Krikbuzz Live

A live cricket match centre: scoreboard, ball-by-ball feed, predictions with a leaderboard, fan chat, and questions about the match. All teams and players are invented. In the UI the app is called "Dugout".

- [BRIEF.md](BRIEF.md): the task
- [PROGRESS.md](PROGRESS.md): what is done, all decisions, known issues, and an explanation of every phase
- [DEPLOY.md](DEPLOY.md): hosting on our own server
- [docs/screenshots](docs/screenshots): every tab on a phone and on a wide screen

## Run it

Docker must be running.

```
docker compose up --build
```

Then open http://localhost:8080. No other setup is needed. To use an AI provider or an admin account, copy `.env.example` to `.env` and fill in the blanks first.

## Tests

The backend tests need Java 25 and Docker. The frontend tests need Node 24.

```
cd backend
mvn test
```

```
cd frontend
npm ci
npm test
```

The browser tests need the app from "Run it" and an installed Chrome. They sign up, predict, chat, go offline, and look for accessibility problems with axe. The address is fixed to localhost:8080, so they never touch the live site.

```
cd frontend
npm run e2e
```

The backend and frontend tests never call a real AI provider. The browser tests send nothing to one either, but if `.env` has a commentary key, the running app may write a live line while they watch the match.

## Crowd pulse

As soon as an over starts, nobody can predict it any more. From then on the Predict tab shows how all fans picked for it: a bar for each of the three buckets, the number of fans, and the fan's own pick marked with "✓ Your pick". Everybody sees it, also without a login.

`GET /api/matches/{id}/predictions/pulse?innings=1&over=12` returns `{"run":7,"innings":1,"over":12,"fans":3,"picks":{"0-5":1,"6-10":2,"11+":0}}` for the current run.

- **Nobody can copy the crowd.** Before the over starts the answer is 409, without any number. [PulseController](backend/src/main/java/com/krikbuzz/prediction/PulseController.java) asks the same rule, on the same row of the database, that decides if a prediction is still accepted.
- It returns only counts, never names.
- The picks of a started over cannot change, so the answer is kept in Redis for 5 minutes. If Redis is down, the database answers.
- The page asks once for each over, and only while the Predict tab is open. There is no extra WebSocket message.
- With fewer than 5 fans it shows "2 of 3 fans" and no percentage. Percentages are rounded, so they can add up to 99 or 101. The number of fans is always next to them.

## Player of the Match race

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

## Match story

When a match ends, a card in the feed says "Match over. See the story". It never opens by itself. The story of the last finished match is also at the top of the Scorecard tab until the next match ends, so fans who come later get it too.

It has up to 6 slides: the result, the top batter, the best bowler, the best over with its balls one by one, the turning point, and the Player of the Match with the fan's own pick. A slide without data is left out, for example the best bowler if there were only run-outs.

- **Only real numbers.** Everything is counted in the browser from the balls of that one match ([story.ts](frontend/src/live/story.ts)). If a ball is missing, or if the balls do not add up to the stored score, no story is offered. There is no new endpoint. If a page has not seen the whole match, it loads the older balls once with `GET /balls`.
- **AI:** if there is a saved innings summary about the same batter or bowler, its sentence is shown below the numbers. The server has already checked it (see the innings summary). Nothing else in the story comes from AI.
- **Turning point:** each over gets 10 points per wicket, plus the difference between its runs and the average over of that innings (the runs of the innings for every 6 legal balls). The highest number wins, and the earlier over if two are level. "How we chose this" shows the rule and the sum on the slide.
- **Who comes first when two are level:** the batter with fewer balls, the bowler with fewer runs, the earlier over. The Player of the Match is shared, as in the race.
- **Controls:** tap the right side or swipe to go on, tap the left third to go back, hold to pause. Arrow keys and Escape work too. A slide takes 6 seconds. It waits in a hidden tab. After a move with the keys or the buttons, nothing moves by itself any more. With reduced motion there is no animation, and nothing ever moves by itself.
- **The match goes on:** the live score is at the top of the story. The WebSocket and the feed keep running behind it, so no ball is missed.
- Once the balls are loaded it also opens offline, until the page is closed or reloaded.

## Insights

A tap on a player's name in the scorecard or in the Player of the Match race, or on a team's name in the scorecard, opens numbers about their last matches.

- **Player:** recent form with a bar for the runs of each match, how and with which shot they got out, batting in overs 1 to 6, 7 to 15 and 16 to 20, runs by zone, and head to head against each bowler or batter.
- **Team:** the last results, wins batting first and chasing, totals, run rate and wickets lost in the three phases, extras, and the top run scorer and wicket taker, with both teams side by side.

Every number is counted in the browser from stored balls ([insights.ts](frontend/src/live/insights.ts), [playerStats.ts](frontend/src/live/playerStats.ts), [teamStats.ts](frontend/src/live/teamStats.ts)). There is no new endpoint and no AI, also not for the two sentences at the top.

- The page asks once for `GET /balls?since=0`, when insights are opened for the first time. That is at most 3000 balls, so about 11 complete matches, of which the newest 10 are used.
- Only complete matches count. The current one is left out, and so is one with a missing ball, which is normally the oldest.
- The size of the sample is always there. Under 30 balls, or under 3 dismissals, it says "Not enough balls yet" instead of a number.
- Above everything it says that the players are invented and the match is simulated. The ball simulator gives every player the same chances, so the numbers describe what happened and nothing more.

## Charts

The Scorecard tab has a second view, **Charts**, with the runs of each over as bars (a W above the bar for each wicket) and the total of both innings as two lines, with the target in a chase. They are plain SVG without a chart library. The two lines differ in their style and have labels, so nobody needs to tell colours apart, and a table with the same numbers is there for screen readers.

The numbers come from `GET /api/matches/{id}/overs`, for the current run. It only reads the score that is stored with every ball, so it always equals the scorecard, including extras and an over that is not finished. The page asks for it when the view is opened and after every over.

## Time machine

The Scorecard tab has a slider over the current match. It goes to any ball of either innings, also ball by ball and over by over with the buttons or the arrow keys, and shows the full scorecard exactly as it was after that ball. A banner says "Viewing over 7.3, not live" and has a "Back to live" button. The live score at the top keeps running.

`GET /api/matches/{id}/scorecard?atSeq=<seq>` returns the same JSON as `GET /api/matches/{id}`, for that moment. The server takes the stored balls of the run up to this one and scores them again with [ScoreEngine](backend/src/main/java/com/krikbuzz/scoring/ScoreEngine.java), the same code that scored them live. So there is no second set of rules that could disagree. A test bowls a full match and compares the answer for every ball with the scorecard of that moment.

- Only balls of the current match are allowed. Any other seq is a 400, and an unknown match a 404.
- The limit is 120 requests a minute for each IP. It is counted in Redis, so for both app instances together.
- The page asks only when the slider has not moved for 0.3 seconds, and ignores an answer for an older position.
- If a new match starts in the meantime, the banner says so. The old scorecard stays until the fan taps "Back to live".

## Two app instances

On the server the app runs twice behind Caddy, and both instances share PostgreSQL and Redis.

- **One of them bowls.** It holds a lease in the database, which it renews with every ball. When the next ball is due is read from the last ball in the database. So the other instance can go on at the same pace, with the next number.
- **Every fan gets everything**, on whichever instance they are. Balls, chat, the leaderboard, new commentary lines and innings summaries all go through Redis to both.
- **The number of fans is the total of both.** Each instance writes its own number into Redis every 5 seconds. A number that is not renewed is forgotten after 12 seconds.
- **AI budgets and rate limits are counted in Redis**, so two instances do not get twice as much.

Measured on a laptop, **not on the live server**: when the instance that bowls is stopped, the next ball comes after 2.5 to 2.6 seconds, as always. When it crashes, after 5.1 seconds. During a deploy the longest time between two balls was 2.9 seconds. That was with a ball every 2.5 seconds. Now there is one every 2 seconds. Only the deploy was measured again with that: 2.1 seconds. No ball was missing or came twice. The tables, the limits and the way back to one instance are in [DEPLOY.md](DEPLOY.md#two-app-instances).

[two-instances.js](tools/loadtest/two-instances.js) does these checks, and [TwoInstancesTest](backend/src/test/java/com/krikbuzz/live/TwoInstancesTest.java) runs two real instances in the normal tests.

## Install it, and use it offline

Dugout is a PWA. On Android, Chrome shows a small "Install" button at the top of the page when it allows it. On an iPhone, open the page in Safari, tap Share and then "Add to Home Screen". Nothing pops up by itself.

**Without a network** the app still opens and shows the last scorecard and the last 60 balls, with a banner such as "Offline, last updated 9:42 PM". Predictions, chat and questions say that they need internet. Back online, it asks for all balls after the last saved one, in order, and then the banner goes away.

- The [service worker](frontend/sw.js) keeps only the files of the UI. It never touches `/api` or `/ws`.
- The match is saved in IndexedDB after every over and every wicket, when the connection breaks, and when the page is hidden.
- If the fan was away for more than about 1 hour and 40 minutes, more balls were missed than the server sends again (see "Every ball is stored"). The feed then starts again with the newest ones and says so.
- After a deploy, an open page shows "New version available" with a "Refresh" button, within 5 minutes or as soon as the fan comes back to the app. A normal reload also brings the new version.
- If a browser has no service workers or no IndexedDB, everything else works as usual.

The app must have been opened once with a network before it works offline.

## Catch me up

A fan who missed 6 or more balls sees a card above the feed: how many balls, the runs, the wickets with names, and the score when they left and when they came back. It does not matter if the network was gone, the tab was hidden or the app was closed.

- The browser adds it up from the missed balls, which it gets anyway. There is no extra endpoint and no AI. The last ball that was on the screen is remembered in localStorage.
- If a new innings or a new match has started, the card says so and lists each innings alone. After a long time it shows only the innings the fan left and the one now.
- Opening the app again after 1 hour and 40 minutes loads up to 3000 balls. That is 1.5 MB of JSON, and about 160 KB as it is sent, because Caddy compresses it (measured on the live server).
- After more than 3000 missed balls (about 1 hour and 40 minutes) the server does not send them all. The card then says "You were away a long time. Here's the match now", with the current score only.
- "Show missed balls" goes to the first missed ball. The feed draws at most 300 rows, so after a longer time it goes to the oldest row.
- The card closes after 30 seconds, but not while the mouse or the focus is on it, or while the fan has scrolled down. Screen readers hear it once.

## Every ball is stored

Every delivery of every run stays in PostgreSQL, with its sequence number. Nothing is deleted.

**A replay has at most the newest 3000 balls**, about 1 hour and 40 minutes of the demo match. That is the same for `GET /api/matches/{id}/balls` and for `/ws`. The REST answer has `oldestSeq`, the first ball that a replay can contain. If `since` is lower than `oldestSeq - 1`, some balls are missing in the answer. The WebSocket sends a `reset` message in that case.

**Why this limit?** All fans who reconnect are served from memory, and 3000 balls are the part that is kept there. Without a limit, one request with `since=0` would have to send all balls ever bowled, about 300 MB after two weeks. A fan who was away for longer wants the current match and not 12 old ones. The price is that such a client cannot get the older balls through the API, although they are in the database.

Measured with 500,000 stored balls: every query on balls uses an index, and the app loads only the newest 3000 when it starts. The database grows by about 10 GB a year, so the 20 GB disk is enough for roughly a year ([DEPLOY.md](DEPLOY.md#disk)).

## Ask the match

A fan types or speaks a question in English, Hindi or Hinglish and gets an answer from the stored balls.

**The AI never writes an answer, and never sees the score.** It only works out what the question means, by filling in a small form: `{"intent","player","team","innings","over"}`. The intent must be one of [20 fixed ones](backend/src/main/java/com/krikbuzz/ask/Intent.java). Our Java code then reads the match from the database and writes the sentence, so every number in an answer comes from the stored data.

1. The usual questions, such as "Who is the top scorer?", "kitne wicket gire" or "रन रेट क्या है", are understood by a [keyword router](backend/src/main/java/com/krikbuzz/ask/KeywordRouter.java) without any AI. It answers only if it knows every word of the question.
2. Everything else goes to the model, with 4 seconds and at most 90 calls a day. Its form is checked field by field. A name counts only if the fan wrote it, and a form with anything extra is thrown away.
3. If the AI is down, slow or over its budget, step 1 still works. Other questions get "I couldn't understand that right now".

Predictions, betting, career records, other matches and chat are refused. A player who is not in this match is not guessed, and a name that fits two players leads to a question back.

**What can still go wrong.** The model can misunderstand a question. Then the fan gets a true answer to another question, never a made-up one. Every answer therefore says what it is about, for example "in innings 1" and "As of 12.4 overs, innings 2".

### Voice

In the Ask tab, tap **Speak**, choose English or हिन्दी, and ask. The text appears while you speak. You can change it, and it is sent only when you tap **Ask**. Typing always works.

- The browser turns the speech into text, and it may send the audio to its own speech service. Our server never gets any audio.
- It needs a browser with speech recognition, for example Chrome or Safari. Firefox has none, and the page says so. There are also clear messages for a blocked microphone, silence, and no network.
- **Read answers aloud** is off at first. When it is on, there is a "Stop reading" button. Answers are always in English, also for a Hindi question.
- Hindi questions are turned [word by word](backend/src/main/java/com/krikbuzz/ask/Hindi.java) into the Hinglish that the keyword router knows, without any AI. Player names in Hindi letters are not found.
- The tests use a fake speech API. They show that every state works, not how well a browser understands speech.

### Audio tab

A cricket radio for fans who cannot look at the screen. Nothing plays before a tap on **Start radio**.

- It speaks only wickets, fours, sixes and the score at the end of each over. Every sentence is put together in the browser from the result, the commentary and the score of that ball. There is no extra request and no AI call.
- It never falls behind the match. While it speaks, only one item waits: the newest wicket, otherwise the newest other item. News that is more than 6 balls old is dropped. A wicket interrupts a four, a six or an over end.
- **Speak** asks a question by voice, through the same `/ask` as the Ask tab. Here the question is sent by itself when the fan stops talking, and the answer is spoken. The radio is silent from the tap until the answer is over. This also works while the radio is off.
- Mute, speed and the language of the questions are remembered on the device. Captions show what is said, also when it is muted.
- The voice is the one of the browser, and all speech is in English. It stops when the fan opens another tab or locks the phone, and the page says so.

## Share a moment

Wickets, fours, sixes and the innings summary have a Share button in the feed. It draws a picture in the browser, with a canvas and without the server, so it also works offline.

- Everything on the picture comes from that ball or summary. Only the name of the second team comes from the match, because a ball does not have it.
- Every picture and every text says that it is a simulated demo match.
- Long names and lines are wrapped and get smaller until they fit.
- A phone opens its own share sheet. A computer, or a phone that cannot share pictures, gets "Download picture" and "Copy text". If the picture cannot be made, the text is shared alone.

## AI commentary

Every ball has one line of commentary. Most of these lines are **not written live**. There are two layers.

**Layer 1: the bank, for every ball.** The bank has 340 lines, all written in advance by AI models. 146 come from two models at Groq (qwen/qwen3.8-27b and openai/gpt-oss-120b), and the coding assistant used for this project wrote the other 194, because the free Groq quota was too small for all of them. Our validator ([LineRules](backend/src/main/java/com/krikbuzz/commentary/LineRules.java)) checked every line, and a test checks them again on every build. There are at least two lines for each of the 88 situations that our ball generator can produce, for example "six with a pull" or "caught off an edge". If a situation ever has no line, a general one for the outcome is used, for example any "four" line. They are all in [bank.json](backend/src/main/resources/commentary/bank.json). When a ball is created, the server picks a line that fits what happened and fills in the names and the zone of that ball. This happens in memory, without any AI call, so the line is already in the ball when it is sent. The same line can come again, but not within 20 balls unless all lines for that situation were just used.

**Layer 2: live lines, for big moments.** After a wicket or a six, and only while somebody is watching, the server asks a model for a new line. The input is the JSON of that one ball. If the answer comes within 3 seconds and passes the checks, it replaces the bank line on every screen, and in the database. With the free quota this is possible at most 60 times a day. The calls are spread out, at most one every 4 minutes (15 an hour), so that a fan who comes later still sees some. Most big moments therefore keep their bank line too.

**A ball never waits for the AI.** The live line is asked for after the ball is stored and sent, on a thread of its own. If the AI is slow, down, over its budget or not set up, the bank line stays.

**The AI cannot invent a number.** A line with a digit or a number word is refused, in both layers. The only exceptions are "four" and "six", and only when that was hit. The score, overs and rates on the screen always come from the server's own scoring. Live lines are also refused if they name a player who has no part in that ball, or describe another shot, place or outcome.

**What the checks cannot do.** They look for words, they do not understand the sentence. They keep facts right, not style, so a few bank lines sound stiff. A line that swaps the roles of two players who both belong to the ball could pass.

## Innings summary

When an innings ends, a card with exactly 3 highlights appears in the feed. `GET /api/matches/{id}/summary` returns the newest 10.

1. **Java counts the facts** from the stored balls ([InningsFacts](backend/src/main/java/com/krikbuzz/summary/InningsFacts.java)): the total, the top batter, the best bowler, the best over, the biggest partnership, and the turning point. The turning point is the wicket after which the scoring slowed down the most: runs in the 12 balls before it against the 12 balls after it. A very short innings has none.
2. **Java picks the 3 highlights** and writes a sentence for each. These sentences are true as they are.
3. **The AI may only say them more nicely.** Its sentence is used only if it contains every fact exactly ("45 runs", "30 balls") and, once those are crossed out, no other number, number word or name is left ([SentenceCheck](backend/src/main/java/com/krikbuzz/summary/SentenceCheck.java)). So "30 runs from 45 balls" is refused too. Each sentence is checked alone, and a refused one is replaced by ours.

The AI is asked only while somebody is watching, and at most 4 times an hour and 30 times a day. An innings ends about 15 times an hour, so **most summaries are our own sentences**. In the JSON, `source` says `ai` or `template` for each of them. All this happens after the last ball was stored, on a thread of its own, so no ball waits for it.

**What can still go wrong.** The check looks for facts, not for style or meaning. A sentence can be stiff, or praise more than the numbers deserve.

## Adding commentary lines

To add lines to the commentary bank, write them into `bank.json` and run the tests. A model can write them too: put a key for `LLM_ASK_*` into `.env`, delete the lines you do not like from `bank.json`, and run this in `backend/`. It asks only for situations that have fewer than four lines, so it can be stopped and started again.

```
mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java "-Dexec.mainClass=com.krikbuzz.commentary.BankGenerator" "-Dexec.classpathScope=test" "-Dexec.args=qwen/qwen3.8-27b none"
```
