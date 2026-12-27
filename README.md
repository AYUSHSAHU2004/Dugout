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

## Install it, and use it offline

Dugout is a PWA. On Android, Chrome shows a small "Install" button at the top of the page when it allows it. On an iPhone, open the page in Safari, tap Share and then "Add to Home Screen". Nothing pops up by itself.

**Without a network** the app still opens and shows the last scorecard and the last 60 balls, with a banner such as "Offline, last updated 9:42 PM". Predictions, chat and questions say that they need internet. Back online, it asks for all balls after the last saved one, in order, and then the banner goes away.

- The [service worker](frontend/sw.js) keeps only the files of the UI. It never touches `/api` or `/ws`.
- The match is saved in IndexedDB after every over and every wicket, when the connection breaks, and when the page is hidden.
- If the fan was away for more than about 2 hours, the server no longer has all missed balls. The feed then starts again with the newest ones and says so.
- After a deploy, an open page shows "New version available" with a "Refresh" button, within 5 minutes or as soon as the fan comes back to the app. A normal reload also brings the new version.
- If a browser has no service workers or no IndexedDB, everything else works as usual.

The app must have been opened once with a network before it works offline.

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

## AI commentary

Every ball has one line of commentary. Most of these lines are **not written live**. There are two layers.

**Layer 1: the bank, for every ball.** The bank has 340 lines, all written in advance by AI models. 146 come from two models at Groq (qwen/qwen3.8-27b and openai/gpt-oss-120b), and the coding assistant used for this project wrote the other 194, because the free Groq quota was too small for all of them. Our validator ([LineRules](backend/src/main/java/com/krikbuzz/commentary/LineRules.java)) checked every line, and a test checks them again on every build. There are at least two lines for each of the 88 situations that our ball generator can produce, for example "six with a pull" or "caught off an edge". If a situation ever has no line, a general one for the outcome is used, for example any "four" line. They are all in [bank.json](backend/src/main/resources/commentary/bank.json). When a ball is created, the server picks a line that fits what happened and fills in the names and the zone of that ball. This happens in memory, without any AI call, so the line is already in the ball when it is sent. The same line can come again, but not within 20 balls unless all lines for that situation were just used.

**Layer 2: live lines, for big moments.** After a wicket or a six, and only while somebody is watching, the server asks a model for a new line. The input is the JSON of that one ball. If the answer comes within 3 seconds and passes the checks, it replaces the bank line on every screen, and in the database. With the free quota this is possible at most 90 times a day. The calls are spread out, at most one every 4 minutes (15 an hour), so that a fan who comes later still sees some. Most big moments therefore keep their bank line too.

**A ball never waits for the AI.** The live line is asked for after the ball is stored and sent, on a thread of its own. If the AI is slow, down, over its budget or not set up, the bank line stays.

**The AI cannot invent a number.** A line with a digit or a number word is refused, in both layers. The only exceptions are "four" and "six", and only when that was hit. The score, overs and rates on the screen always come from the server's own scoring. Live lines are also refused if they name a player who has no part in that ball, or describe another shot, place or outcome.

**What the checks cannot do.** They look for words, they do not understand the sentence. They keep facts right, not style, so a few bank lines sound stiff. A line that swaps the roles of two players who both belong to the ball could pass.

To add lines, write them into `bank.json` and run the tests. A model can write them too: put a key for `LLM_ASK_*` into `.env`, delete the lines you do not like from `bank.json`, and run this in `backend/`. It asks only for situations that have fewer than four lines, so it can be stopped and started again.

```
mvn test-compile org.codehaus.mojo:exec-maven-plugin:3.5.0:java "-Dexec.mainClass=com.krikbuzz.commentary.BankGenerator" "-Dexec.classpathScope=test" "-Dexec.args=qwen/qwen3.8-27b none"
```
