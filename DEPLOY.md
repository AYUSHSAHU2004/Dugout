# Deploy

The live site runs on one server, an AWS EC2 instance (t3a.small) in Mumbai: Ubuntu 24.04, 2 CPUs, 2 GB memory, 20 GB disk. Five containers run there, described in [docker-compose.prod.yml](docker-compose.prod.yml).

| Container | What it is | Memory limit |
|---|---|---|
| caddy | Takes all traffic from the internet on ports 80 and 443, and has the HTTPS certificate | 128 MB |
| app1, app2 | The app, with the UI inside, twice. Fans are split between them. Only one of them bowls the balls. | 400 MB each |
| postgres | PostgreSQL 17. Its data is in the volume `dugout_postgres-data`. | 384 MB |
| redis | Redis 8. Nothing permanent lives only there. | 128 MB |

| | |
|---|---|
| Live URL | https://dugout-cricket.duckdns.org |
| Server | `ubuntu@52.66.78.63`, folder `~/dugout` |
| Live since | 26 Dec 2026, 23:41 IST |
| Longest time between two balls during a deploy | With one instance, as it runs until the next deploy: 14 seconds, measured on the server. With two: 2.5 to 2.9 seconds, measured **only on a laptop** (see "Two app instances"). Both with a ball every 2.5 seconds. With one every 2 seconds, as it is now, two instances took 2.1 seconds, also on a laptop. |
| Pause during a reboot of the server | 45 seconds. Everything starts again by itself. |

GitHub Actions builds the image and stores it at `ghcr.io/ayushsahu2004/dugout`. The server never builds anything. It only pulls.

## First deploy

Before you start: the AWS security group must allow port 22 from your own IP address, and ports 80 and 443 from everywhere. The domain must point to the server.

Steps 1, 2 and 4 are for PowerShell, in this project's folder.

1. Copy the files to the server.

   ```powershell
   ssh -i $HOME\keys\dugout.pem ubuntu@52.66.78.63 "mkdir -p dugout"
   ```

   ```powershell
   scp -r -i $HOME\keys\dugout.pem docker-compose.prod.yml caddy scripts ubuntu@52.66.78.63:dugout/
   ```

2. Install Docker, the swap file, the open-file limit, the time sync and the nightly backup.

   ```powershell
   ssh -i $HOME\keys\dugout.pem ubuntu@52.66.78.63 "sudo bash dugout/scripts/server-setup.sh"
   ```

3. On the server, make `.env` with new random secrets. Then add the `LLM_*` lines from `.env.example`, with the Groq key.

   ```
   bash ~/dugout/scripts/make-env.sh dugout-cricket.duckdns.org 52.66.78.63 admin@dugout-cricket.duckdns.org
   ```

4. Push to `main` and wait until GitHub Actions is green. Then start everything.

   ```powershell
   ssh -i $HOME\keys\dugout.pem ubuntu@52.66.78.63 "bash dugout/scripts/deploy.sh"
   ```

If the pull says `denied`, the image is private. Make a token on GitHub with only the right `read:packages`, and log in once on the server with `docker login ghcr.io -u AYUSHSAHU2004`.

To see the admin login:

```powershell
ssh -i $HOME\keys\dugout.pem ubuntu@52.66.78.63 "grep ^ADMIN_ dugout/.env"
```

## Deploy a new version

1. Push to `main` and wait until GitHub Actions is green.
2. If docker-compose.prod.yml, the Caddyfile or a script changed, copy the files again (step 1 above).
3. Run `deploy.sh` (step 4 above).

**Once, for the ball every 2 seconds:** the default of `SIM_INTERVAL_MS` is now 2000, and it comes with the new image. But a line in `.env` wins over the default. `make-env.sh` does not write this line, so it is there only if somebody added it. Before the deploy, look on the server, in `~/dugout`:

```
grep SIM_INTERVAL_MS .env
```

If it prints `SIM_INTERVAL_MS=2500`, change it to 2000. If it prints nothing, there is nothing to do.

`deploy.sh` stops before it changes anything if a secret is missing or if the domain does not point to the server. Then it pulls the image and replaces one app instance after the other:

