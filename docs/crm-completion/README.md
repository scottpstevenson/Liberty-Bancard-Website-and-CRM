# Liberty CRM integration review

The baseline is 7c2a16b, the five local rebuild commits above 4752e89. The branch codex/crm-integration collects reviewed changes. A branch name is not a GitHub pull request.

## Where to look

* [Finding assignments](findings.csv) covers the 56 workbook and 12 Word requirements. Each has one accountable branch and an existing implementation entry point.
* [Acceptance scenarios](acceptance.csv) records the original cross-feature pass conditions. Opening a menu or finding a source string is insufficient evidence.
* [Field routing](field-routing.csv) maps columns from a fresh local migration to a domain entry point and review rule. These are proposed review boundaries, not proof that every existing writer respects them. Names only, no production data. For system_settings only the Sales IMAP namespace is covered.

## Integration decisions

The staff shell has 13 workspaces with distinct Partners and Service. Keep one editor per object and retain record, query and back context from old URLs. Use the approved Liberty palette, logos and IBM Plex. Keep Sales, Operations, Finance, Marketing and Executive views within the signed-in user's privileges.

Use companies for verified legal identity, contact_companies for dated relationship evidence where available, and businesses for prospecting provenance. A matching email domain, shared address or name is never sufficient to merge. Keep contacts, locations, merchant IDs and sales and onboarding deals separately identifiable. Resolve linked work through a typed intake operation or a recorded work link. Do not guess through an ambiguous match.

Keep rep access private unless a specific grant is active. That grant is a limited summary and delegated work only. Agent assignment, underwriting files and commercial terms stay separate. Staff roles keep their established scope. Archive and restore are local only. Permanent deletion stays disabled. Staff intake alerts go to Scott alone. Department queues do not add recipients.

Gmail history belongs to the mailbox reader. Sales IMAP uses account-specific state. Keep an event's native account, message ID and direction and retain ambiguous events for review. Distinguish CRM projection from delivery. Reuse the existing release authority and sequence worker. Version publication cannot authorize delivery. No live campaigns, provider changes or customer messages during verification.

## Verification

Run only against an isolated test database, Redis namespace, test sessions, synthetic records and blocked external transports. Use the focused certification entry points in scripts/certification. The --browser --tools --all-screens options on test-liberty-rebuild.ts capture all 13 workspaces at eight viewport sizes. Verify full-size screenshots separately from viewport geometry. Record the integrated commit, failures and unverified historical records explicitly. Production release follows screenshot review.
