# PR 17 correction register

These are dispositions for individual changes. The [68 original findings](findings.json) and [17 acceptance scenarios](acceptance.json) have broader criteria. Only the independent review marks findings Passed. All execution here used isolated fixtures. No production, external delivery or merge is authorized.

## Merge blockers

1. Done — all 22 causes are [documented](static-review.md). Local and GitHub static runs reached 109/109 at 259981da. GitHub static job 159076991726 passed the full audit at b5cfb4e5 after the parser and lock changes. No high or critical findings remained. `db5c0118`, `b6147ab0`, `fb866b9c`
2. Done — recruitment, counts, Trash, Shared and role navigation agree. Agent Trash has an owner-scope HTTP check. `67290cfd`, `e3d9d502`
3. Partly done — resumable committed phases, delayed validation, concurrent index recovery, short lock retries and batched baseline passed at 100,000 events and 100,000 deals. The isolation rehearsal recorded 409 writes, 409 reads, two lock retries at 67 and 64 ms and zero remaining waiters. Production data and locks were not sampled. `037c2fc8`, `f4f444e5`
4. Done — narrowed child triggers use compatible key-share locks. Trash holds the exclusive parent lock. Concurrent PostgreSQL checks cover both directions. `8f2e9273`
5. Done — conflicting and unsupported receipts enter review. Receipt writes no longer update account freshness in the hot trigger. `8ce0a722`
6. Done — contact updates require the loaded version and assigned rep, multi-step errors are surfaced, profile edits share a contract and field history. `c1b4d950`, `ab02d275`, `da065a20`
7. Partly done — Inbox reads stored messages. At 100,000 synthetic leads, four concurrent outreach reads shared one scan and completed in 2,559 ms cold, then 68 and 157 ms. Lead Ops batches took 626, 53 and 94 ms. Production latency remains unmeasured. `41c456d0`, `f5cc4d19`, `5a426c92`
8. Done — the isolated walkthrough lacked Portfolio and Knowledge readers. Registered those and other missing routes. Capture guards now reject visible errors and unsettled pages. The 259981da walkthrough passed 82 tools, five roles and 104 workspace captures. `247a9484`, `6e97d300`, `3594bcaa`

## Bugs

9. Done — normalized, indexed owner comparisons with unassigned-record exclusion. `bbdb963e`, `e1056508`, `c2473de6`, `d07118d7`
10. Partly done — SLA and maintenance writes exclude deleted items, and task reassignment enforces authority. Every exceptional bulk writer has not been independently exercised. `c86b39b5`, `13b2cbcb`
11. Done — wizard contact cleanup archives and retains communications. `69e7bf62`
12. Done — private counts are rechecked after reassignment. The processing filter uses exact indexed day keys and avoids rejoining the full population. See the [synthetic results](local-review.md). `4bfea2db`, `49eb7162`, `5a426c92`
13. Done — shared fallback and caller cancellation across nine readers, with missing-API coverage. `9ec8c526`
14. Done — search stays open on focus and through the old timeout, and refreshes on reopen. `ec145f06`
15. Done — dedicated Finance route, legacy redirect, return to Reports and preserved drill-through context. `d18c59d3`, `137249c5`
16. Done — converted 57 further internal links in 30 files. The TSX inventory covered 641 files. The five remaining literal dashboard anchors preserve three new windows, one fragment jump and the mobile sign-in boundary. `6aa36b69`
17. Done — retained results and action focus using the query cache without interval polling. `59b187ef`
18. Done — scoped all-channel badge and matching drill-through, with a distinct unknown state. `2ff6b283`, `65dbd60f`
19. Done — stored queries apply visibility, requested filters and search before cursor pagination. A new reply no longer skips a site session on the next page. `d051cf07`, `41c456d0`, `6221e74a`
20. Done — reversible local partner archive with audited impact preview. `259782ff`
21. Done — remove the unsupported agent delete and expose Deactivate. User deletion is separate. `f3b754e7`
22. Done — handoff moves current stewardship while preserving creation history. `8b7076a4`
23. Done — empty CRM sequences no longer require a GHL identifier. `fbd6c184`
24. Done — eligible staff-test follow-up tasks open before operation readiness, with normal role restrictions. `5dda9a50`
25. Done — missing MCP scopes grant nothing. Reads require explicit scope and current record access. `b3d886d2`, `4dd4e718`
26. Done — live chat failures are distinct from a successful empty result. `432968c2`
27. Done — bounded movement and Trash reads, capped readiness concurrency and batched review transactions with savepoints. `5bf4575c`, `b11db13d`, `92aa7e10`

