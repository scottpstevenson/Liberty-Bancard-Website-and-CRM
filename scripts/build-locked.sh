#!/bin/bash
set -euo pipefail
python3 -I -B scripts/db-reconcile/check-publish.py
bash scripts/with-pinned-npm.sh exec --call 'node scripts/verify-runtime.mjs'
bash scripts/with-pinned-npm.sh ci --include=dev --ignore-scripts --prefer-offline --no-audit --no-fund
node_modules/.bin/tsx scripts/db-reconcile/preflight.ts
bash scripts/with-pinned-npm.sh run build
