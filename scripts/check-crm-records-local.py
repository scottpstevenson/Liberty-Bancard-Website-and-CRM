#!/usr/bin/env python3
"""Targeted worker checks on a new socket-only disposable database. Never uses DATABASE_URL from the shell."""
import os
import sys
from pathlib import Path
import re
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
base = Path(tempfile.mkdtemp(prefix="lb-records-", dir="/tmp"))
(base / "socket").mkdir()
env = {key: value for key, value in os.environ.items() if key in {"PATH", "HOME", "TMPDIR", "USER", "LOGNAME", "LANG", "LC_ALL"}}
env.update({"NODE_ENV": "test", "BACKGROUND_PROFILE": "off", "BACKGROUND_JOB_PROFILE": "off", "TZ": "UTC"})
started = False

def run(args, **kwargs):
    return subprocess.run(args, cwd=root, env=env, check=True, **kwargs)

try:
    run(["initdb", "-D", str(base / "data"), "-A", "trust", "--no-locale", "-E", "UTF8"], stdout=subprocess.DEVNULL)
    run(["pg_ctl", "-D", str(base / "data"), "-l", str(base / "postgres.log"), "-o", f"-k {base / 'socket'} -p 55439 -c listen_addresses='' -c timezone=UTC", "start"], stdout=subprocess.DEVNULL)
    started = True
    run(["createdb", "-h", str(base / "socket"), "-p", "55439", "test_crm_records"])
    env["DATABASE_URL"] = f"postgresql://{os.environ.get('USER', 'matt')}@localhost:55439/test_crm_records?host={base / 'socket'}"
    schema = run([str(root / "node_modules/.bin/drizzle-kit"), "export", "--dialect=postgresql", "--schema=./shared/schema.ts"], capture_output=True, text=True).stdout
    # The export orders some referenced unique indexes after FKs. Reorder for this fresh test schema.
    # Secondary indexes referencing migration-owned functions are outside this focused fixture.
    statements = [part.strip() for part in re.split(r"(?m)(?=^(?:CREATE |ALTER TABLE ))", schema) if part.strip() and not part.strip().startswith("CREATE INDEX")]
    statements.sort(key=lambda part: 2 if part.startswith("ALTER TABLE") else 1 if part.startswith("CREATE UNIQUE INDEX") else 0)
    fixture = base / "schema.sql"
    fixture.write_text("\n".join(statements))
    patches = sorted(path for path in (root / "migrations").glob("04[12][0-9]_*.sql") if 412 <= int(path.name[:4]) <= 419)
    patches.append(root / "migrations/0442_master_record_retention.sql")
    patches.append(root / "migrations/0443_master_record_trash.sql")
    patches += [root / "migrations/0447_contact_edit_version.sql",root / "migrations/0448_partner_org_archive.sql",root / "migrations/0449_company_steward.sql",root / "migrations/0451_saved_view_team_grants.sql"]
    if "--qa-followup" in sys.argv[1:]:
        patches += [root / "migrations/0420_communications_recovery.sql",root / "migrations/0422_communication_upkeep.sql"]
    # Only the dispatcher column from 0163 is needed; its chargeback/residual changes are outside this fixture.
    retry_column=base / "dispatcher-column.sql"
    retry_column.write_text((root / "migrations/0163_revenue_command_dispatch_recovery.sql").read_text().split("ALTER TABLE chargeback_submission_commands")[0])
    extras=[root / "migrations/0433_operations_admin.sql"]
    last=[]
    if "--qa-followup" in sys.argv[1:]:
        # Home counts leave out work in Trash, so they need its migration-owned function; 0446 adds the same for requests and can run only once.
        extras.append(root / "migrations/0430_operations_service.sql")
        extras.append(root / "migrations/0444_work_local_trash.sql")
        last.append(root / "migrations/0446_intake_trash.sql")
    if "--completion" in sys.argv[1:]:
        # Exact migration-owned read dependencies, without historical backfill.
        vertical_guard=base / "vertical-read-dependencies.sql"
        vertical_guard.write_text((root / "migrations/0304_sfp_identity_quarantine.sql").read_text().split("INSERT INTO sfp_identity_quarantines")[0])
        extras.append(vertical_guard)
        extras.append(root / "migrations/0421_campaign_future_revisions.sql")
        extras.append(root / "migrations/0430_operations_service.sql")
        extras.append(root / "migrations/0444_work_local_trash.sql")
    for path in [fixture, retry_column] + extras + patches + patches + last:
        result=subprocess.run(["psql",env["DATABASE_URL"],"-v","ON_ERROR_STOP=1","-f",str(path)],cwd=root,env=env,text=True,stdout=subprocess.DEVNULL,stderr=subprocess.PIPE)
        if result.returncode:
            print(result.stderr[-4000:]);raise RuntimeError(f"Fixture schema failed: {path.name}")
    print("PASS isolated schema and 0412–0419 applied twice", flush=True)
    test_script="scripts/test-crm-bulk-review.ts" if "--bulk-review" in sys.argv[1:] else "scripts/test-crm-master-retention.ts" if "--retention" in sys.argv[1:] else "scripts/test-crm-records-completion.ts" if "--completion" in sys.argv[1:] else "scripts/test-crm-qa-followup.ts" if "--qa-followup" in sys.argv[1:] else "scripts/test-saved-view-store.ts" if "--saved-views" in sys.argv[1:] else "scripts/test-crm-records-workspace.ts"
    run([str(root / "node_modules/.bin/tsx"), test_script])
finally:
    if started:
        run(["pg_ctl", "-D", str(base / "data"), "stop", "-m", "fast"], stdout=subprocess.DEVNULL)
    print(f"Synthetic fixture and logs retained at {base}")