## Permanent deletion

28. Partly done — gated administrator action from Trash, name confirmation, blocked links, holds, provider warning, minimal audit, handoff and user scrubbing. Matt approved protected categories. Synthetic deletion succeeded on desktop and phone. All three previously unclassified paths retain original evidence during merges. Legacy link coverage and the proposed recovery period remain open. Production unchanged. Linked task retries preserve the provider identifier (`e21dda9a`). `4b081e33`, `e556d521`, `1040248e`, `36f665b0`

## Screens

29. Done — wrapped Pipeline controls and checked responsive geometry. `5b34bae1`, `f1b350af`
30. Done — compact switch and checkbox visuals with separate touch targets. `5b34bae1`
31. Partly done — reusable phone cards, row menus and sticky controls. Some main tables still use local implementations. `4ea8b430`
32. Partly done — named owners and selectors in the reviewed surfaces. A complete display-name audit across every fallback remains open. `9603dc48`
33. Partly done — plain-language staff copy and diagnostic restrictions, including the runtime sending fallback. The complete wording inventory still needs review. `9eecb652`, `6d572591`, `d253d8c3`
34. Partly done — friendly load failures with retry on reviewed surfaces. Full fault injection for every source remains open. `6d572591`, `6221e74a`
35. Partly done — grouped Sales tools, phone More, desktop contact sections and corrected heading hierarchy. Full title and tab parity remains open. `4eb4c57e`, `b629efb0`
36. Done — read-only retained contacts, actor, date, search, destructive confirmation, task messaging and retained company links. Built Trash checks covered 375 and 1440 pixels. `1e9af99b`, `45b9b5c1`, `15929cb5`
37. Done — one company editor and accountable header with lifecycle and next step. Directory now shows scoped touch history. `8cfaff45`, `3b45cb24`
38. Partly done — removed small-sample verdicts, corrected opportunity labels and reproduced the zero-count mismatch in a synthetic company. Exact original screenshot identity remains unverified. `d528cbf7`, `3b45cb24`
39. Partly done — nested synthetic data flattens correctly. The reported literal object string was not reproduced from the original stored value. `2cb5e866`
40. Done — synchronized portal tabs and authenticated partner chrome. Captured merchant and partner phone sessions at 259981da. `626d75b4`
41. Partly done — phone controls, assistant, account forms, timestamps and staff presentation improved. Full form, banner and date consistency remains unverified. `91b96ca4`, `2cb5e866`, `5990a4eb`, `b765dc24`

## Cross-cutting work

- E, partly done — see the linked [findings](findings.json), [records](../pr17-records-corrections.md), [communications](../communications/pr17-corrections.md), [design](pr17-design-handoff.md) and [independent follow-up](../pr17-independent-followups.md). Large reviews process up to 1,000 records in resumable batches. Search previews include owners and actions (`3a0ebd60`). Sharing remains explicit and the split approver must be a different administrator. `def65b72`, `1d61daaa`, `a9a6bd84`, `95e3b9f4`
- F, partly done — removed generated artifacts and local paths, converted tracked tables to JSON, moved mail fixtures into tests and split the browser route list. Remaining style and legacy branch inventory is incomplete. `242cdc6c`, `713f8e9b`, `7b710812`
- G, partly done — isolated build, test outputs and uniquely named captures are kept outside Git. The final run is reported on the draft against its exact revision. `247a9484`, `54eeca1c`, `fa34690a`
- H, reserved for Matt — no production reads of task 7141, Eleve Nails deals 2617, 2611 or 2619, or case-mismatched owners. The proposed response targets and 30-day recovery period await approval. The protected list was approved on December 23. `36f665b0`
