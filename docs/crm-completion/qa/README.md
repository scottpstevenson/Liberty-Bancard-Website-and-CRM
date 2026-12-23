# Final independent CRM review: reversible Trash scope

Reviewed application **bbd81f90e6d87c9cbac7ad6acd192149d0b1f684**. All **68 findings +17 AC scenarios** are individually adjudicated in `independent-review.csv` and `adjudication.json`: **85 local PASS, 0 PARTIAL, 0 PENDING**. All17 AC scenarios pass locally. No material local implementation blocker remains in this reviewed scope.

The earlier LB-UX-38 Archive/Restore-only exception is **superseded**, not carried as an active waiver. Distinct eligible local Delete to Trash and prior-state restoration now pass. The subsequently identified active CompanyDirectory missing-actions gap was fixed and independently exercised. `continued27/acceptance-exceptions.json` retains the historical distinction. **LB-UX-32 human content-owner/new-staff signoff remains external and unperformed.** Production dependencies/history/live behavior, rollout and final coordinator build/typecheck ownership remain separate; these local passes do not fabricate those approvals.

## Executed evidence and snapshot boundaries

- **11 regression groups PASS atbbd81f9**: real private scope/delegation/revocation, request links, department reads, SDK capability scope, concurrent company edit, ownership review, exact money/identity, finance correction, scoped report and provider-deny checks.
- **24 expanded Trash server groups PASS**: Contact/Deal6 and Work5 at3e5ddd9; Request/Master5 most recently atd56be23; Draft8 atbbd81f9. Inspected unchanged authorities carry forward with exact source-blob comparison in `expanded-trash/final-source-equivalence.json`. The final draft run includes the changed0445 migration, cancellation and Content workspace exclusion. Fresh candidate migration registries run0443–0446; the older private-schema fallback adds none on current candidates.
- **11 connected component checks PASS**: independently authored CompanyDirectory5 atd56be23 and inspected owner DraftPanel6 independently re-executed atbbd81f9. Actual components, DOM events, registered local HTTP, persisted sessions/CSRF and database are connected; command results are not mocked. This is JSDOM component evidence, not personal Chrome visual execution. The only subsequent shared-editor source change from the Company run adds a Cancel testid.
- Contacts/Deals distinguish Archive/Trash, freeze exact matching IDs and exclude late matches, preserve linked targets and leave enrollment paused on restore. Request Trash protects open/privacy receipts and retains original submissions/tasks/links. Company/Location returns to prior Active/Archived state, preserves original master/financial rows, and refuses named open dependencies. Task/Ticket/RFI preserves native identity/status/owner/deadline/response/comments with current rights, child-write guards, stale atomicity, no cascade and parent-first recovery.
- Draft Trash retains original rows/step undo, clears approval, cancels queue work, expires previews and holds old schedules without resumption. Protected sent/pinned/provider-linked work is ineligible. Content workspace excludes Trash. Step removal relocates the complete row into retained undo before removing it from the executable list; restore preserves ID/body/order and approval remains invalid. No permanent purge or remote deletion is exercised.
- Coordinator native-keyboard built-source Company/Contact/Pipeline journeys pass at1440/375, including edit, Cancel/no mutation, named Trash preview and same-ID recovery. Actual source/assertions/results and a settled375 Company capture were independently inspected. The initial transient capture was replaced after checking all four dialog edges and a350ms settle; final dialog and controls are visible. Frozen reviewed artifacts are under `expanded-trash/reviewed-browser/company-bbd81f9/`. This remains owner-executed browser evidence.

Earlier independent eight-checkpoint Operations, Sales/Marketing/Finance/Executive/analyst journeys, records105/master48, frozen bulk32, six extra probes, SDK, recovery and qualified-cold evidence remain preserved with original execution/ownership boundaries. The historical archive-only report is `expanded-trash/archive-only-review.md`; it is not the current scope decision. Unchanged criteria carry forward individually after delta review, not a claim that every historical fixture was rerun.

`final-summary.json` holds counts. All original27 rows remain in continued27/open27.csv/json. Current manifests hash outputs and distinguish personal execution from reviewed owner artifacts. Earlier setup/response-shape failures and resource-constrained startup are retained explicitly. Fresh corrected runs pass; no product defect is attributed to those harness attempts. Current fixtures close their task-owned resources. No live providers, production data, shared dependencies, full suites, publishing or pushing were used.

## Reproduce targeted checks

```sh
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --contact-trash
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --request-master
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --work-trash
node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --draft-trash
python3 scripts/qa/write-crm-review.py
```

The serializer requires passing current-source regression evidence and never infers acceptance from source tokens. Coordinator retains final integrated build, browser matrix, typecheck and rollout ownership. No permanent purge, live deletion or matching71414a20 change is authorized or performed by this QA work.
