# Komutracker API

Small Node.js server for the native client. It uses TypeORM with PostgreSQL.

## Run

Node.js 18 or newer is required:

```bash
cd server
npm ci
export PORT=5666
export DATABASE_URL="postgresql://user:password@127.0.0.1:5432/komutracker"
export MEZON_CLIENT_ID="..."
export MEZON_CLIENT_SECRET="..."
export MEZON_REDIRECT_URI="http://localhost:5666/api/0/auth/callback"
npm start
```

The example uses the local client port and assumes the database schema is already migrated. The server defaults to `127.0.0.1:5678` when `HOST` and `PORT` are unset.

`MEZON_REDIRECT_URI` must match the callback used by the client and registered with Mezon.
Callbacks received on `tracker-api.komu.vn` use `MEZON_LEGACY_REDIRECT_URI`, which defaults to `https://tracker-api.komu.vn/api/0/auth/callback`. Register that callback with Mezon if serving legacy clients.

Mezon uses `https://oauth2.mezon.ai/oauth2/token` and `https://oauth2.mezon.ai/userinfo` by default. Set `DATABASE_SSL=true` when PostgreSQL requires TLS. The pool defaults to 20 connections.

If `AUTH_TOKEN` is set, `POST /api/0/auth` returns that fixed token after ensuring the device is registered. Otherwise the client polls the endpoint until the Mezon callback stores an access token. The client uses the returned token for subsequent requests.

`TIME_ZONE` sets the IANA time zone for calendar dates, cron schedules, and ISO timestamps supplied without an offset. It defaults to `Asia/Ho_Chi_Minh`. ISO timestamps with `Z` or an explicit offset keep their original instant.

The server reads environment settings into a shared configuration when it starts. Restart the server to apply changes to `.env`.

## Tracker reminder DMs

Set `MEZON_BOT_ID`, `MEZON_BOT_TOKEN`, and `TIMESHEET_WFH_URL` in the server environment and restart it. All three variables are required to enable the jobs. Use the full Timesheet endpoint URL. The job adds the `date` query parameter. With multiple server instances, enable the jobs on only one instance to avoid duplicate reminders. Put the token in the deployment secret store or the ignored `server/.env` file. The Mezon SDK writes a local `mezon-cache/` directory, so the server needs a writable working directory.

`MODE` defaults to `dev`. In this mode, set `DEV_MEZON_IDS` to a comma-separated list of test Mezon IDs. The job considers only approved Timesheet users whose IDs appear in that list. An empty list disables reminder delivery. Set `MODE=production` on the production server to apply the standard eligibility rules to all approved Timesheet users.

Reminders run Monday through Friday in `TIME_ZONE`, which also determines the Timesheet date. The 10:30 checkpoint applies a one-hour activity threshold and the 13:00 checkpoint applies a two-hour threshold. Each job requests the current local calendar date from `GetUserWorkFromHome` and checks all approved entries for that date, including half-day entries. It counts `not-afk` activity recorded from midnight to the checkpoint and matches Tracker accounts by Mezon ID. A Timesheet user without a matching Tracker ID has zero recorded activity. The recipient is always the `mezonUserId` from Timesheet.

Each job reads activity for the selected WFH users in one PostgreSQL query and releases the connection before connecting to Mezon. The recipient list lives in memory for the current run. The server sends one DM per eligible Mezon ID with a 50 ms pause before each attempt, continues after individual failures, and logs the send totals.

## API

- `POST /api/0/auth` with `{ "device_id": "..." }`: ensure the user exists and return a token as a JSON string, or `null` while OAuth is pending.
- `GET /api/0/auth/me` returns `name` and `email` for the authenticated session.
- `GET /api/0/auth/callback?code=...&state=...` completes the Mezon authorization code flow and redirects to the dashboard.
- `GET /api/0/reports/users?day=YYYY-MM-DD` returns every user with `userId`, `email`, `mezonId`, `name`, `active_seconds`, and `active_time` for that calendar day in `TIME_ZONE`. Requires `X-API-Key: <REPORT_API_KEY>`. The day must be inside the retained 90-calendar-day window.
- `GET /api/0/users/:hostname/events?start=ISO&end=ISO` returns public event detail for a hostname and ISO timespan. The hostname can match the part before `@` in the user's email or the user's name. The whole range must be inside the retained 90-calendar-day window in `TIME_ZONE`.
- `DELETE /api/0/auth` clears the stored OAuth token for the authenticated session and returns 204. A configured `AUTH_TOKEN` remains valid.
- `POST /api/0/buckets/:id` accepts authenticated bucket registration requests and returns 201 for compatibility.
- `POST /api/0/buckets/:id/heartbeat` persists AFK events. Legacy window payloads return 200 and are ignored.

Requests to `/auth/me`, `DELETE /auth`, and both bucket routes need these headers:

```text
Authorization: Bearer <token returned by /api/0/auth>
Device-Id: <device id>
```

The server uses a merge window of 370 seconds by default. Client `pulsetime` query parameters are ignored for merge decisions. Override the server policy with `MERGE_WINDOW_SECONDS` if needed.

AFK events are stored with `status`, `start_at`, and `end_at`. The transaction locks the user's event with the latest end time if one exists. It merges the incoming heartbeat into that event when the status matches and the intervals overlap or are within the merge window. Otherwise it inserts a new row.

The all-users report requires `X-API-Key`. The per-user event query is public and returns 404 when the hostname is not found. The event query filters by user and overlapping intervals. The daily report sums overlapping `not-afk` time within the requested day.

The server keeps the current calendar day in `TIME_ZONE` plus the preceding 89 days. An in-process cron job (`0 1 * * *`) runs daily at 01:00 in that zone and removes activity events that ended before the retention window. Overlapping cleanup runs are skipped.

Build the server with:

```bash
npm run build
```

## Migrations

Run these commands from `server/`. The database connection comes from `DATABASE_URL` in `.env` or the environment.

The current TypeORM data source resolves the migration glob to `src/database/src/database/migrations/`, so the CLI discovers zero migrations. Fix that path to point to `src/database/migrations/` before using these commands to set up a fresh database.

```bash
# Generate a TypeScript migration
npm run migration:generate --name=AddSomething

# Apply pending migrations
npm run migration:run

# Show migration status
npm run migration:show

# Revert the latest migration
npm run migration:revert
```
