# PR17 records corrections

Base: 3300ba6. This worker owns the assigned records corrections only. Migration registration, combined TypeScript/build/CI, final review and the draft PR remain coordinator-owned. No production/provider operations or permanent-delete work are included.

## 6 — Contact update contract

Confirmed versionless PUT and agent access to unassigned contacts. Added migration 0447: database-maintained contact `edit_version`, incremented on every update, including other writers. Generic PUT requires `expectedVersion`; the existing contact writer pins the current actor, locks the contact, checks ownership/current version and commits through its existing audit/projection path. Missing version returns 400; stale version returns 409; unassigned/former-owner edits return 404. Assignment, consent, provenance and lifecycle remain governed separately.

Updated the shared API type, update hook, ContactDetail and Contacts quick/bulk actions, Pipeline editor, Locations tab and mobile editor. Open editors retain the version of their displayed draft. The old bulk lifecycle caller was sending an ignored generic field while claiming success; it now calls the dedicated lifecycle override route. ContactDetail, People, Pipeline and mobile now use one shared profile editor. Contact profile fields save in one versioned mutation; opportunity and ownership changes have separate explicit authorities and confirmations.

Behavioral regression: `tsx scripts/qa/run-pr17-records.ts` creates its own disposable database/Redis namespace with providers blocked. Before: missing-version assertion failed (200 instead of 400). After: eight actual HTTP/PostgreSQL assertions passed, including concurrent same-version writes (one 200, one 409), winner preservation and former-owner refusal. Twelve changed modules transpiled without syntax diagnostics; this is not centralized semantic TypeScript or full CI. Logs remain disposable and untracked.

Status: implemented and focused checks passed. Full shared-editor consolidation and field history are tracked under the later assigned Records findings; centralized checks remain pending.

## 11 — Wizard test-contact cleanup

Confirmed a hard delete that removed provenance before deleting the contact. Replaced it with a locked, labelled-contact check and the existing audited local archive command; retries retain the contact, messages and source history. The wizard button/toasts now say Archive. Before: the behavioral assertion found no archived receipt. After: eight real HTTP/PostgreSQL assertions passed, including retained restricted message history, repeated cleanup and role/untagged-contact denial. An initial fixture setup used an unsupported classification; that setup was corrected before the failing product regression was established.

Status: implemented; focused checks passed.

## 17 — Collaboration list and focus

Confirmed that each action cleared the list and a ten-second timer refetched it. Replaced manual data/polling state with the actor-scoped query cache. Same-scope rows remain mounted during refresh; an authorization denial hides them. Action completion restores the focused control or its named grant heading. Reopen/focus refetch remains enabled. Before: the mounted action regression lost the task while its refresh was held. After: four behavioral checks passed for retained rows, pending focus, refreshed task state and returned focus.

Status: implemented; focused checks passed.

## 20 — Partner organization archive

Confirmed an unaudited hard-delete route with raw database errors. Replaced it with admin-only named dependency preview and fingerprinted/replay-safe archive/restore. Migration 0448 retains original status and a portal session generation. Members, referrals, opportunities, proposals and payout rows are named and retained. Archived organizations reject generic editing; sessions from before archive stay invalid after restore. The UI now uses a reviewed Archive/Restore dialog instead of irreversible-delete confirmation. The old storage delete helper refuses direct deletion.

Before: versionless/unreviewed DELETE returned 200 rather than the required 400. After: fourteen real HTTP/PostgreSQL assertions passed, including stale dependency refusal, exact retained member, replay, restore, admin boundary and archived-edit denial; six mounted UI assertions passed, including mandatory reason and stable command retry. Nine changed modules transpiled without syntax diagnostics. No tracked runtime dumps were added.

Status: implemented; focused checks passed. No permanent-delete functionality is claimed here.

## 21 — Rep deactivation

Confirmed the existing DELETE route returned 409 for every stored rep. Removed this unsupported route. Added a named, confirmed Deactivate rep profile action inside the agent editor using its existing timestamp-checked PATCH authority. It retains the profile and history and explicitly links to login/work-handoff controls; profile deactivation does not pretend to revoke a login. Before: removed-route regression returned 409 instead of 404. After: six real HTTP checks and four mounted UI checks passed for route removal, retained inactive profile, version payload and agent-role denial.

Status: implemented for rep profiles; login deactivation remains the existing separate account authority. Commission-split second approval is handled under the separately assigned LB-UX-37 item.

## 22 — Company creator and current steward

Confirmed account handoff overwrote `created_by_user_id`. Migration 0449 adds a separate indexed steward, initializes it from the recorded creator, and makes creator attribution immutable for subsequent writes. Handoff transfers steward only. Company authorization, collaboration control, directory/search/facets and change previews now use the current steward; company detail displays the named owner. Creation records both fields from the actual actor.