1. app2 is replaced. app1 bowls and has all the fans.
2. When app2 is healthy, and Caddy has seen it, app1 is replaced. app2 bowls and has all the fans.
3. It asks the live link for `/api/health` and prints the status.

If the new app2 does not get healthy within 3 minutes, the script ends, and app1 goes on alone with the old version. Fans whose instance stops lose the connection and come back by themselves with their last seq. That can happen twice in one deploy, and once more if the Caddyfile changed.

For some seconds the old and the new version run next to each other. So a database migration must not break the old version: add a column in one deploy, and remove an old one only in a later deploy. A page that is opened in exactly these seconds may ask the other version for a file it does not have. A reload helps.

**The first deploy with two instances** needs nothing special. Copy the files (step 1 of "First deploy") and run `deploy.sh`. It starts app2, switches Caddy over, removes the old `app` container and starts app1.

**Go back to an earlier version:** see "Go back".

**Go back to one app instance:**

```
bash ~/dugout/scripts/deploy.sh --one
```

app1 then runs alone with 512 MB. app2 is there only during the deploy, so that the match goes on. Use `--one` at every later deploy too, because without it both are started again. Caddy needs no change: it sees that app2 is not there.

## Go back

Every push to `main` that passed the tests has an image, with the full hash of its newest commit. Going back does not undo database changes, and none are needed: all versions until now use the same tables (V1 to V3).

All commands are for the server, in `~/dugout`. Keep the files that are there. Do **not** copy an old docker-compose.prod.yml, Caddyfile or deploy.sh back: the old deploy.sh would leave app1 and app2 running next to the old app.

### To a version since the two instances

From commit `804d098` on, one line is enough:

```
bash scripts/deploy.sh <full commit hash>
```

For example `bd87b86b76c867fcbd0774564a84d941f655c5e5`, the last one without the evaluator admin. If that account was already made, it stays an admin there, without the limit of 30 simulate calls a minute.

### To the version that was live until 27 Dec (e0542a4)

This version **deletes all but the newest 3000 balls of demo**, at every start and then once an hour. So put a copy of the balls aside first.

1. Make a backup.

   ```
   bash scripts/backup.sh
   ```

2. Copy the balls into a table that the old version does not know.

   ```
   docker compose -f docker-compose.prod.yml exec -T postgres psql -U krikbuzz -d krikbuzz -c "CREATE TABLE balls_kept AS SELECT * FROM balls"
   ```

   If it says that `balls_kept` already exists, stop here. Then the balls of an earlier time were never put back: do step 5 first.

3. Start the old version, as one instance with 512 MB, as it ran before.

   ```
   bash scripts/deploy.sh --one e0542a45543a28e96d7d5125fe5244e279a7c1d1
   ```

4. Later, go forward again.

   ```
   bash scripts/deploy.sh
   ```

5. Put the balls back. This is one transaction, so it does everything or nothing.

   ```
   docker compose -f docker-compose.prod.yml exec -T postgres psql -U krikbuzz -d krikbuzz -c "INSERT INTO balls SELECT * FROM balls_kept ON CONFLICT DO NOTHING; DROP TABLE balls_kept"
   ```

What to expect:

- seq goes on, and accounts, points and chat stay. Charts, time machine and innings summaries are gone until step 4. The summaries stay stored.
- An open or installed app offers "New version available" and then is the old one again.
- Balls that the old version deletes from its own time are lost, if it runs for more than about 2 hours.
- Do not use its setting `DEMO_BALLS_RETAINED` instead of steps 2 and 5. The old version sends every ball it has for `since=0`. With 46,000 balls, 5 such requests at once used up its memory and stopped the match for 23 seconds.

Tested on 27 Dec on a laptop with the limits of the server, on a database that the new version had used, with 46,600 balls. The way back and forward again took about a minute each, with at most 3.9 seconds between two balls. After step 5 all balls were there, with the same content as before step 1.

## Settings

All settings are in `~/dugout/.env` on the server. Only its owner can read it. After a change, run `deploy.sh`.

