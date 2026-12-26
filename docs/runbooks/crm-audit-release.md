# CRM audit release: steps before Publish

The live database schema is changed by Replit Publish, not by the files in `migrations/`. The "skip a rule when duplicates exist" step in migration 0476 therefore protects development databases only.

1. Make sure a recent backup of the live database can be restored.
2. Run `npx tsx scripts/check-statement-payout-rules.ts` against the live database. It is read-only and prints record numbers only.
3. If it ends with **STOP**, do not publish. An admin decides which of the duplicate statement lines or payouts is right and removes the others. Then run step 2 again.
4. Look at the two merchant lists it prints:
   - **Waiting without Liberty's approval.** These will not be sent. They appear under Needs attention on Boarding until someone approves the merchant in Underwriting and sends it again.
   - **Approved, but on hold or rejected in the statement check.** A statement check no longer blocks sending, because Underwriting is where a merchant is approved. Confirm each approval is still right.
5. Publish, then run step 2 again. All three rules should say `present`.
6. Nothing to run by hand for partner types. Partners had two type fields, and the first start of the new version copies the type staff chose on the old Referral pipeline page into the one that remains, once, only where it was still the default. The startup log says how many it copied and lists the record numbers of partners where the two fields disagreed; those keep the type they had, so have someone check them. While CRM changes are blocked the copy waits for the first start after that.
7. Partner organizations are not matched to partner records automatically. An admin connects each one: open Partners, press **Partner organizations**, and open the organization. Until then an organization keeps its own commission rate. An organization whose rate is not a whole percent from 1 to 100 (12.5% or 0%, for example) cannot be connected and keeps its own rate.

**Adding a rule that was skipped in development.** Clean the duplicates, then run `migrations/0476_statement_and_payout_unique_rules.sql` again. It only adds what is missing.

**Undoing the release.** Roll the code back first. The three rules can stay: earlier code also relies on them. To undo the partner change, use the three statements at the top of `migrations/0479_one_partner_record.sql`. Run them only after the code is rolled back. They leave any type that staff chose after the copy.