Before: the real reviewed account-handoff test changed creator to the replacement. After: eight HTTP/PostgreSQL checks passed for handoff, original creator, current steward, new-steward sharing authority and immutable creator refusal. Historical creator values already overwritten before this correction cannot be reconstructed safely from code alone; migration preserves the recorded baseline rather than inventing attribution.

Status: implemented; focused checks passed. Historical attribution reconciliation remains a separately reviewed data task.

## 27 — Records bulk transaction/read bound

Confirmed an extra independent database transaction per row. Bulk attempts now use one transaction and isolated row savepoints through the same existing authorities. A failed row rolls back to its savepoint; successful rows and their receipts commit together at attempt completion. The returned policy states this boundary. Durable command identities and failed-only review remain unchanged. Receipt reconciliation/reload uses bounded batch reads instead of one receipt read per row.

Before: the real PostgreSQL regression observed three top-level transactions for two rows instead of one. After: all thirty-three frozen bulk/handoff/unlink checks passed, including injected SQL failure, partial results, nested retry, completed-row preservation and simultaneous attempts auditing once. Scope is records bulk only; the other read owners in item 27 remain assigned elsewhere.

Status: implemented; focused checks passed. The supported population remains explicitly capped at 200; this does not claim the separately requested background-job extension.

## Integration type corrections

Independently confirmed the reported hook signature mismatch and WorkCommandError status union. Restored the existing create-hook's one-argument authority callback; the update compare-and-set callback retains its required contact argument. Partner-org admin refusal now uses its own typed 403 error instead of passing 403 to a 400/404/409-only work error. Re-executed all fourteen real HTTP organization archive checks, including the required 403 manager refusal; passed. Central semantic TypeScript remains coordinator-owned.

## 32 — Recorded names and selectors

Confirmed raw owner emails/IDs and typed manager/association/assignee inputs in the listed records surfaces. Pipeline and recovery reads now resolve recorded staff names without changing owner identity; ambiguous/missing names are labelled unavailable. Payout ledger rows resolve payee names by stable user ID. Partner workspace returns named companies/opportunities and a management-scoped bounded partner-person search. Partner/company association, manager and task assignment use named selectors; the existing assignee picker resolves previously saved selections instead of displaying the raw value.

Before: a real Pipeline HTTP assertion found no owner name. After: ten real HTTP checks passed for Pipeline/recovery/payee names, named partner choices and agent picker denial; seven mounted selector checks passed for names and stable submitted identities. Fifteen changed modules transpiled without syntax diagnostics. Names are display projections, never an ownership join or new access grant.

Status: the listed records surfaces are implemented and focused checks passed. This is not a claim that every owner label elsewhere in the CRM has been audited.

## 37 — Company header

Confirmed two field-edit entry points. The company page retains one Edit details control and separate named Archive/Restore/Delete to Trash actions through the existing shared approval dialog. Header facts show the recorded owner, the latest authorized opportunity's lifecycle stage (explicitly qualified), and the earliest visible open task or opportunity-review next step. Archived/trashed masters direct staff to recovery before editing. No aggregate company lifecycle is invented from a single opportunity.

Before: rendering the actual Company component found two Edit entries instead of one. After: eight component presentation assertions passed for the one editor and named header facts/actions; twenty-four master Trash UI/role assertions passed unchanged. These are presentation fixtures, not visual built-app screenshots or permission evidence.

Status: implemented; focused checks passed. Final styled browser review remains centralized.

## Records — LB-UX-01 / DOC-04 likely-test review

Confirmed the narrow known-QA signature did not flag names such as Liberty QA Geo. Added a separate bounded read-only suggestion cohort and named review links on the existing classification review panel. Whole-word QA/test/demo/synthetic markers suggest human review only; they neither prove test identity nor change class, archive, suppress or exclude a record.

Before: the real admin review API had no likely-test cohort. After: seven HTTP/PostgreSQL checks passed for a flagged Liberty QA Geo fixture, a nonmatching Attest Commerce fixture, exact unchanged source rows, and private-rep denial.

Status: implemented; focused checks passed. Human classification decisions remain with the existing reviewed authority.

## Records — LB-UX-03 typed task origin

Confirmed manual tasks had only an absent website-request link. Every authorized evidence response now includes a typed origin based on recorded task source/producer: manual, staff test, native, intake/request, automated follow-up or explicitly unrecorded. The Work panel renders it. Human producer identifies manual creation; no description/name/time guessing is used. Request/file permissions remain separate.

