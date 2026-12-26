# CRM audit release: publish checklist

One list in three parts: before Publish, right after, and later by hand.

Replit Publish changes the live database by copying the structure of the development database. It does not run the files in `migrations/`, so their safeguards do not protect the live database. The checks below do.

**Where to run the checks.** The queries are in `docs/runbooks/crm-audit-live-checks.md`. They only read.
- Live: in Replit open Database, choose **Production**, then the SQL console.
- Development: the same place with **Development** chosen.
- Do not use Replit's Shell for a live check. It always uses the development database, so it would say everything is fine without looking at the live one.

## Before Publish

- [ ] The final pull request is merged into `main`, and Replit has that version of the code.
- [ ] The live database can be restored to a point in time: Database, Production, Settings, Advanced, Point-in-time recovery. Write down the time just before Publish. Check how many days back it goes. This restores data only, not code.
- [ ] **Development is complete.** It has applied every migration through `0480`. On Development, query 3 returns 3 rows and query 4 returns 6. If not, stop: whatever is missing there would be missing on the live database too. "Adding a rule that was skipped" below explains the usual reason.
- [ ] **Query 0 on Production** shows about the numbers you see in the live CRM. If not, you are looking at the wrong database.
- [ ] **Query 1 on Production returns no rows.** Any row is a set of duplicates. Do not publish. An admin decides which of the duplicate statement lines or payouts is right and removes the others. Then run it again.
- [ ] **Query 2 on Production** was read by someone who knows the merchants:
  - **Waiting without approval.** These will not be sent. They appear under Needs attention on Boarding until someone approves the merchant in Underwriting and sends it again.
  - **Approved, but on hold or rejected in the statement check.** A statement check no longer blocks sending, because Underwriting is where a merchant is approved. Confirm each approval is still right.
- [ ] **Query 5 on Production returns 0.** Anything else is an application whose sending was interrupted, so the processor may already have it. Check with the processor before anyone sends it again.
- [ ] **Query 6 on Production** was read by an admin. Each row is a sign-in whose link to a merchant needs a look: it is not one merchant sign-in with one matching merchant. Correct those links before merchants use the new portal. No rows is the best answer.
- [ ] **Query 7 on Production** was read by whoever handles payouts. Each row is a statement with the same merchant accounts as an earlier one of that month. After Publish, no payouts can be created for that month until someone answers "Replaces or adds?" on it.

## During Publish

- [ ] Apart from the three swaps below, the changes Replit lists only add things: three columns on `residual_imports`, one on `partners`, one on `partner_organizations` with its link (foreign key) to `partners`, the table `growth_playbook_entries`, and indexes.
- [ ] **Three swaps are expected.** On every publish of this CRM Replit lists these three rules as dropped and added again. They are the only drops to accept, and only when the same rule is added again in the same list:
  - `cro03b_candidate_score_chk`
  - `cro03c_hop_bounds_chk`
  - `cro03c_initial_validation_caps_chk`
- [ ] **If it wants to drop anything else, cancel and ask.** That includes any table or column, any other rule, and any of these three without the matching add.
- [ ] Replit may warn about the new unique rules, because those tables already have rows. If it asks, choose to add the rule as it is.
- **Never choose "Remove all rows, then add the constraint".** It empties the statement lines or payouts.
- **Never choose "Copy your development database schema & data to production".** It replaces all live data with development data.
- If the check of the changes fails, cancel. The live database has not changed. Run query 1 again, clean the duplicates, and start over.

## Right after Publish

- [ ] The site opens. On Production, query 3 returns 3 rows and query 4 returns 6. If query 4 returns less, Publish skipped a change. The server may not start, or a page such as Processor statements fails. Put the previous version of the code back first, then find out why.
- [ ] Save the first startup log. Look for the line that starts with `[ProductionSeedConvergence] Partner types:`. It says how many partner types were copied and lists the record numbers of partners whose two old type fields disagreed. The copy runs by itself, once, and only fills a type that was still the default. While CRM changes are blocked it waits for the first start after that.
- [ ] Expect some sales to move from "Waiting to send" to "Could not be sent" after the first start. They had already stopped because there was no processor connection, and now say so. Nothing is sent.
- [ ] Run query 6 on Production once more. It should show only rows that were already looked at.
- [ ] For each month from query 7, open Finance, then Processor statements, then All statements, and answer **Replaces or adds?** on the marked statement. When it shares accounts with several earlier statements, tick only the ones it corrects. The others keep counting.

## Later, by hand

None of these stop the CRM from working.

- [ ] **Partners whose two types disagreed.** They kept the type they had. Someone at Liberty opens each partner from the startup log and confirms or changes it.
- [ ] **Partner organizations.** They are not matched to partner records automatically. An admin opens Partners, presses **Partner organizations**, and connects each one. Until then an organization keeps its own commission rate. One whose rate is not a whole percent from 1 to 100 (12.5% or 0%, for example) cannot be connected and keeps its own rate.
- [ ] **Statement currency.** Statements imported before this release have no currency, so Finance shows their amounts without a dollar sign. An admin or manager opens Finance, then Processor statements, then **Choose statements in US dollars**, and ticks only the ones they have checked. **Not in US dollars** on a statement takes a mistake back.
- [ ] **Past payouts.** Payouts used to count only the newest processor statement of a month. Payouts already decided are not changed, so check past months that had two statements. When a statement was replaced, creating the payouts of that month again shows which decided payouts no longer match.
- [ ] **Growth playbook.** Everyone who used it before opens it once in the same browser and chooses **Add it to the CRM**. Their earlier checks and notes exist only in that browser until they do.

## If something goes wrong

**Undoing the release.** Roll the code back first. Rolling back code does not change live data, and restoring the database does not change the code.

The earlier version does not require Liberty's approval, so **nobody should send applications to the processor until the release is back**. Do not leave it rolled back longer than needed.

Keep the three rules, `residual_imports.currency`, `residual_imports.file_sha256`, `residual_imports.overlap_choice` and `growth_playbook_entries`. Earlier code works with them there, but publishing it may offer to drop them. Decline that: dropping them loses the recorded currencies, the answers about second statements and the shared playbook work. The earlier version counts a replaced statement in Revenue again, so do not rely on Revenue for those months while it is rolled back. To undo the partner change, use the three statements at the top of `migrations/0479_one_partner_record.sql`, only after the code is rolled back. They leave any type that staff chose after the copy.

**Adding a rule that was skipped in development.** Clean the duplicates, then run `migrations/0476_statement_and_payout_unique_rules.sql` again. It only adds what is missing.

**A development database that ran the release branch before it included main's `0475`.** The statement rules were numbered 0475 then, so that database silently skips `0475_waiting_geography_indexes`. Run `migrations/0475_waiting_geography_indexes.sql` on it by hand. It is safe to run twice. A database that only ever ran `main` is not affected.
