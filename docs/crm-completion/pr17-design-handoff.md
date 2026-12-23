# PR17 design integration evidence

These are bounded local results, not production or final built-candidate acceptance. Provider effects remained blocked. No screenshots or runtime logs are included.

## Responsive header regression

Commit `f1b350af` explicitly hides the closed New menu content and earlier phone breadcrumb segments. Before this change, the unchanged Phase 7 header-rectangle check found three intersecting pairs at both 320 and 390 pixels. The source-App HTTP/browser fixture then passed at 320, 390, 768, 1023, 1024 and 1280 pixels in both themes: zero overlapping header pairs, zero document overflow and zero provider calls. Earlier breadcrumb destinations remain available through workspace navigation; the current breadcrumb remains visible.

## Dark contrast

The current Source Prospects app measured 14–15 distinct text styles at each width, with minimum ratios 4.84 light and 5.71 dark. All met the existing normal/large-text thresholds. The reported earlier-build contrast failure was not reproduced on this source. No palette change or reduced contrast threshold was introduced. This is computed-style coverage of this page, not an application-wide accessibility verdict.

## Breakpoint continuity and reporting tabs

The responsive employee record remains visible at the same contact/area/section URL when narrowed and widened. Phase 6 previously required the retired mobile-choice screen and automatic employee redirection into the separate mobile application. Its continuity section now requires the responsive record and preserved context without a saved desktop preference. Other authorization and legacy-mobile scenarios are retained.

Phase 7 now requires all five named Sales and Growth tabs, including Opportunity movement. Its original header and tab overlap checks remain intact. The original compiled-candidate suites still require the coordinator's combined build and run.

## Earlier assigned work and limits

| Item | Local implementation / proof | Remaining limit |
| --- | --- | --- |
| 2 | `67290cfd`, `e3d9d502`: route census, navigation content, C4 census, real HTTP/private-agent Trash access checks | Coordinator owns CSV format conversion and combined counts after integration. |
| 8 / G / LB56 | `183f5840`, `238b0f96`: built-only fixture runner, strict failed-read capture guard, all-area/five-role modes | Final combined built-app recaptures not executed here. LB56 and DOC08 remain **Changed by decision** for the approved thirteen workspaces. |
| 14 | `ec145f06`: search stays open through elapsed time/window focus, refreshes on reopen; mounted behavior proof | Final built walkthrough remains outstanding. |
| 15 | `d18c59d3`, `137249c5`, `04df3d64`, `b629efb0`: Finance route, legacy redirect, query-preserving exception/payout links, one local tab row | Mounted legacy exception drill-through shows the exact synthetic TEST-UNMATCHED line; final combined browser run remains outstanding. |
| 16 | `6e0c0794`: specified dashboard anchors use client navigation; modified-click behavior retained | No claim that every historic raw dashboard anchor was audited. |
| 29–30 | `5b34bae1`, `238b0f96`, `5990a4eb`: wrapping Pipeline actions, compact switches with enlarged hit regions, phone Sales layout | Native geometry checks cover requested widths; final built phone recaptures remain outstanding. |
| 31 / LB43 | `4ea8b430`: reusable StaffTable cards, sticky headers/actions, row menu; adopted by selected staff tables | **Partly:** not every main table has been migrated or verified. |
| 33 / LB32 | `9eecb652`: plain staff wording and named guide maintainer | No staff timing, employee approval, or externally dependent training acceptance claimed. |
| 34 | `6d572591`: readable retry state and admin-only diagnostic disclosure; mounted role checks | **Partly:** direct error displays outside the changed shared components remain unaudited. |
| 35 | `4eb4c57e`, `b629efb0`, `5990a4eb`: grouped Sales tools, More state/icon, desktop record sections, heading/tab ownership | Supplied thirteen-area phone captures reviewed; current combined built recaptures remain outstanding. |
| 38 UI | `d528cbf7`: factual report figures and opportunity population labels | Company-versus-opportunity backend reconciliation belongs to Operations. |
| 39 | `2cb5e866`: executable actual summary formatter test handles the existing nested synthetic stored shape | **Partly:** exact reported bad stored record/build not reproduced; still needs data-specific recapture. |
| 40 | `626d75b4`: URL-synchronized portal tabs and authenticated partner chrome; mounted Partner Portal proof | Current phone recaptures for all three portal variants remain outstanding. |
| 41 | `91b96ca4`, `2cb5e866`, `b765dc24`: persistent assistant, distinct icons, form field errors, staff table, business timestamps/day-hour ages, single proposal generated time | Banner placement and all legacy forms have not received exhaustive coverage. |
| F | `7b710812`: slim browser route facts with bundle/parity checks; unused navigation modules/dead selectors removed | Coordinator owns historic tracked QA artifact cleanup. |

No external staff timing, human approval, real-phone, screen-reader, production, or full-suite completion is implied by these checks.
