# CRM audit release: publish checklist

One list in three parts: before Publish, right after, and later by hand.

Replit Publish changes the live database by copying the schema from the development database. It does not run the files in `migrations/`. The "skip a rule when duplicates exist" step in migration 0476 therefore protects development databases only, and the checks below are what protects the live one.

## Before Publish

- [ ] The final pull request is merged into `main`, and Replit has that version of the code.
- [ ] A recent backup of the live database can be restored.
- [ ] The development database in Replit has applied every migration through `0479`.
- [ ] `npx tsx scripts/check-statement-payout-rules.ts` was run against the live database. It is read-only and prints record numbers only.
- [ ] It did not end with **STOP**. If it did, do not publish. An admin decides which of the duplicate statement lines or payouts is right and removes the others. Then run it again.
- [ ] Someone looked at the two merchant lists it prints:
  - **Waiting without Liberty's approval.** These will not be sent. They appear under Needs attention on Boarding until someone approves the merchant in Underwriting and sends it again.
  - **Approved, but on hold or rejected in the statement check.** A statement check no longer blocks sending, because Underwriting is where a merchant is approved. Confirm each approval is still right.
- [ ] The schema changes Replit shows only add things: two columns on `residual_imports`, one on `partners`, one on `partner_organizations`, the table `growth_playbook_entries`, and indexes. If it offers to drop or empty anything, stop and ask.

## Right after Publish

- [ ] `npx tsx scripts/check-statement-payout-rules.ts` was run again, and all three rules say `present`.
- [ ] This read-only query on the live database returns 5. If it returns less, Processor statements, Revenue, Payouts, Partners or the Growth playbook cannot load.
  ```sql
  SELECT (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'
            AND (table_name, column_name) IN (('residual_imports', 'currency'), ('residual_imports', 'file_sha256'),
                                              ('partners', 'partner_type_before_merge'), ('partner_organizations', 'partner_id')))
       + (SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'growth_playbook_entries');
  ```
- [ ] Save the first startup log. Look for the line that starts with `[ProductionSeedConvergence] Partner types:`. It says how many partner types were copied and lists the record numbers of partners whose two old type fields disagreed. The copy runs by itself, once, and only fills a type that was still the default. While CRM changes are blocked it waits for the first start after that.
- [ ] Check that each merchant login is linked to the right merchant. This is a read-only look at the live database. The query is kept with the project, not in this file.

## Later, by hand

None of these stop the CRM from working.

- [ ] **Partners whose two types disagreed.** They kept the type they had. Someone at Liberty opens each partner from the startup log and confirms or changes it.
- [ ] **Partner organizations.** They are not matched to partner records automatically. An admin opens Partners, presses **Partner organizations**, and connects each one. Until then an organization keeps its own commission rate. One whose rate is not a whole percent from 1 to 100 (12.5% or 0%, for example) cannot be connected and keeps its own rate.
- [ ] **Statement currency.** Statements imported before this release have no currency, so Finance shows their amounts without a dollar sign. An admin or manager opens Finance, then Processor statements, then **Choose statements in US dollars**, and ticks only the ones they have checked. **Not in US dollars** on a statement takes a mistake back.
- [ ] **Past payouts.** Payouts used to count only the newest processor statement of a month. Payouts already decided are not changed, so check past months that had two statements.
- [ ] **Growth playbook.** Everyone who used it before opens it once in the same browser and chooses **Add it to the CRM**. Their earlier checks and notes exist only in that browser until they do.

## If something goes wrong

**Undoing the release.** Roll the code back first. Keep the three rules, `residual_imports.currency`, `residual_imports.file_sha256` and `growth_playbook_entries`. Earlier code works with them there, but publishing it may offer to drop them. Decline that: dropping them loses the recorded currencies and the shared playbook work. To undo the partner change, use the three statements at the top of `migrations/0479_one_partner_record.sql`, only after the code is rolled back. They leave any type that staff chose after the copy.

**Adding a rule that was skipped in development.** Clean the duplicates, then run `migrations/0476_statement_and_payout_unique_rules.sql` again. It only adds what is missing.

**A development database that ran the release branch before it included main's `0475`.** The statement rules were numbered 0475 then, so that database silently skips `0475_waiting_geography_indexes`. Run `migrations/0475_waiting_geography_indexes.sql` on it by hand. It is safe to run twice. A database that only ever ran `main` is not affected.
