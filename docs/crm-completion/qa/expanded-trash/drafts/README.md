# Independently re-executed draft acceptance

Application source `32cbf23` contains combined candidate `3464205`; subsequent `3e5ddd9` has unchanged draft service, migration and test authorities. Independently read the actual parent/step/dispatch guards and re-executed the owner's substantive fixture assertions in `scripts/qa/test-draft-trash-independent.ts`, with only the output redirected into QA and the optional browser branch disabled. This is an independently executed owner fixture, not an independently authored alternative implementation.

`node node_modules/tsx/dist/cli.mjs scripts/qa/run-crm-independent.ts --draft-trash` passes migration and child exit 0. Eight assertion groups exercise actual registered handlers with persisted sessions/CSRF in a fresh private full-chain database and Redis, provider deny before imports, zero external/blocked calls:

- Current manager ownership and agent denial apply to draft reads/preview/commands.
- Intervening scheduled message change invalidates impact atomically.
- Truncated committed reply retries original command once; source rows retained, approval invalidated, pending work held/cancelled without sending. Database guards prevent generic activation/cascade/stale dispatch.
- Campaign restore returns an unapproved draft; old cancelled messages cannot be requeued.
- Ordinary editable campaign-step DELETE retains the complete undo snapshot; direct unsupported SQL deletion refuses, foreign manager refuses, restore preserves original ID/body/order and invalidates approval, retry has one receipt.
- Manager's eligible manual/paused sequence Trash pauses enrollment with a durable hold; restore stays paused, stripping the hold and stale send claims refuse.
- Active/sent/native campaigns and provider-linked sequences are ineligible; their history remains retained.
- No provider effect occurs.

An earlier process failed before migration-child logging with unexpected PostgreSQL connection termination while only 164 MiB free remained. `attempt1-resource-startup.json` records that unexecuted attempt. A fresh run after free space recovered passed. No product failure is attributed to that startup attempt. Full-shell browser certification is outside this execution.

Final49f0b154027f73989cc0a980b24108a857e8df7a follow-up independently executed: all8 server groups and six connected component/real-HTTP groups PASS. The updated inspected owner fixture adds actual queue preview/run/item/intake rows, asserts cancelled queue state and expired preview, and refuses stale resumption. The QA copy of its connected DOM harness redirects output to mounted-ui.json; actual component DOM events use the real session/CSRF/registered HTTP/database, not mocked service results. It proves default Trash mount, impact/acknowledgement, truncated committed reply and same-command replay, campaign restoration without approval, sequence pause preservation, complete removed-step undo and zero providers. It is JSDOM component proof, not a real Chrome visual check. Earlier successful pre-cancellation output remains under pre-cancellation/.

Finalbbd81f9 re-execution also includes the newer actual Content workspace HTTP exclusion assertions for trashed Campaign and Sequence. All8 server and6 connected component groups pass at that exact source; migration and child both exit0. This is the final draft result and supersedes the earlier49f0b15 boundary.
