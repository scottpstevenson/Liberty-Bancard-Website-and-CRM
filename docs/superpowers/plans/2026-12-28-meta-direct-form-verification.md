# Direct form verification implementation plan

**Goal** Verify the registered Liberty form and disclosure before reading any lead.

**Architecture** Scope a GET-only checker to each permission scan and cache results there. Keep the receipt and transaction checks on the lead path.

**Stack** TypeScript, Zod, Node fetch and disposable PostgreSQL.

- [x] Replace list fixtures in scripts/test-meta-feedback.ts and scripts/test-verified-meta-approval.ts. Run `node_modules/.bin/tsx scripts/test-meta-direct-form.ts` before implementation to demonstrate the missing verifier. Require exact owner, form, lifecycle, wording and answer. Reject absent or ambiguous evidence.
- [x] Implement createFormCheck in server/services/meta-direct-form.ts. Gate the lead read in server/services/meta-form-permission.ts with `if (await checkForm(registration) !== "verified") continue;` and require a single answer. Update docs/meta-permission-release.md.
- [ ] Run the direct suite and `TZ=UTC node_modules/.bin/tsx scripts/run-meta-native.ts`. Require replay safety, grants, declines and withdrawals. Have an independent reviewer exercise the candidate.
- [ ] Check remote main and Replit before syncing. Verify all three live definitions with the same checker, confirm a lead read, deployed revision, worker and queue. Leave registrations off without verified provider receipts.
