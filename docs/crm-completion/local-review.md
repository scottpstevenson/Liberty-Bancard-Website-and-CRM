# PR 17 local review, December 23

The earlier 68/68 claim is withdrawn. The supplied code review counted 19 complete, 43 partial and 6 unverifiable. Independent acceptance applied the original criteria to every finding, including evidence about permissions, real workflows and usability.

| Reviewed set | Passed | Partly | Unverified | Changed by decision |
| --- | ---: | ---: | ---: | ---: |
| 56 UX and 12 Word items | 5 | 55 | 6 | 2 |
| 17 acceptance scenarios | 17 | 0 | 0 | 0 |

## Follow-up evidence

The independent AC17 review at `72d092f4` confirmed all five role journeys and 25 department-access responses. The local walkthrough covered 13 workspaces, 82 tools and 104 responsive views. The 17 scenario passes span multiple revisions and do not establish that all 68 broader requirements were met.

The independent review through `7770c93b` closed LB-UX-08 with the migration interruption, reconciliation and rollback test and LB-UX-15 with exact attempt, reply and late bounce totals. See [the scenario records](acceptance.json) for the narrower claims. The two-tab test used a seeded synthetic acceptance and proved no repeated request. It sent no live mail.

All three contact relationships retain the original references during a merge. They cover native communication links, communication upkeep receipts and finance reviews. The revoked-mailbox regression now checks detail, counts, search, task creation and replay. Synthetic tests also covered signed attachment URLs, changed report permissions at scheduled execution and download, overlapping deactivation and archive, and conflicting restore.

The earlier aggregate of 301 of 325 suites at `192c4e2e` describes only that revision. At `b5cfb4e5`, all 109 local static checks passed. The [hosted static check](https://github.com/scottpstevenson/Liberty-Bancard-Website-and-CRM/actions/runs/51479607646) also passed at `237c295e`. Follow-up tests on individual revisions do not certify the final published build.

The expanded editor walkthrough recorded trusted touch at 320 px and a 560 px dialog in a 720 px CSS viewport at native 200% Chrome zoom. All five entry paths preserved the draft on dismissed cancellation, saved once and returned to the originating context. The test inspected live-region markup. It did not evaluate speech output with assistive technology.

With 10,000 deals and 300,000 daily rows, a filtered Pipeline read previously timed out after 30.6 seconds. The revised query returned 5,000 matching deals with a 7.37 second first page and 169 and 95 ms subsequent pages. Rep counts now reflect reassignment immediately. Mixed-case handoff, blank identities and conflicting aliases were exercised separately. Measurements are local and synthetic.

## Earlier review

The independent checkpoint covered application revision `6e97d300` and recorded its exact execution sources in [the review](../pr17-independent-local-review.md). LB-UX-04, LB-UX-49 and DOC-11 passed. AC01, AC04, AC14 and AC15 passed. Read [each finding](findings.json) and [each scenario](acceptance.json) for the evidence and remaining work. A missing verification does not by itself establish a defect. Later corrections are marked as follow-ups and have not been counted as independently passed.

The two confirmed gaps at that checkpoint have subsequent fixes. Company directory lifecycle and communication last touch landed in `3b45cb24`. Profile title and lead source now appear in history in `da065a20` and the independent HTTP regression passed. The independent date-filter check also passed. Commission split requests now require another administrator. Matt approved the blocked-record list, with no production change. Recovery timing and proposed response targets remain open.

LB-UX-56 and DOC-08 remain changed by decision. The CRM has 13 workspaces. Scott alone receives staff intake mail, with department queues in the CRM. Rep access remains private by default. Archive and restore are local. No automatic purge, production migration, external delivery or publication was authorized by this review.

The unsharded local static replay of `3300ba6b` returned 87 passes and 22 failures. A continuing run started at `55dda815` returned 109 passes, with further edits during that run. The release evidence must identify its exact snapshot separately. Do not infer permission to release from a test run.

At 259981da, the built walkthrough passed five roles, 82 tools and 104 workspace widths and destinations. The separate desktop and phone Trash checks used synthetic data only. All 109 static suites passed locally and on GitHub. The subsequent dependency audit blocked GitHub integration jobs. Local database checks identified a skipped site chat during concurrent arrivals, corrected in d051cf07. The replay advanced past that case and exposed a separate unassigned-owner expectation. See the draft for the final revision's results. These runs do not regrade the independent acceptance review.
