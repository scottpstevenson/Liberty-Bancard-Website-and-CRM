# Independent current Contact and Deal recovery

Source `3e5ddd910310e7e7cff79c66547ac246b89c4839`. Command `node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --contact-trash` passes six groups, migration/test child exit 0, zero external/remote-delete attempts. Actual registered CRM/recovery routes behind persisted sessions, CSRF, object guard and intent actor/version headers; fresh full-chain PostgreSQL/Redis, no live services.

TR01 role/CSRF denial; TR02 separate Archive and Trash inventories and exact-ID replay-safe restore; TR03 Contact Trash retains complete linked Deal/Task rows, never deletes their targets, restores exact identity; TR04 manager Deal Trash/admin restore preserves paused enrollment, never automatically resumes, authoritative state labels show Trash; TR05 management-only state labels plus actual server frozen all-matching Contact selection excludes a later matching row; TR06 zero provider effects.

Original `baseline/` results remain historical, including unsupported-kind observations superseded by new dedicated Work/Master services. Current tests do not repeat those obsolete acceptance expectations. This execution is runtime HTTP proof; inspected owner browser evidence is separately bounded by its documented partial/full-shell limits.
