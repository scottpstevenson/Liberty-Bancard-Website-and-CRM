# Liberty production migrations on Replit Publish

The locked build checks the reviewed journal and reads the production database using the restricted reader. It accepts only the exact adopted baseline or a complete, verified prefix of the new migrations. The production process applies outstanding additive changes transactionally before serving traffic. The final startup and drift checks require the exact final state.

Keep automatic development schema promotion disabled. Preserve the 478-file source baseline, adoption proofs and complete original ledger. Reject arbitrary SQL, unreviewed changes, unexpected targets, missing guards and changed HighLevel queues. The migration step has no external provider calls. Do not change consent or export settings.

## Preparing a change

Use the Replit development shell before changing the development schema. Create a JSON draft with a unique tag, a strictly increasing journal timestamp, an independent review reference and operations. A minimal example follows. Replace the example values with the actual migration and review.

```json
{
  "tag": "0484_example",
  "when": 1800400330093,
  "review": "Example only, replace with reviewer and review reference",
  "operations": [
    {"kind":"table","table":"example_log","columns":[{"name":"id","type":"uuid"},{"name":"updated_at","type":"timestamptz"}]},
    {"kind":"timestamp","table":"example_log","column":"updated_at","name":"example_touch"},
    {"kind":"column","table":"example_log","column":{"name":"label","type":"text"}},
    {"kind":"index","table":"example_log","name":"example_label_idx","columns":["label"]}
  ]
}
```

Run `node_modules/.bin/tsx scripts/db-reconcile/prepare-publish.ts draft.json > /tmp/liberty-review.json`. The tool verifies the development cluster and previous schema, rehearses the generated SQL and always rolls it back. Inspect the output. Write the decoded SQL string byte-for-byte, including the final newline, to the tagged migration file. Append the entry to the journal and the step to the server production migration manifest. Update the application schema, test against a disposable database, review the generated diff and commit the SQL, journal and manifest together. The first column of a new table is its primary key. Added columns are nullable. Only ordinary btree indexes and the fixed timestamp function and trigger on newly created tables are supported. Arbitrary SQL, backfills, drops, type changes, large or concurrent index builds and other procedural changes require separate review and a deliberate extension of the release contract.

Production trusts the synced Git main revision and its review process. A review field records the reference. It cannot independently authenticate a reviewer. The release build checks the files against the local origin/main tracking ref, so sync that ref and merge it into the workspace before publishing. Preserve Replit's own evidence commits. The reader accepts only a matching complete prefix. The writer requires the production artifact identity, verified TLS endpoint and project, branch and database pins. No new secrets are needed for the current connection. Never pass a production URL to the preparation tool.

## Failure and retry

On startup the runner waits up to 35 seconds for another publisher and applies a 3-second lock timeout and 12-second statement timeout afterward. A 30-second elapsed-time check covers the protected phase between statements and before commit. This is for short additive changes only. Failure before commit rolls back the batch and prevents startup. Sequence values can have gaps. An interrupted commit may have succeeded. Inspect the read-only preflight and retry the same reviewed artifact. Never edit history or disable the HighLevel guard to retry. After commit the final guard runs before workers and every 15 minutes thereafter. A later application failure does not undo committed schema changes. Keep old application versions compatible with all additions.

For regression checks, run the migration integrity script, the publish configuration test, and the dedicated publish test with TEST_DATABASE_URL pointing at a fresh loopback clone of the canonical release fixture named liberty_publish_<unique>_test. That test commits synthetic data in its disposable clone. It has no production connection or external provider calls.
