# Liberty database release protection

Before a candidate starts production migrations, listeners or jobs, verify the target using a read-only PostgreSQL transaction with bounded timeouts. Reject errors and mismatches, report the failing categories through logs and configured Sentry, and repeat the read check periodically without stopping an already running instance. The release operator must verify that the prior deployment stays healthy before promotion. A VM restart cannot guarantee zero downtime without a separate serving instance.

Bind the build to the ordered journal and SQL bytes. Compare every timestamp and hash as a pair, including collisions. Preserve five historical exceptions exactly. Accept an absent pair only with separately verified reconciliation evidence for that exact file and the expected postconditions. Never fill Drizzle history with inferred dates. Require a refreshed reviewed contract for future migrations.

Check required public catalog definitions, trigger enabled state, index validity and readiness, and validated constraints against reviewed contracts. Account for approved equivalent or superseded definitions explicitly. Fail on an incomplete check. Preserve additional production objects. Include data-effect checks where schema cannot prove completion.

Rehearse on a disposable PostgreSQL 16 database against the recorded missing objects. Test rollback, repeat application, negative cases and record-level evidence. Separate independent review of the combined commit and live read-only preflight must precede any production repair. Apply only approved operations within bounded transactions. Never replay the historical journal wholesale or change provider settings. Keep unresolved data or restore concerns as release blockers.
