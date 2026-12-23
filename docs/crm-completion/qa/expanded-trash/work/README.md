# Independent Work Trash review

Reviewed combined application `3464205`, preserved in QA merge `c200583114be40bd8f27cc11ced90bd72ebbacc3` with the independent probe. All five actual HTTP/DB groups pass; migration and child exit zero. The migration registry now contains 0443–0446; the private-schema fallback in the QA runner detected the registered schema and added no migrations. No application or registration edits by QA.

Reproduce: `node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --work-trash`.

Real persisted staff/nonstaff sessions, CSRF, global object guard and registered production Work/CRM handlers run against a fresh full-chain PostgreSQL/Redis fixture. Provider deny is applied before application imports. No browser mocks prove command acceptance here.

- **WT-task/ticket/rfi:** manager Trash, current owning agent restore, unrelated agent blocked and hidden from recovery inventory, merchant/affiliate/partner role denial, CSRF and actor-binding denial. Replayed command returns a retained receipt. Same native Task ID, recorded status, assignee, deadline, response and source fields survive. Default/exact reads exclude Trash. Direct source UPDATE/DELETE and Ticket comment/RFI review writes are fenced. Current owner changes hide inventory before restoration.
- **WT-LINKS-BULK:** linked Task blocks case Trash without cascade; stale mixed Task selection changes neither row; agent bulk denied. Explicitly Trash child then parent, refuse child restoration while parent is trashed, restore parent then child. Internal case comments retained.
- **WT-EGRESS:** zero provider and blocked external calls, including native-linked Task round-trip.

The first probe at `4a02824` incorrectly treated paginated Ticket list output as an array. That assertion stopped Ticket recovery and consequently left the shared fixture case in Trash for the later child check. `attempt1-ticket-pagination.log` retains the failed run. The corrected harness uses the real paginated contract; the fresh combined-source run passed all five groups. Those initial failures are harness failures, not product defect reports.

This proves local runtime permissions, retention and provider boundaries. It does not claim independently rerun full-shell browser coverage or production rollout. Other groups and final 85-row scope reconciliation remain separately tracked.