Before: real manually created task evidence had no manual type. After: nine HTTP checks passed for manual creation, assigned-rep origin without request access, native/automated/legacy origins, authorized ready staff-test evidence and staff-test rep denial. Six mounted UI/contract checks passed. A fixture UUID/text cast was corrected during setup; no product failure is attributed to it.

Status: implemented for recorded producers; legacy tasks with no recorded origin remain explicitly unrecorded and require human review. The separate not-ready staff-test access issue is assigned under item 24.

## Records — LB-UX-05 response proposals and overdue queue

Confirmed task/SLA overdue triage did not include independently recorded response deadlines. Added a distinct Response overdue view, also counted under Needs attention, using the recorded response target and excluding responded, paused, closed or trashed requests. It preserves original due times and does not infer a first response from task completion. Added request-type target proposals to the accountability read/UI.

Proposed for Matt's approval: support 2 business hours; general/equipment inquiries 4 business hours; partner recruitment applications 2 business days; remaining intake types 1 business day, in the New York business timezone. These are draft proposals only: no global policy or deadline is applied automatically. Existing explicitly agreed per-request targets remain authoritative.

Before: actual accountability API had no pending target proposal. After: nine HTTP/PostgreSQL checks passed for no automatic deadline, response-only overdue without a task, response/pause removal and rep denial; four mounted UI checks passed.

Status: Partly — response queue and draft request-type proposals implemented; Matt's target approval remains outstanding.

## Records — LB-UX-07 People accountability

Confirmed the table had status but no lifecycle column, a manually maintained last-contacted date, and owner labels derived from email prefixes. Added selectable Lifecycle and Last touch · communications columns, with actual recorded staff names. Last touch uses inbound communication events or confirmed outbound event states; failed outbound events and manually entered contact timestamps do not manufacture a touch. The prior Last Contacted field remains distinct. Missing communication evidence stays explicitly unknown.

Before: real People HTTP rows had no resolved owner name. After: seven HTTP/PostgreSQL checks passed for owner, recorded lifecycle, actual communication time despite later manual/failed timestamps, unknown evidence and assigned-only agent scope; sixty-five saved-view/navigation checks passed. The table's fixed action index changed from 11 to 13 because two real columns were added; its explicit action-preservation assertion was updated accordingly. Initial fixture setup used an unsupported queued communication status and was corrected to the actual failed-status contract.

Status: implemented; focused checks passed. Historical contact status and manually entered Last Contacted are not represented as communication evidence.

## Records — LB-UX-10 team saved views

Confirmed sharing was limited to individual staff. Migration 0451 adds explicit team preference grants using the existing staff-directory team authority. Owners choose a named team; private reps can grant only to their current team, while managers/admins can choose active recorded teams. Owners can revoke their old-team grant after changing teams. Membership is evaluated at read and duplicate time; current/future active members are disclosed in the UI. Individual sharing remains separate. No record/file/financial permission is granted.

Before: the real team-share route returned 404. After: nine HTTP checks passed for explicit grant, nonowner read, no contact-access widening, cross-team denial, team departure, duplicate denial and revocation after owner departure; four mounted UI and twelve existing private-view store checks passed. The fixture initially looked for team on users, then was corrected to the actual crm_staff_directory owner before establishing the route regression.

Status: implemented; focused checks passed. Coordinator must register migration 0451. New team-grant references must be handled explicitly by the separately owned permanent-delete review.

## Records — LB-UX-11 / 44 / 54 shared profile editor and history

Confirmed separate desktop/mobile/Pipeline profile forms and missing field-history read. Added one ContactProfileEditor and field contract for People, desktop contact detail, the linked Pipeline contact and mobile. It captures the displayed version/actor, retains conflicts without rebasing to background reads, requires explicit draft discard to reload, and saves changed profile fields together. Removed the duplicated legacy forms and implicit multi-object save. Pipeline now clearly saves opportunity details separately; contact assignment and linked opportunity fields stay in their current dedicated controls.

The protected field-history endpoint/panel reads bounded audit pages with actor names and recorded before/after profile values. Generic profile updates now retain changed prior fields through the existing audit sanitizer. Older entries without prior values say so; redacted personal values remain redacted. History is not invented for provider systems or unrecorded legacy edits.

Before: actual contact field-history GET returned 404. After: seven real HTTP history checks, ten concurrent/version/actor HTTP edit checks and twelve mounted shared-editor/history checks passed. The UI checks prove conflict draft retention, no background rebase, explicit reload, actor/version payload, profile-only mutation and displayed history. Fifteen changed modules transpiled without syntax diagnostics. Actual built-app entry-point/browser review and centralized semantic checks remain pending.