| Variable | Meaning |
|---|---|
| DOMAIN, SERVER_IP | The domain, and the IP address it must point to |
| DB_PASSWORD | Used when the database is created. Changing it here later does not change it in the database. |
| JWT_SECRET | A new value logs everybody out. |
| ADMIN_EMAIL, ADMIN_PASSWORD | The app updates the admin account when it starts. |
| EVALUATOR_ADMIN_EMAIL, EVALUATOR_ADMIN_PASSWORD | Optional: a second admin, see "Evaluator admin". |
| LLM_* | See below. |

### Evaluator admin

A second admin account for the evaluators, so that nobody needs the real admin's password. Like the real admin, it can do everything a fan can, and one thing more: simulate balls. Each admin may do that 30 times a minute, counted over both instances. After that comes a 429.

To add it, run this once on the server, in `~/dugout`. It makes a random password. If the lines are already in `.env`, change them there instead.

```
printf '\nEVALUATOR_ADMIN_EMAIL=evaluator@dugout-cricket.duckdns.org\nEVALUATOR_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 16)" >> .env
bash scripts/deploy.sh
```

To see the login: `grep ^EVALUATOR_ .env`

- The email must not be the one of the real admin. Then the app starts, makes no evaluator and writes an error into the log.
- The password must have 8 to 72 characters. With another one the new instance does not start, `deploy.sh` stops at app2, and app1 goes on.
- Without these lines the app runs as before.
- Taking the lines out does not remove the account. To end its rights, take them out, run `deploy.sh`, and then run the line below. A login from before stays valid for up to 24 hours.

```
docker compose -f docker-compose.prod.yml exec -T postgres psql -U krikbuzz -d krikbuzz -c "UPDATE users SET role = 'fan' WHERE email = 'evaluator@dugout-cricket.duckdns.org'"
```

### AI provider

There are four uses: `COMMENTARY`, `SUMMARY`, `ASK` and `MODERATION`. Each has the same six variables, for example `LLM_ASK_MODEL`. `COMMENTARY` and `SUMMARY` have one more, the limit per hour.

| Variable | Meaning |
|---|---|
| LLM_*_BASE_URL | Address of any OpenAI-compatible provider, up to and including `/v1` |
| LLM_*_API_KEY | The key. If it is empty, that use has its fallback and the app works without it. |
| LLM_*_MODEL | Name of the model |
| LLM_*_REASONING_EFFORT | The lowest setting this model knows (`none` or `low`). Empty: it is not sent. |
| LLM_*_RPM, LLM_*_RPD | Our own limit of calls per minute and per day. 0 switches the use off. |
| LLM_COMMENTARY_RPH, LLM_SUMMARY_RPH | Limit per hour, spread evenly. The defaults are 15 (at most one call every 4 minutes) and 4 (one every 15 minutes). 0: no limit per hour. |

The values in `.env.example` are for Groq's free plan, which allows 10 calls a minute and 100 a day for each model. That is why our limits are 8 and 90, and why nearly every use has a model of its own. Only `COMMENTARY` and `SUMMARY` share one, so they share its 100 calls: 60 and 30 a day.

The log line `LLM MODERATION: ok, 260 ms, ...` shows that it works. `LLM COMMENTARY: ok` appears after a wicket or a six, but only while somebody is watching. `LLM ASK: ok` appears after a question that the app's own keywords do not cover, for example one that names a player. `REFUSED` means a wrong key, model or setting.

## Look at the server

On the server, in `~/dugout`:

```
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f app1 app2
docker stats
```

The newest line `This instance bowls demo now.` shows which instance bowls.

## Clean up after a test on the live link

The scripts in `tools/loadtest` make accounts, predictions and chat messages. After every test, on the server:

```
bash ~/dugout/scripts/clean-test-data.sh
bash ~/dugout/scripts/clean-test-data.sh --delete
```

The first line only shows what would be deleted, and the second deletes it. Only fans with an email like `chat-1798309194118-7@example.com` match, so real accounts and the admin are never touched. An open page shows the old leaderboard until the next over ends.

## How full the server is

