# Liberty on the Mac

This guide covers the existing private preview on the Mac. The launcher and credentials live outside Git. A fresh clone needs its own isolated configuration before these commands will work.

## Check the source and toolchain

The launcher runs the checkout under `~/Documents/GitHub`, even when invoked from another worktree. Check the branch and commit there before starting. The configured `RELEASE_SHA` can lag behind a Git sync.

```sh
cd "$HOME/Documents/GitHub/Liberty-Bancard-Website-and-CRM" || exit 1
git status --short --branch
git rev-parse HEAD
dev="$HOME/.local/share/liberty-dev"
export PATH="$dev/toolchains/node-v22.22.0-darwin-arm64/bin:/opt/homebrew/bin:$PATH"
node -v
npm -v
```

The project requires Node 22.22.0 or later in the 22.x line and npm 10.9.4. On a fresh checkout, install locked dependencies with `npm ci --cache "$dev/npm-cache" --no-audit --no-fund`. This replaces the local dependency directory. Avoid running it against a shared dependency symlink or a running preview.

## Keep the preview isolated

The launcher reads `$dev/environment.json` (mode 0600) and passes a limited set of inherited variables to the child. Keep credentials, the session secret, the private listener nonce and synthetic admin details out of Git and logs. Use only local placeholders for provider configuration.

| Setting | Expected value |
| --- | --- |
| NODE_ENV, TMPDIR | `test`, `/tmp` |
| APP_URL, PORT | `http://127.0.0.1:5187`, `5187` |
| DATABASE_URL, TEST_DATABASE_URL | Identical private PostgreSQL socket URLs for `test_sfp2060_liberty_dev` |
| REDIS_URL | `redis://127.0.0.1:56387` |
| CERTIFICATION_HTTP_HOST, CERTIFICATION_HTTP_NONCE | `127.0.0.1` and a private 64-character lowercase hexadecimal nonce |
| BACKGROUND_JOB_PROFILE, VG_PROVIDER_DENY_MODE, GHL_TRANSPORT_FAILFAST | `off`, `1`, `true` |

Use the launcher for this preview. The default dev command selects development mode and does not request the private listener. Check the listener contract from the repository root without printing any credentials.

```sh
TMPDIR=/tmp node --import tsx --input-type=module <<'NODE'
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { resolveCertificationHttpContract } from "./server/lib/certification-http-contract.ts";
const env = JSON.parse(readFileSync(process.env.HOME + "/.local/share/liberty-dev/environment.json", "utf8"));
assert.equal(resolveCertificationHttpContract(env).privateCertification, true);
assert.equal(env.TMPDIR, "/tmp");
assert.equal(env.APP_URL, "http://127.0.0.1:5187");
assert.equal(env.PORT, "5187");
assert.equal(env.REDIS_URL, "redis://127.0.0.1:56387");
assert.equal(env.BACKGROUND_JOB_PROFILE, "off");
assert.equal(env.GHL_TRANSPORT_FAILFAST, "true");
console.log("Private preview configuration passed");
NODE
```

## Start the existing preview

Run these steps in the same shell as the toolchain check. Stop if the configuration check fails. Check for existing processes first and skip services already running. Confirm ownership before using any occupied port or socket.

```sh
pg=/opt/homebrew/opt/postgresql@16/bin
socket=/tmp/local-rehearsal-liberty-dev/socket
"$pg/pg_ctl" -D "$dev/postgres" status
lsof -nP -iTCP:56387 -iTCP:5187 -sTCP:LISTEN
```

For a stopped, already initialized PostgreSQL 16 cluster and Redis instance, use the following commands separately. The PostgreSQL socket directories must belong to your account and be private.

```sh
(umask 077 && mkdir -p "$socket")
"$pg/pg_ctl" -D "$dev/postgres" -l "$dev/logs/postgres.log" \
  -o "-k $socket -p 55437 -c listen_addresses= -c unix_socket_permissions=0700" start
redis-server --bind 127.0.0.1 --port 56387 --dir "$dev" --dbfilename redis.rdb \
  --appendonly no --daemonize yes --pidfile "$dev/redis.pid" --logfile "$dev/logs/redis.log"
```

After confirming the target is the private preview database, use `node "$dev/run.mjs" migrate` if schema updates are needed. Start the foreground app with `node "$dev/run.mjs" app`. In another shell, verify the listener and health response.

```sh
lsof -nP -iTCP:5187 -sTCP:LISTEN
curl -fsS http://127.0.0.1:5187/api/health
```

Expect a loopback listener and healthy status. Use the synthetic local login for CRM checks. The preview does not establish delivery to external services.

## Stop only the services you started

Stop the foreground app with Ctrl-C. Confirm the Redis listener belongs to the dedicated PID file before shutting it down.

```sh
"$pg/pg_ctl" -D "$dev/postgres" stop -m fast
if [ "$(lsof -nP -t -iTCP:56387 -sTCP:LISTEN)" = "$(cat "$dev/redis.pid")" ] && [ -s "$dev/redis.pid" ]; then
  redis-cli -h 127.0.0.1 -p 56387 shutdown save
fi
```

## Targeted SFP lifecycle check

Use a separate, freshly migrated disposable test database with both PostgreSQL and Node on UTC. The worker stores UTC timestamps without a time zone. A local time zone mismatch can shift the three-day follow-up check by hours. Never run this fixture on the preview or production database.

In a clean shell without provider credentials, set `DATABASE_URL` and `TEST_DATABASE_URL` to the same disposable local database. Run only the lifecycle script.

```sh
TZ=UTC NODE_ENV=test VG_PROVIDER_DENY_MODE=1 GHL_TRANSPORT_FAILFAST=true BACKGROUND_JOB_PROFILE=off \
  node --import tsx scripts/certification/test-sfp-launch-lifecycle-e2e.ts
```

The fixture uses local SMTP and HTTP listeners. It checks the saved first email, its SMTP receipt, open pixel, booking and statement links, and the corresponding Sent Emails timestamps. It cannot verify placement in a real mailbox.
