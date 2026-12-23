# LB-UX-33: dedicated location, conversation and MID search

Worker: `codex/crm-design`, starting from `a3d1f17`. No live services, provider calls, root dependencies, migrations, publishing or matching changes.

## Connected implementation

`/api/search` now includes three dedicated result types from `server/services/workspace-search-entities.ts`. Every reader pins the current active actor. SQL applies access/class/archive predicates before ordering and each five-result limit; the search does not fetch a broad list and filter it in JavaScript.

- **Location:** canonical `business_locations` joined to a production business. Management-only, matching the current business inventory/detail route. Supports location/business name, address, email, normalized phone and ID. Result opens `/dashboard/lead-ops/business/:businessId?locationId=:id`; BusinessDetailPage mounts the exact selection independently of other loaded rows.
- **Conversation:** saved Inbox observations and local site sessions. Uses current contact assignment/production/archive scope; unlinked site sessions remain management-only, matching the existing exact reader. Namespaced public source IDs and local site session keys open the existing `/dashboard/comms-hub?channel=...&thread=...` exact reader. Provider ID, name/email, normalized phone, source content and local session metadata are searchable. Previews include source channel, owner, state and update time. Known MID-like numeric patterns are redacted from message snippets. The result set combines bounded authorized source candidates into one five-result conversation group. It does not contact providers or search remote history that has not been saved locally.
- **MID:** canonical `merchant_mids`, management-only as in existing registry endpoints. Current production/nonarchived contact and independently valid linked deal scope are required; a mismatched deal/contact association is withheld. Supports exact MID, last four digits, merchant name, processor, status and registry ID. SQL projects a masked value; no raw MID is selected into the response. Result opens `/dashboard/boarding?view=mid-registry&midRecord=:id`. The selected-record card works even when that record is outside the current registry page.

`/api/search/records/location/:id?businessId=...` and `/api/search/records/mid/:id` use the same read-only projection and return a generic 404 when current access is unavailable. Location parent mismatch is denied. The shared `SearchRecordSelection` component validates single positive IDs, displays loading/error states and hides cached selection data during a refetch or after denial. Existing route ownership is retained; no App route or permissions are broadened.

UniversalSearch has dedicated icons/group labels and keeps keyboard indices in the same order as displayed groups. Actor/permission-generation changes cancel pending reads and discard both quick and advanced results. All server record snippets expire after ten seconds and clear on focus/visibility changes; selecting a destination reauthorizes there. Re-focusing a nonempty query performs a fresh search. Long numeric queries are not added to recent-search storage. This is a bounded preview lifetime, not a claim of server-pushed revocation notifications.

## Executed checks

- `./node_modules/.bin/tsx scripts/run-workspace-search-local.ts`: PASS. Socket-only disposable PostgreSQL, private Redis, real Passport sessions and registered HTTP routes. Checks management/rep/restricted-role results, hidden newer conversations before limits, namespaced source collision, local site destination reads, exact and normalized email/phone/address queries, raw MID/snippet masking, precise off-page selections, invalid IDs, mismatched parent/deal, class/archive filtering and assignment/class/archive revocation. External calls and blocked provider attempts: zero.
- `./node_modules/.bin/tsx scripts/test-workspace-search-ui.tsx`: PASS. Mounted React components verify displayed-group keyboard routing, expiry/focus/actor fencing, late response suppression, off-page MID selection, denied refresh and conflicting query selections. These tests use UI response fixtures; server authorization is proven by the separate real HTTP test, not by those UI fixtures.
- Changed TypeScript/TSX syntax transpilation and `git diff --check`: PASS. No full suite, root build or wider typecheck.

The first HTTP fixture attempt omitted required synthetic-contact phone values; the seed was corrected and the focused suite rerun successfully. No product constraint was relaxed.

## Release integration

Keep commit `71414a20` as a separate matching change at release. This patch does not edit any of its four files (`Directory.tsx`, `crm-directory.ts` route/service, or its certification test), and does not merge, reset or replace that work. Existing company/contact/opportunity/task search readers remain intact. This follow-up closes the requested dedicated-type implementation and its bounded local acceptance; broader whole-product AC05/AC13 certification remains coordinator-owned.