Measured on the live server on 26 Dec with **one** app instance and 50 connected fans. Memory is the highest value of all test runs. CPU is the average while 20 users chat and 20 ask questions. The peak of 44% is from a run with only the 50 fans.

| | Memory | CPU (100% = one of the 2) |
|---|---|---|
| app | 321 of 512 MB | 20% on average, short peaks of 44% |
| postgres | 72 of 384 MB | 4% |
| caddy | 71 of 128 MB | 6% |
| redis | 36 of 128 MB | 2% |
| Whole server | about 970 of 1911 MB still available | 77% idle |

**With two app instances** this was not measured on the server yet. A second instance needs about 320 MB, so about 650 MB should stay free. All limits together are 1440 MB, and the system itself uses about 440 MB. So even with every container at its limit, 1880 of the 1911 MB would be used. That is why each instance has 400 MB and not 512. After the first deploy, look at `free -m`.

This server type may use only about 20% of its CPUs all the time. More than that uses up credits, and with much more load for hours it gets slower or costs extra. The normal load is well below that.

## Two app instances

Both instances do the same work, and they share PostgreSQL and Redis. Caddy sends a new fan to the instance with fewer open connections and asks both for their health every 2 seconds.

All numbers here are from 27 Dec, from a laptop with Docker limited to 2 CPUs and the memory limits of the server. **They were not measured on the live server.** 50 fans were connected through Caddy, without HTTPS, and came back by themselves like the UI does. The normal time between two balls was 2.5 seconds then. It is 2 seconds now. What was measured again with that is below, under "With a ball every 2 seconds".

| What happens | Longest time between two balls | Longest wait of any fan |
|---|---|---|
| The instance that bowls is stopped (2 runs) | 2.5 and 2.6 s | 2.5 and 3.0 s |
| The instance that bowls is killed, like a crash (2 runs) | 5.1 s and 5.1 s | 5.1 s and 5.1 s |
| Deploy with two instances (3 runs) | 2.5, 2.6 and 2.9 s | 2.8, 3.1 and 3.2 s |
| Switch from the old single `app` to two | 2.5 s | 3.1 s |
| Switch from two to one, with `--one` | 3.4 s | 3.5 s |
| Deploy with `--one` when only one runs | 2.6 s | 2.6 s |

In all runs every fan got every ball once and in order. After a crash the other instance has to wait until the lease of the dead one is over. That takes 5 seconds from its last ball. The first ball of an instance that has just started can come up to 0.9 seconds late, because Java is still slow then. That is the reason for the 3.4 seconds. It can also happen in the other kinds of deploy, so a deploy usually stays under 3 seconds, but that is not guaranteed.

**Load**, with 20 users who chat at the same time. Memory is the highest value.

| | Two, 50 fans | Two, 200 fans | One, 50 fans | One, 200 fans |
|---|---|---|---|---|
| Slowest ball | 31 ms | 71 ms | 35 ms | 179 ms |
| Longest wait between balls | 2.6 s | 2.7 s | 2.6 s | 2.8 s |
| app1 | 336 of 400 MB | 357 of 400 MB | 293 of 512 MB | 377 of 512 MB |
| app2 | 291 of 400 MB | 319 of 400 MB | - | - |
| postgres (384 MB) | 93 MB | 94 MB | 68 MB | 69 MB |
| caddy (128 MB) | 42 MB | 41 MB | 25 MB | 42 MB |
| redis (128 MB) | 8 MB | 8 MB | 8 MB | 8 MB |

**Is it as stable as one instance?** In these tests yes, and better when an instance stops or crashes. The weak point is memory: with 200 fans, app1 came within 43 MB of its limit. If an instance is killed for that, the other one goes on, and Docker starts it again. If `docker stats` shows an app above 380 MB on the server, or `free -m` shows less than 200 MB available, go back with `--one`.

**With a ball every 2 seconds**, measured on 27 Dec on the same laptop, this time through Caddy with HTTPS and with the script in a container of its own:

