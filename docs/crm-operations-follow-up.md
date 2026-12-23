# CRM operations follow-up

Base: fast-forwarded `codex/crm-operations` from `9ed19d3` to integration `1e56e27`. Portal/recovery adoption committed as `aa4fdea`. Follow-up report-boundary and validation changes follow that commit.

## Portal adoption: LB-UX-28 and LB-UX-29

- Merchant Portal now renders its milestone on the landing page with checklist, document and support navigation. Without a reviewed milestone, a next step is explicitly based on recorded account status. Equipment, tracking and the named contact remain staff-reviewed fields.
- Staff Service rows offer Merchant milestone editing against the unique linked merchant profile. Updates use the existing actor/account fence and optimistic milestone version; they send nothing.
- Portal conversations reference up to five existing approved merchant documents. The list and reply handlers apply the same category/scope/status policy as the existing document routes. File opens use the existing access-token/serve endpoints; both copied-user and withdrawn-permission requests are denied. Internal notes/files and another merchant's files are excluded. No new upload, storage or provider lane was added.
- Native PartnerOrgDashboard now opens the organization workspace instead of the legacy modeled-earnings dashboard. It retains existing proposal/team workflows. Counts come from production-scoped rows; commission terms are shown separately from unavailable reconciled earnings.
- Linked partner-contact/application summaries are private by default. Staff must explicitly share them, can revoke with a version check, and cannot silently change an existing association by replaying the create request. Only safe summary fields are projected; review answers/notes and document access are not granted.
- Organization sessions are checked against current membership/version. Workspace refresh/focus polling clears the partner view when access changes. Legacy partner contact/deal readers now apply the same production/test exclusion.

## Recovery preview and confirmation

- Archive/Trash Restore uses RecoveryActions' frozen preview directly; the independent legacy preview was removed.
- Preview now reports duplicate-email restore blocks that confirmation already enforced. Duplicate membership and owner state participate in the frozen graph fingerprint.
- Deal enrollment/document dependencies are included. Both deal and contact archive/Trash pause their active local enrollments, and restore never resumes them.
- Legacy restoration clears obsolete Archive/Trash metadata, preventing a later archive from inheriting an old Trash marker.
- Unsupported all-matching filters and mixed explicit-ID/all-matching requests are rejected instead of silently widening a population. Selected-ID callers remain supported. The coordinator owns Contacts/Pipeline wiring.
- Recovery controls discard a preview if caller selection/filter changes while a preview request is pending. Commands still retain the same retry ID after response uncertainty.

## Account and reports refinements

Document contact authorization now reads only the ownership/profile fields it needs, rather than invoking unrelated vertical classification joins. Ambiguous multiple merchant profiles are denied.

Movement report dates use America/New_York calendar midnight and handle 23/25-hour days. ISO comparisons use instants rather than lexical precision. A permission-checked coverage endpoint and Since capture began control allow a useful first-day report without claiming pre-capture history. Timed report delivery remains off.

## Targeted checks

- `node_modules/.bin/tsx scripts/test-crm-operations-local.ts`: passed in a fresh disposable PostgreSQL cluster with production handlers/commands and fixture authentication identities. Checks cover file scope/copy/revocation, partner summary sharing/revocation and organization separation, frozen recovery conflicts and restoration, exact financial revisions, attribution, report exports and account handoff rollback. Zero external fetch calls.
- `node_modules/.bin/tsx scripts/test-crm-portal-presentation.tsx`: passed merchant/partner render assertions and ET/DST/ISO precision/period-edge assertions.
- TypeScript transpilation of changed modules plus six targeted browser entrypoint bundles in memory: passed syntax checks. This is not a whole-project typecheck.
- `git diff --check`: passed.

The deliberate audit-failure rollback assertion emits its expected database error log. The local harness also emits a pg driver deprecation warning; neither changes the passing assertions.

## Integration and remaining review

Registration already exists in `server/routes/crm-operations.ts`; do not register the extension twice. Add migrations **0436**, **0437** and **0438** to the integration-owned migration journal and apply them in order in the isolated QA target before the new UI/handlers. No shared schema, package files, App routes or journal were edited in this pass.

Browser screenshots, responsive/keyboard review, real account sign-in and complete migration rehearsal remain with integration QA. No Vite build, whole-repository tsc, full suite, publication, external sends or live data/provider writes were run. The native partner legacy dashboard endpoint remains for existing consumers; the adopted landing page uses the safe workspace projection and does not label modeled values as earnings.
