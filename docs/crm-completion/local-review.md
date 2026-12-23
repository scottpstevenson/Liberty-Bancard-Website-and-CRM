# Liberty Bancard CRM review

Local build `bbd81f90e6d87c9cbac7ad6acd192149d0b1f684` on December 23, 2026. No publication, production migration, email, campaign release, or live provider write was performed.

| Source | Reviewed | Passed locally | Open |
| --- | ---: | ---: | ---: |
| Workbook | 56 | 56 | 0 |
| Word review | 12 | 12 | 0 |
| Combined | 68 | 68 | 0 |

The [finding register](findings.csv) identifies evidence, the remaining work and any external verification separately for each item. A local pass covers the criterion and scope shown. Counts exclude the [17 cross-feature scenarios](acceptance.csv), with 17 passed locally.

## Deletion and retention

Eligible contacts, deals, companies, locations, tasks, tickets, RFIs, closed requests and local campaign and sequence drafts use recoverable Trash. Record permissions and dependency checks apply. Submitted originals, documents, ledger history and linked records stay intact. Restoring records does not restart stopped outreach. There is no permanent purge or remote deletion.

For LB-UX-32, the guide implementation and keyboard checks are complete. A human content owner has yet to approve the material, and a new employee has yet to perform the training walkthrough. These are external acceptance steps.

The independent reviewer recorded 85 of 85 criteria satisfied locally, including 68 findings and 17 cross-feature scenarios.

## Walkthrough

The [local check record](local-checks.txt) lists the exercised browser routes, viewports and focused checks. The gallery uses synthetic identities and messages, with provider calls disabled. A disconnected banner in these screenshots describes the local fixture. Navigation coverage alone does not prove every action behind each destination. Device sizes were emulated in Chromium. No physical handset or screen reader was used.

## Decisions kept in this build

- Keep the 13 Liberty workspaces, including separate Partners and Service.
- Restrict rep access to their own records unless explicitly shared. Check access again on reopen, revocation and download.
- Keep Trash, archive and restore local. Disable permanent deletion and avoid deleting GoHighLevel opportunities.
- Keep department queues inside Liberty. Scott is the sole staff intake email recipient.
- Hold external campaign release. Audience eligibility and content review alone never authorize sending.

## Release reconciliation

The reference base is `4752e89a47029cb3cf02f9edd0c0aaf4fbc58258`. All five worker branches are included in the integration history. The separate matching and Search site branch at `71414a20e2277e6a8b203d7d2eb7b7d85d182d73` applied cleanly in a Git merge-tree check. It is separate from this build and these screenshots. Preserve the People relationship evidence, inquiry tracking and both landing pages during release integration. Do not merge the obsolete evidence branch.

The new migrations were applied locally, then independently rehearsed inside a transaction against a disposable baseline. The before and after schema dumps matched following rollback. That does not establish post-commit recovery after later edits. Two historical duplicate timestamps remain in journal entries 0020 and 0024–0025.