Status: local implementation and focused checks complete; legacy missing history cannot be reconstructed automatically. Follow the shared editor's labelled fields and Save contact profile in the combined walkthrough; old quick-edit contact field IDs were removed deliberately.

## Records — Company directory lifecycle and communication last touch

Added distinct Lifecycle (latest opportunity) and Last touch (communications) columns. Lifecycle uses the latest authorized recorded opportunity; last touch uses inbound or confirmed outbound events within the authorized relationship. Events explicitly linked to another company's opportunity are excluded. The directory now includes contact-linked opportunities with no explicit company, consistent with company work; explicit company assignments take precedence. No name-based links or access grants are inferred.

Before: a real HTTP fixture counted zero open opportunities despite the explicit contact relationship. After: seven real HTTP checks passed, including private-agent results and exclusion of another company's later communication; six actual-component presentation assertions passed. No provider calls occurred. The fixture is synthetic and does not diagnose any production company's history. Combined browser review remains with the coordinator.

## Records — LB-UX-17 / 23 intake match review and recipient disclosure

The single intake drawer now lists recorded contact/company links separately from exact-email candidates. Shared-email candidates remain explicitly unverified; suggestions perform no writes and exclude test/archived contacts. Bounded results disclose further candidates. Alert business outcomes stay visible while raw alert diagnostics are admin-only collapsed Details. The staff recipient is admin-only in both the drawer and department API/UI; all seven queues and the actual sole recipient are unchanged.

Before: the real drawer HTTP response had no identity matches. After: nine HTTP checks passed (ambiguous matches, cohort exclusion, company links, manager recipient omission, admin disclosure and agent denial), plus eleven mounted drawer assertions covering named links, candidate labels, role visibility and collapsed diagnostics. No provider calls. Historical relationship accuracy and the final combined browser review remain outstanding.

## Records — independent title / lead-source history regression

Reproduced QA's independent HTTP failure: both values persisted while the separate history allow-list omitted them. History now derives profile coverage from the shared editor field contract, retaining additional protected history fields. The same independent HTTP test then passed, including exact prior/new title/source values, unrelated-rep denial and zero provider calls. Added those fields to the worker's retained regression case.

## Records — LB-UX-19 portfolio exclusion explanations

Added a bounded, searched eligibility review on the portfolio using actual contact classification/retention and registered account status/activation. It names specific reasons, distinguishes a won opportunity from an activated account and links to the authorized contact. Agent discovery remains limited to current assigned production contacts; management may inspect classification and retention exclusions. It neither reveals full account numbers nor changes account evidence.

Before: the actual eligibility API returned 404. After: nine real HTTP checks passed for missing accounts/activation, test and archived records, eligible account, private scope and zero provider calls; four mounted component assertions passed for reasons, links and result-limit disclosure. Production Eleve history and MID verification remain Matt's read-only review.

## Records — LB-UX-20 recruitment and referred merchant navigation

Recruitment rows now expose bounded, named merchant links through their recorded partner organization, or reviewed company-to-organization associations when no direct organization exists. The referring company has a reverse relationship panel. Recruitment links select the exact opportunity rather than an unrelated first page; merchant links retain the actual deal ID. Missing links and bounded results are explicit. No contact/company is duplicated or reclassified, and free-text referrer names do not create a relationship.

Before: actual recruitment HTTP omitted referred relationships. After: twelve HTTP checks passed, including production-only explicit referrals, reviewed company fallback, reverse company view, exact recruitment target, private-agent denial, unchanged contact count and zero provider calls. Seven mounted recruitment/company-panel checks and the existing eight company-header assertions passed. Existing production referral truth remains historical review; the combined browser walkthrough is pending.

## Records — LB-UX-33 search preview facts and private discovery

Quick and advanced search now show named CRM owners and clearly labelled recorded action timestamps. Contact/opportunity/ticket updates, task creation/completion/authority events, saved conversation updates, site-message times and account updates keep their actual meanings. Location/prospect previews explicitly say when a CRM owner is not recorded, rather than using a business proprietor as staff ownership. Company and shared-record previews retain their own opportunity/sharing evidence. Dates use business time. Search results show two subtitle lines, with the complete text available on hover.

Before: the actual quick search omitted owner/action facts. After: 24 real HTTP checks passed across contacts, opportunities, tasks, tickets, masked accounts, conversations, locations and prospects; quick and advanced agent discovery excludes unassigned, foreign and test contacts before limits. Three mounted UniversalSearch checks passed for normal quick and advanced previews. No provider calls. These are local synthetic checks; final built-app role/browser review and centralized semantic checks remain pending.
