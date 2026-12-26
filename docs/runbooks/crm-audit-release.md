# CRM audit release: steps before Publish

The live database schema is changed by Replit Publish, not by the files in `migrations/`. The "skip a rule when duplicates exist" step in migration 0476 therefore protects development databases only.

## Before Publish

- [ ] The final pull request is merged into `main`, and Replit has that version of the code.
- [ ] A recent backup of the live database can be restored.
- [ ] `npx tsx scripts/check-statement-payout-rules.ts` was run against the live database. It is read-only and prints record numbers only.
- [ ] It did not end with **STOP**. If it did, do not publish. An admin decides which of the duplicate statement lines or payouts is right and removes the others. Then run it again.
- [ ] Someone looked at the two merchant lists it prints:
  - **Waiting without Liberty's approval.** These will not be sent. They appear under Needs attention on Boarding until someone approves the merchant in Underwriting and sends it again.
  - **Approved, but on hold or rejected in the statement check.** A statement check no longer blocks sending, because Underwriting is where a merchant is approved. Confirm each approval is still right.

## After Publish

- [ ] The same script was run again, and all three rules say `present`.

## Notes

**Adding a rule that was skipped in development.** Clean the duplicates, then run `migrations/0476_statement_and_payout_unique_rules.sql` again. It only adds what is missing.

**Undoing the release.** Roll the code back first. The three rules can stay: earlier code also relies on them.

**A development database that ran this branch before December 26, 2026.** The statement rules were numbered 0475 then, so that database silently skips `0475_waiting_geography_indexes`. Run `migrations/0475_waiting_geography_indexes.sql` on it by hand. It is safe to run twice. The live database is not affected.