| | Longest time between two balls | Slowest ball, or longest wait of any fan | app1 / app2, highest memory |
|---|---|---|---|
| 50 fans for 3 minutes | 2.0 s | ball 100 ms | 263 / 268 of 400 MB |
| The same, while 20 chat, 20 ask, 50 predict and 20 use charts and time machine | 2.7 s | ball 125 ms | 281 / 288 of 400 MB |
| 50 fans for 2 minutes, with the AI keys | 2.1 s | ball 67 ms | 272 / 286 of 400 MB |
| Deploy with two instances, 50 fans | 2.1 s | wait 2.5 s | - |
| Switch from the live version (one `app`) to two, 25 fans | 2.5 s | wait 3.7 s | - |

In all of them every fan got every ball once and in order. The 2.7 s came while 90 accounts were made in 15 seconds, which used up both CPUs. In that moment some other requests took up to 2.4 s.

Two instances do not help if the server itself, PostgreSQL or Caddy is lost. There is only one of each.

To measure a deploy on the live link, start this on your computer (in `tools/loadtest`), and run `deploy.sh` while it runs:

```powershell
node two-instances.js https://dugout-cricket.duckdns.org 50 90
```

It makes no accounts. But 50 fans more are shown while it runs.

## Disk

Every ball stays in the database. Measured on a laptop with 500,000 balls, which is about 12 days of demo:

| | Size |
|---|---|
| Database | 388 MB, about 813 bytes for a ball with its indexes |
| One backup | 28 MB, made in 8 seconds. A backup of real balls only gave the same 60 bytes for a ball. |
| Database and 3 backups | about 0.5 GB of the 20 GB disk |

Demo bowls about 43,200 balls a day. So the database grows by about 35 MB a day, or 13 GB a year, and the 3 backups together by about 3 GB a year. The disk would be full after roughly 9 months. Look at it now and then:

```
df -h /
```

If it gets too full, the oldest balls can be moved to a file and deleted. Nothing in the app needs balls of old runs, except the run before the current one.

## The fan's IP address

The login limit and the question limit count by IP address, so nobody may be able to make one up. Caddy writes the address of the connection into `X-Real-IP` and replaces whatever the caller sent there. The app reads only this header, and only from a private address. The app's port is not open to the internet, so every request has to go through Caddy.

If a CDN such as Cloudflare is ever put in front, Caddy would see the CDN's address for every fan. This must then be changed.

## Backup

`scripts/backup.sh` runs every night at 22:00 UTC (3:30 in India). It saves the database into `~/dugout/backups` and keeps the newest 3 files. Its messages are in `~/dugout/backup.log`. It can also be run by hand at any time.

The backups are on the same disk as the database. They help against a mistake, but not if the server is lost. To copy them to your computer (git ignores this folder):

```powershell
scp -r -i $HOME\keys\dugout.pem ubuntu@52.66.78.63:dugout/backups .
```

### Test a backup

This restores into a second, temporary database. The live one is not touched. On the server, in `~/dugout`:

```
file=$(ls backups/*.dump | tail -1)
alias pg='docker compose -f docker-compose.prod.yml exec -T postgres'
pg createdb -U krikbuzz restore_test
pg pg_restore -U krikbuzz -d restore_test --exit-on-error < "$file"
pg psql -U krikbuzz -d restore_test -c "SELECT id, last_seq FROM matches"
pg dropdb -U krikbuzz restore_test
```

### Restore for real

**This replaces all data in the database with the backup.** The app must be stopped, because it remembers the last seq in memory and would ignore the balls of an older database. On the server, in `~/dugout`:

```
docker compose -f docker-compose.prod.yml stop app1 app2
docker compose -f docker-compose.prod.yml exec -T postgres pg_restore -U krikbuzz -d krikbuzz --clean --if-exists --single-transaction < backups/<file>
bash scripts/deploy.sh
```

`--single-transaction` means that a restore that fails changes nothing.

## Know before you change something

- `docker compose down -v` deletes the database and the certificate. Never use `-v` here.
- The address 52.66.78.63 stays the same after a reboot. After a stop and start in the AWS console it changes, unless it is an Elastic IP. Then the domain and `SERVER_IP` must be changed too.
