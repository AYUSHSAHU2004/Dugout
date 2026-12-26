# Deploy

The live site runs on Render, in Singapore. [render.yaml](render.yaml) describes everything that runs there.

| Service | What it is | Plan | Per month |
|---|---|---|---|
| krikbuzz-live | The app, built from the Dockerfile | Starter (512 MB, 0.5 CPU) | $7 |
| krikbuzz-db | PostgreSQL 17 | Free (256 MB, 0.1 CPU, 1 GB disk) | $0 |
| krikbuzz-redis | Key Value (works like Redis) | Free (25 MB) | $0 |

Two things can cost extra. On Render's Hobby plan, traffic above 5 GB a month costs $0.15 per GB, and build time above 500 minutes a month costs $5 per 1000 minutes. All services in the workspace share these limits. Tax may be added.

| | |
|---|---|
| Live URL | not deployed yet |
| Database created on | not deployed yet |
| **Database expires on** | 30 days after it is created |
| Pause in the demo match during a deploy | not measured yet |

After the database expires, it cannot be used. Render deletes it 14 days later. Make a backup before the expiry date (see below).

## First deploy

1. Commit and push `render.yaml` to `main`.
2. In the [Render Dashboard](https://dashboard.render.com), click **New > Blueprint**.
3. Click **Connect** next to the `Dugout` repository. If it is not in the list, let Render read it on GitHub first.
4. Blueprint name: `krikbuzz`. Branch: `main`. Leave the Blueprint path empty.
5. Type the values Render asks for. It asks only this once.
   - `ADMIN_EMAIL` and `ADMIN_PASSWORD` (8 to 72 characters).
   - `LLM_COMMENTARY_API_KEY`, `LLM_ASK_API_KEY` and `LLM_MODERATION_API_KEY`: the Groq key. It can be the same one three times.
6. Check that the list shows exactly the three services from the table above, all new. If Render offers to use existing services, choose to create new ones.
7. Click **Deploy Blueprint**. The first build takes several minutes.
8. On the Blueprint's **Settings** page, set **Auto Sync** to **No**. Otherwise a push that changes `render.yaml` would change the services by itself.
9. Open `https://<the app's address>/api/health`. It must show `{"status":"ok"}`.
10. Fill in the second table above.

## Settings

| Variable | Where it comes from |
|---|---|
| DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD | The database. The app builds the JDBC address from them. |
| REDIS_URL | The Key Value service, over the private network. |
| JWT_SECRET | Render makes a random value once and keeps it. A new value logs everybody out. |
| ADMIN_EMAIL, ADMIN_PASSWORD | Typed in by hand. |
| PORT | Set by Render (10000). |
| LLM_COMMENTARY_API_KEY, LLM_ASK_API_KEY, LLM_MODERATION_API_KEY | Typed in by hand. |
| LLM_*_BASE_URL, LLM_*_MODEL, LLM_*_REASONING_EFFORT, LLM_*_RPM, LLM_*_RPD | render.yaml. See below. |

To change the admin password: open krikbuzz-live > **Environment**, change `ADMIN_PASSWORD`, and save with a deploy. The app updates the admin account when it starts.

### AI provider

There are three uses: `COMMENTARY`, `ASK` and `MODERATION`. Each has the same six variables, for example `LLM_ASK_MODEL`.

| Variable | Meaning |
|---|---|
| LLM_*_BASE_URL | Address of any OpenAI-compatible provider, up to and including `/v1` |
| LLM_*_API_KEY | The key. If it is empty, that use has its fallback and the app works without it. |
| LLM_*_MODEL | Name of the model |
| LLM_*_REASONING_EFFORT | The lowest setting this model knows (`none` or `low`). Empty: it is not sent. |
| LLM_*_RPM, LLM_*_RPD | Our own limit of calls per minute and per day. 0 switches the use off. |

The values in render.yaml are for Groq's free plan, which allows 10 calls a minute and 100 a day for each model. That is why each use has a model of its own, and why our limits are 8 and 90.

To change the provider, change these variables and nothing else. Do it in render.yaml, because a manual sync of the Blueprint sets them back to what is written there. Only the keys are changed in the dashboard.

The log line `LLM MODERATION: ok, 260 ms, ...` shows that it works. `LLM COMMENTARY: ok` appears after a wicket or a six, but only while somebody is watching. `LLM ASK: ok` appears after a question that the app's own keywords do not cover, for example one that names a player. `REFUSED` means a wrong key, model or setting.

### Network

The database and Redis accept no connections from the internet. Only services in the same Render workspace and region can reach them.

## Redeploy

A push does not deploy by itself.

1. Push to `main` and wait until CI is green.
2. In the dashboard, open krikbuzz-live and click **Manual Deploy > Deploy latest commit**.

If `render.yaml` changed, open the Blueprint first and click **Manual sync**.

What happens: Render starts the new version next to the old one and waits until `/api/health` answers. Then new visitors go to the new version. After 60 seconds it stops the old one. The old one gives up the simulator lease when it stops, and the new one continues the match with the next seq. Connected fans are disconnected at that moment and come back with their last seq.

To go back to an earlier version: open **Deploys**, click **Rollback** next to a good deploy. This does not undo database changes.

## Backup

Render makes no backups of a free database, so this is done by hand, from this project's folder in PowerShell. Docker must be running.

1. In the dashboard, open krikbuzz-db > **Info** > **Networking** and add your own IP address, written as `your.ip.address/32`.
2. Copy the **External Database URL** from the same page. It contains the password, so do not paste it anywhere else.
3. Run these two lines one after the other. The first one asks for the URL.

   ```powershell
   $env:DB_EXTERNAL_URL = Read-Host "External Database URL"
   ```

   ```powershell
   docker run --rm -e DB_EXTERNAL_URL -v "${PWD}/backups:/backups" postgres:17-alpine sh -c 'pg_dump $DB_EXTERNAL_URL --format=custom --no-owner --no-acl --file=/backups/krikbuzz.dump'
   ```

4. Check that `backups/krikbuzz.dump` exists and is not empty. Git ignores this folder, because the backup holds password hashes. Rename the file if you want to keep more than one.
5. Remove your IP address from **Networking** again, and close the PowerShell window.

## Restore

The app must be stopped. It remembers the last seq in memory, so it would ignore the balls of an older database.

1. In the dashboard, open krikbuzz-live > **Settings** and click **Suspend Web Service**.
2. Do steps 1 to 3 of the backup, but with this as the second line. **It replaces all data in the database with the backup.**

   ```powershell
   docker run --rm -e DB_EXTERNAL_URL -v "${PWD}/backups:/backups" postgres:17-alpine sh -c 'pg_restore --dbname=$DB_EXTERNAL_URL --clean --if-exists --no-owner --no-acl --single-transaction /backups/krikbuzz.dump'
   ```

3. Remove your IP address from **Networking** again.
4. Click **Resume Web Service**. The match continues after the last ball in the backup.

`--single-transaction` means that a restore that fails changes nothing.

## Before the free database expires

Either change krikbuzz-db to a paid plan in the dashboard, which keeps the data, or move to a new free database:

1. Make a backup.
2. Suspend krikbuzz-live.
3. Delete krikbuzz-db in the dashboard. A workspace can have only one free database, so the old one must go first.
4. Open the Blueprint and click **Manual sync**. Render creates krikbuzz-db again and gives the app the new address and password.
5. Restore the backup into the new database (steps 2 and 3 of the restore).
6. Resume krikbuzz-live. If it still uses the old database address, click **Manual Deploy > Deploy latest commit**.
7. Write the new expiry date in the table above.
