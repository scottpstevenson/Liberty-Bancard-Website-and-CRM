# Liberty Bancard CRM review

Local build `23b4114fe8d44c2124ec53f281f2d3365c7a2b84` on December 23, 2026. No publication, production migration, email, campaign release, or live provider write was performed.

| Source | Reviewed | Passed locally | Open |
| --- | ---: | ---: | ---: |
| Workbook | 56 | 55 | 1 |
| Word review | 12 | 12 | 0 |
| Combined | 68 | 67 | 1 |

The [finding register](findings.csv) identifies evidence, the remaining work and any external verification separately for each item. A local pass covers the criterion and scope shown. Counts exclude the [17 cross-feature scenarios](acceptance.csv), with 17 passed locally.

## Original requirement changed by the approved scope

LB-UX-38

The original Delete to Trash requirement in LB-UX-38 differs from Matt’s selected local archive and restore policy. The company and location controls retain related records, check dependencies, and allow restoration. Permanent deletion is disabled.

For LB-UX-32, the guide implementation and keyboard checks are complete. A human content owner has yet to approve the material, and a new employee has yet to perform the training walkthrough. These are external acceptance steps.

The independent reviewer recorded 84 of 85 original criteria satisfied locally. This includes 67 of 68 findings and 17 of 17 cross-feature scenarios. Applying the requested scope to the one exception accounts for all 85 implementation criteria. The local gate still reports the original #38 exception.

## Walkthrough

The [local check record](local-checks.txt) lists the exercised browser routes, viewports and focused checks. The gallery uses synthetic identities and messages, with provider calls disabled. A disconnected banner in these screenshots describes the local fixture. Navigation coverage alone does not prove every action behind each destination. Device sizes were emulated in Chromium. No physical handset or screen reader was used.

## Decisions kept in this build

- Keep the 13 Liberty workspaces, including separate Partners and Service.
- Restrict rep access to their own records unless explicitly shared. Check access again on reopen, revocation and download.
- Keep archive and restore local. Disable permanent deletion and avoid deleting GoHighLevel opportunities.
- Keep department queues inside Liberty. Scott is the sole staff intake email recipient.
- Hold external campaign release. Audience eligibility and content review alone never authorize sending.

## Release reconciliation

The reference base is `4752e89a47029cb3cf02f9edd0c0aaf4fbc58258`. All five worker branches are included in the integration history. The separate matching and Search site branch at `71414a20e2277e6a8b203d7d2eb7b7d85d182d73` applied cleanly in a Git merge-tree check. It is separate from this build and these screenshots. Preserve the People relationship evidence, inquiry tracking and both landing pages during release integration. Do not merge the obsolete evidence branch.

The new migrations were applied locally, then independently rehearsed inside a transaction against a disposable baseline. The before and after schema dumps matched following rollback. That does not establish post-commit recovery after later edits. Two historical duplicate timestamps remain in journal entries 0020 and 0024–0025.
