# PR 17 local review, December 23

The earlier 68/68 claim is withdrawn. The supplied code review counted 19 complete, 43 partial and 6 unverifiable. Independent acceptance applied the original criteria to every finding, including evidence about permissions, real workflows and usability.

| Reviewed set | Passed | Partly | Unverified | Changed by decision |
| --- | ---: | ---: | ---: | ---: |
| 56 UX and 12 Word items | 3 | 57 | 6 | 2 |
| 17 acceptance scenarios | 4 | 13 | 0 | 0 |

The independent checkpoint covered application revision `6e97d300` and recorded its exact execution sources in [the review](../pr17-independent-local-review.md). LB-UX-04, LB-UX-49 and DOC-11 passed. AC01, AC04, AC14 and AC15 passed. Read [each finding](findings.json) and [each scenario](acceptance.json) for the evidence and remaining work. A missing verification does not by itself establish a defect. Later corrections are marked as follow-ups and have not been counted as independently passed.

The two confirmed gaps at that checkpoint have subsequent fixes. Company directory lifecycle and communication last touch landed in `3b45cb24`. Profile title and lead source now appear in history in `da065a20` and the independent HTTP regression passed. The independent date-filter check also passed. Commission split requests now require another administrator. Matt approved the blocked-record list, with no production change. Recovery timing and proposed response targets remain open.

LB-UX-56 and DOC-08 remain changed by decision. The CRM has 13 workspaces. Scott alone receives staff intake mail, with department queues in the CRM. Rep access remains private by default. Archive and restore are local. No automatic purge, production migration, external delivery or publication was authorized by this review.

The unsharded local static replay of `3300ba6b` returned 87 passes and 22 failures. A continuing run started at `55dda815` returned 109 passes, with further edits during that run. The release evidence must identify its exact snapshot separately. Do not infer permission to release from a test run.

At 259981da, the built walkthrough passed five roles, 82 tools and 104 workspace widths and destinations. The separate desktop and phone Trash checks used synthetic data only. All 109 static suites passed locally and on GitHub. The subsequent dependency audit blocked GitHub integration jobs. Local database checks identified a skipped site chat during concurrent arrivals, corrected in d051cf07. The replay advanced past that case and exposed a separate unassigned-owner expectation. See the draft for the final revision's results. These runs do not regrade the independent acceptance review.
