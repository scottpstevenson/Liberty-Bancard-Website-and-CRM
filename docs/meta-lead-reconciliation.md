# Meta lead reconciliation

New authenticated Meta submissions project locally after acceptance. Only the newest eligible submission supplies missing volume and explicit terminal intent. The importer preserves populated volume, recorded terminal edits, existing owners and newer contact times. Unowned open records go to Scott when his staff account is active and neither owner conflicts. Review stays open.

## Existing leads

1. Confirm the database target and Liberty HighLevel location. Use the existing GHL read credentials. Run `npx tsx scripts/reconcile-meta-leads.ts` to preview. Add `--local-only` to skip all provider reads.
2. Check the request IDs, proposed fields and ownership flags. Matched email counts include already retained evidence. Investigate skipped identities and history warnings separately. Exit 2 signals partial results requiring attention. One provider failure does not prevent independent local corrections.
3. Only during approved rollout, run the same command with `--apply`. This writes to the CRM only. Repeat preview and inspect the contact timeline, linked deal and open review. Audit entries use `meta_lead_reconciled`. A later bounce updates imported evidence and does not erase historical sent time.

## Older leads without an owner

The intake recovery worker gives unowned Meta leads to Scott once, on the first tick after a release that contains `assignUnownedMetaLeadsOnce`. It fills empty owners only, skips any contact with an open deal that belongs to somebody else, approves nothing and reads no provider. The result is recorded in the `meta_lead_owner_pass` system setting, and each lead gets a `meta_lead_owner_assigned` audit entry.

## Ongoing history

Enable `META_LEAD_HISTORY_ENABLED=true` on the existing intake recovery worker only after checking the preview. This periodically applies reconciliation across existing and new eligible records. Disable the flag and restart to stop scheduled processing. The manual command is independent of the flag.

Only matching outbound email metadata is retained. Missing or ambiguous recipient evidence requires review. A sent message does not prove delivery, response or a personal conversation. No messages are sent and consent is unchanged.

Use `TZ=UTC npx tsx scripts/run-meta-native.ts` for disposable PostgreSQL tests with simulated HighLevel responses.

## Historical identity and pending email

Older authenticated submissions with a true phoneProvided flag but no submittedPhone require a live Liberty HighLevel match on the original email and current normalized ten-digit phone. A conflicting stored link, duplicate CRM identity, missing provider result or explicit phone mismatch prevents this fallback. Local-only runs skip those legacy submissions. Original submissions are never rewritten.

A sent outbound thread with exactly one matching pending outbound email adds an unconfirmed-attempt note to an eligible open review. The preview reports pendingAttempts and wouldAnnotateReview. No successful email event or last-contact date is recorded from pending evidence. A subsequent individual status replaces the provisional note. Already retained outcomes take precedence over stale pending responses.
