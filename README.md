# Krikbuzz Live

A live cricket match centre: scoreboard, ball-by-ball feed, predictions with a leaderboard, and fan chat. All teams and players are invented. In the UI the app is called "Dugout".

- [BRIEF.md](BRIEF.md): the task
- [PROGRESS.md](PROGRESS.md): what is done, all decisions, known issues, and an explanation of every phase
- [DEPLOY.md](DEPLOY.md): hosting on Render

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

No test ever calls a real AI provider.

## AI commentary

Every ball has one line of commentary. Most of these lines are **not written live**. There are two layers.

**Layer 1: the bank, for every ball.** The bank has 340 lines, all written in advance by AI models. 146 come from two models at Groq (qwen/qwen3.8-27b and openai/gpt-oss-120b), and the coding assistant used for this project wrote the other 194, because the free Groq quota was too small for all of them. Our validator ([LineRules](backend/src/main/java/com/krikbuzz/commentary/LineRules.java)) checked every line, and a test checks them again on every build. There are at least two lines for each of the 88 situations that our ball generator can produce, for example "six with a pull" or "caught off an edge". If a situation ever has no line, a general one for the outcome is used, for example any "four" line. They are all in [bank.json](backend/src/main/resources/commentary/bank.json). When a ball is created, the server picks a line that fits what happened and fills in the names and the zone of that ball. This happens in memory, without any AI call, so the line is already in the ball when it is sent. The same line can come again, but not within 20 balls unless all lines for that situation were just used.

**Layer 2: live lines, for big moments.** After a wicket or a six, and only while somebody is watching, the server asks a model for a new line. The input is the JSON of that one ball. If the answer comes within 3 seconds and passes the checks, it replaces the bank line on every screen, and in the database. With the free quota this is possible at most 90 times a day, so on a busy day most big moments keep their bank line too.

**A ball never waits for the AI.** The live line is asked for after the ball is stored and sent, on a thread of its own. If the AI is slow, down, over its budget or not set up, the bank line stays.

**The AI cannot invent a number.** A line with a digit or a number word is refused, in both layers. The only exceptions are "four" and "six", and only when that was hit. The score, overs and rates on the screen always come from the server's own scoring. Live lines are also refused if they name a player who has no part in that ball, or describe another shot, place or outcome.

**What the checks cannot do.** They look for words, they do not understand the sentence. They keep facts right, not style, so a few bank lines sound stiff. A line that swaps the roles of two players who both belong to the ball could pass.

To add lines, write them into `bank.json` and run the tests. A model can write them too: put a key for `LLM_ASK_*` into `.env`, delete the lines you do not like from `bank.json`, and run this in `backend/`. It asks only for situations that have fewer than four lines, so it can be stopped and started again.

```
mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java "-Dexec.mainClass=com.krikbuzz.commentary.BankGenerator" "-Dexec.classpathScope=test" "-Dexec.args=qwen/qwen3.8-27b none"
```
