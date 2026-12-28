import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { GMAIL_MESSAGE_ID, SCOTT_GMAIL_ADDRESS } from "@shared/scott-gmail";
import { db } from "../../db";
import type { WorkActor } from "../work-item-command";
import { getGmailReaderClient, readGmailSenderEvidence } from "../gmail-oauth";
import { applyReaderMetadata, mailboxFingerprint, readerAuthority, READER_LEASE_MS, GMAIL_READ_OPTIONS, METADATA_HEADERS, recordMissingMetadata } from "../gmail-mailbox-reader";
import { mirrorNativeReadCheckpoint } from "./native-checkpoint";
import { CommunicationError } from "./recovery-store";

const inputSchema = z.object({ accountId: z.string().email().max(254), expectedVersion: z.number().int().nonnegative() }).strict();
const statusOf = (e: unknown) => {
  const error = e as { response?: { status?: number }; code?: unknown };
  return Number(error?.response?.status ?? error?.code);
};
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Progress = {
  state: "scanning" | "catchup"; version: number; anchor_history_id: string;
  page_token: string | null; scanned: number;
};
const restart = "METADATA_PAGE_TOKEN_EXPIRED_SCAN_RESTARTED";
const inProgress = "METADATA_RECOVERY_IN_PROGRESS";
const expired = "HISTORY_CURSOR_EXPIRED";
const retryable = new Set([expired, inProgress, restart, "METADATA_RECOVERY_READ_FAILED",
  "GMAIL_READ_ACCESS_REFUSED", "PROFILE_HISTORY_ID_MISSING", "MAILBOX_PROFILE_MISMATCH",
  "INVALID_METADATA_PAGE", "GMAIL_MESSAGE_ID_MISMATCH"]);

/** Resume one metadata page under the same lease as the incremental reader.
 * An expired history cursor always starts a fresh scan, even if an old reader
 * generation left a page token behind. Only incremental catch-up grants readiness. */
