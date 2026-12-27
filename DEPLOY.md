# Deploy

The live site runs on one server, an AWS EC2 instance (t3a.small) in Mumbai: Ubuntu 24.04, 2 CPUs, 2 GB memory, 20 GB disk. Four containers run there, described in [docker-compose.prod.yml](docker-compose.prod.yml).

| Container | What it is | Memory limit |
|---|---|---|
| caddy | Takes all traffic from the internet on ports 80 and 443, and has the HTTPS certificate | 128 MB |
| app | The app, with the UI inside | 512 MB |
| postgres | PostgreSQL 17. Its data is in the volume `dugout_postgres-data`. | 384 MB |
| redis | Redis 8. Nothing permanent lives only there. | 128 MB |

| | |
|---|---|
| Live URL | https://dugout-cricket.duckdns.org |
| Server | `ubuntu@52.66.78.63`, folder `~/dugout` |
| Live since | 26 Dec 2026, 23:41 IST |
| Pause in the demo match during a deploy | 14 seconds. The deploy itself takes about 25 seconds. |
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

`deploy.sh` stops before it changes anything if a secret is missing or if the domain does not point to the server. Then it pulls the image, replaces what has changed, waits until all containers are healthy, asks the live link for `/api/health`, and prints the status.

The app stops and starts again, so no balls are bowled for about 14 seconds. Fans lose the connection and come back by themselves with their last seq. The match goes on with the next seq. If the Caddyfile changed too, fans are disconnected a second time.

**Go back to an earlier version:** `bash ~/dugout/scripts/deploy.sh <full commit hash>`. Every commit on `main` that passed the tests has an image. This does not undo database changes.

## Settings

All settings are in `~/dugout/.env` on the server. Only its owner can read it. After a change, run `deploy.sh`.

| Variable | Meaning |
|---|---|
| DOMAIN, SERVER_IP | The domain, and the IP address it must point to |
| DB_PASSWORD | Used when the database is created. Changing it here later does not change it in the database. |
| JWT_SECRET | A new value logs everybody out. |
| ADMIN_EMAIL, ADMIN_PASSWORD | The app updates the admin account when it starts. |
| LLM_* | See below. |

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
docker compose -f docker-compose.prod.yml logs -f app
docker stats
```

## Clean up after a test on the live link

The scripts in `tools/loadtest` make accounts, predictions and chat messages. After every test, on the server:

```
bash ~/dugout/scripts/clean-test-data.sh
bash ~/dugout/scripts/clean-test-data.sh --delete
```

The first line only shows what would be deleted, and the second deletes it. Only fans with an email like `chat-1798309194118-7@example.com` match, so real accounts and the admin are never touched. An open page shows the old leaderboard until the next over ends.

## How full the server is

Measured on the live server with 50 connected fans. Memory is the highest value of all test runs. CPU is the average while 20 users chat and 20 ask questions. The peak of 44% is from a run with only the 50 fans.

| | Memory | CPU (100% = one of the 2) |
|---|---|---|
| app | 321 of 512 MB | 20% on average, short peaks of 44% |
| postgres | 72 of 384 MB | 4% |
| caddy | 71 of 128 MB | 6% |
| redis | 36 of 128 MB | 2% |
| Whole server | about 970 of 1911 MB still available | 77% idle |

**Would a second app instance fit?** By these numbers yes, but it was not tried. It would need about 320 MB more, and about 650 MB would stay free. It is not comfortable: if every container used its full limit at the same time, the memory would not be enough, and the server would start to swap. A second instance would survive a crash of the first and could make deploys without a pause. It would not survive the loss of the server, because everything is on this one machine.

This server type may use only about 20% of its CPUs all the time. More than that uses up credits, and with much more load for hours it gets slower or costs extra. The normal load is well below that.

## Disk

Every ball stays in the database. Measured on a laptop with 500,000 balls, which is about 14 days of demo:

| | Size |
|---|---|
| Database | 388 MB, about 813 bytes for a ball with its indexes |
| One backup | 28 MB, made in 8 seconds. A backup of real balls only gave the same 60 bytes for a ball. |
| Database and 3 backups | about 0.5 GB of the 20 GB disk |

Demo bowls about 34,600 balls a day. So the database grows by about 28 MB a day, or 10 GB a year, and the 3 backups together by about 2 GB a year. The disk would be full after roughly a year. Look at it now and then:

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
docker compose -f docker-compose.prod.yml stop app
docker compose -f docker-compose.prod.yml exec -T postgres pg_restore -U krikbuzz -d krikbuzz --clean --if-exists --single-transaction < backups/<file>
bash scripts/deploy.sh
```

`--single-transaction` means that a restore that fails changes nothing.

## Know before you change something

- `docker compose down -v` deletes the database and the certificate. Never use `-v` here.
- The address 52.66.78.63 stays the same after a reboot. After a stop and start in the AWS console it changes, unless it is an Elastic IP. Then the domain and `SERVER_IP` must be changed too.