export async function recoverGmailMetadata(
  actor: WorkActor, raw: unknown, deps = { getClient: getGmailReaderClient, now: () => new Date() },
  automatic = false,
) {
  const input = inputSchema.parse(raw);
  const account = input.accountId.toLowerCase();
  if ((automatic && account !== SCOTT_GMAIL_ADDRESS) || (await readGmailSenderEvidence()).account !== account)
    throw new CommunicationError(409, "MAILBOX_ACCOUNT_CHANGED");

  const token = randomUUID();
  const fingerprint = mailboxFingerprint(account);
  const lease = () => sql`account_email=${account} AND state='needs_resync' AND lease_token=${token}
    AND lease_expires_at>${deps.now()} AND ${readerAuthority(account, actor)}
    AND (account_fingerprint=${fingerprint} OR (account_fingerprint IS NULL AND ${!automatic}))`;
  const assertLease = async (tx?: Tx) => {
    const row = await (tx ?? db).execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE ${lease()} ${tx ? sql`FOR UPDATE` : sql``}`);
    if (!row.rows.length) throw new CommunicationError(409, "READER_LEASE_LOST");
  };

  const claim = await db.transaction(async tx => {
    const state = (await tx.execute<{
      state: string; last_error: string | null; history_cursor: string | null; account_fingerprint: string | null;
      lease_token: string | null; lease_expires_at: Date | null;
    }>(sql`SELECT * FROM gmail_mailbox_reader_state WHERE account_email=${account} AND ${readerAuthority(account, actor)} FOR UPDATE`)).rows[0];
    if (!state) throw new CommunicationError(404, "COMMUNICATION_CONTEXT_UNAVAILABLE");
    if (state.state !== "needs_resync") throw new CommunicationError(409, "MAILBOX_NOT_AWAITING_RESYNC");
    if ((automatic || state.account_fingerprint !== null) && state.account_fingerprint !== fingerprint)
      throw new CommunicationError(409, "MAILBOX_ACCOUNT_CHANGED");
    if (state.lease_token && (!state.lease_expires_at || new Date(state.lease_expires_at) > deps.now()))
      throw new CommunicationError(409, "READER_LEASED_ELSEWHERE");
    const progress = (await tx.execute<Progress>(sql`SELECT * FROM crm_gmail_metadata_recovery WHERE account_email=${account} FOR UPDATE`)).rows[0];
    if ((progress?.version ?? 0) !== input.expectedVersion) throw new CommunicationError(409, "RECOVERY_VERSION_CONFLICT");
    if (automatic && (!retryable.has(state.last_error ?? "") || (!state.history_cursor && progress?.state !== "scanning")))
      throw new CommunicationError(409, "READER_RESYNC_NOT_AUTHORIZED");
    await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET lease_token=${token},
      lease_expires_at=${new Date(deps.now().getTime() + READER_LEASE_MS)}, phase7_history_complete=false WHERE account_email=${account}`);
    return { progress, fresh: state.last_error === expired || progress?.state !== "scanning" || !progress.page_token };
  });

  let resetPage = false;
  let version = input.expectedVersion;
  try {
    const client = await deps.getClient();
    if (!client.ok) throw new CommunicationError(503, "GMAIL_READ_ACCESS_REFUSED");
    if (client.account.toLowerCase() !== account) throw new CommunicationError(409, "MAILBOX_ACCOUNT_CHANGED");
    const { gmail } = client;
    const profile = await gmail.users.getProfile({ userId: "me" }, GMAIL_READ_OPTIONS);
    if (profile.data.emailAddress?.toLowerCase() !== account) throw new CommunicationError(409, "MAILBOX_PROFILE_MISMATCH");
    const anchor = profile.data.historyId;
    if (!anchor || !/^\d+$/.test(anchor)) throw new CommunicationError(503, "PROFILE_HISTORY_ID_MISSING");
    let progress = claim.progress;
    if (claim.fresh) {
      progress = await db.transaction(async tx => {
        await assertLease(tx);
        const saved = (await tx.execute<Progress>(sql`INSERT INTO crm_gmail_metadata_recovery(account_email,anchor_history_id,state)
          VALUES(${account},${anchor},'scanning')
          ON CONFLICT(account_email) DO UPDATE SET anchor_history_id=excluded.anchor_history_id,page_token=NULL,scanned=0,
            state='scanning',last_error=NULL,version=crm_gmail_metadata_recovery.version+1,updated_at=now()
          WHERE crm_gmail_metadata_recovery.version=${version} RETURNING *`)).rows[0];
        if (!saved) throw new CommunicationError(409, "RECOVERY_VERSION_CONFLICT");
        await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET last_error=${inProgress} WHERE account_email=${account}`);
        return saved;
      });
      version = progress.version;
    }
    await assertLease();
    const page = await gmail.users.messages.list({
      userId: "me", maxResults: 100, includeSpamTrash: true,
      ...(progress.page_token ? { pageToken: progress.page_token } : {}),
    }, GMAIL_READ_OPTIONS).catch(error => {
      // An unrelated 400 (profile, metadata, etc.) must never discard a saved page.
      resetPage = Boolean(progress.page_token) && [400, 404].includes(statusOf(error));
      throw error;
    });
    const more = page.data.nextPageToken ?? null;
    if (more !== null && (!more.trim() || more === progress.page_token)) {
      resetPage = true;
      throw new CommunicationError(503, restart);
    }
    const messages = page.data.messages ?? [];
    if (messages.length > 100 || messages.some(m => !m.id || !GMAIL_MESSAGE_ID.test(m.id)))
      throw new CommunicationError(503, "INVALID_METADATA_PAGE");
    const ids = [...new Set(messages.map(m => m.id!))];
    for (const id of ids) {
      await assertLease();
      const message = await gmail.users.messages.get({
        userId: "me", id, format: "metadata", metadataHeaders: METADATA_HEADERS,
      }, GMAIL_READ_OPTIONS).catch(error => {
        if (statusOf(error) !== 404) throw error;
        return null;
      });
      if (!message) {
        await db.transaction(async tx => {
          await assertLease(tx);
          await mirrorNativeReadCheckpoint(tx, "gmail", account, { cursor: null, lastSuccessAt: null, lastError: inProgress });
          await recordMissingMetadata(tx, account, id, progress.anchor_history_id);
        });
        continue;
      }
      await assertLease();
      if (message.data.id !== id) throw new CommunicationError(503, "GMAIL_MESSAGE_ID_MISMATCH");
      await applyReaderMetadata(account, message, id, deps.now());
    }
    return await db.transaction(async tx => {
      await assertLease(tx);
      const saved = (await tx.execute<Progress>(sql`UPDATE crm_gmail_metadata_recovery SET page_token=${more},scanned=scanned+${ids.length},
        state=${more ? "scanning" : "catchup"},version=version+1,last_error=NULL,updated_at=now()
        WHERE account_email=${account} AND version=${version} AND state='scanning' RETURNING *`)).rows[0];
      if (!saved) throw new CommunicationError(409, "RECOVERY_VERSION_CONFLICT");
      const cursor = more ? null : progress.anchor_history_id;
      const lastError = more ? inProgress : "METADATA_RECOVERY_CATCHUP_REQUIRED";
      await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET state=${more ? "needs_resync" : "active"},history_cursor=${cursor},
        last_error=${lastError},phase7_history_complete=false,lease_token=NULL,lease_expires_at=NULL,updated_at=now()
        WHERE account_email=${account} AND lease_token=${token}`);
      await mirrorNativeReadCheckpoint(tx, "gmail", account, { cursor, lastSuccessAt: null, lastError });
      return { accountId: account, state: saved.state, version: saved.version, scanned: saved.scanned,
        hasMore: Boolean(more), readinessGranted: false, providerWrites: 0 };
    });
  } catch (error) {
    const code = resetPage ? restart : error instanceof CommunicationError ? error.code : "METADATA_RECOVERY_READ_FAILED";
    await db.transaction(async tx => {
      const released = await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET lease_token=NULL,lease_expires_at=NULL,
        last_error=${code},updated_at=now() WHERE ${lease()} RETURNING 1`);
      if (!released.rows.length) return;
      // If identity validation failed before replacing an obsolete generation,
      // its page must never become resumable just because last_error changed.
      const clear = resetPage || (claim.fresh && version === input.expectedVersion);
      await tx.execute(sql`UPDATE crm_gmail_metadata_recovery SET last_error=${code},
        page_token=CASE WHEN ${clear} THEN NULL ELSE page_token END,scanned=CASE WHEN ${clear} THEN 0 ELSE scanned END,
        version=version+CASE WHEN ${clear} THEN 1 ELSE 0 END,updated_at=now() WHERE account_email=${account} AND version=${version}`);
      await mirrorNativeReadCheckpoint(tx, "gmail", account, { cursor: null, lastSuccessAt: null, lastError: code });
    });
    if (resetPage) throw new CommunicationError(503, restart);
    throw error;
  }
}
