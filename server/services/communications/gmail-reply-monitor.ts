import { sql } from "drizzle-orm";
import { SCOTT_GMAIL_ADDRESS } from "@shared/scott-gmail";
import { db } from "../../db";
import { getGmailReaderClient, readGmailSenderEvidence } from "../gmail-oauth";
import { mailboxFingerprint, pollMailboxOnce, type ReaderStatus } from "../gmail-mailbox-reader";
import { recoverGmailMetadata } from "./gmail-metadata-recovery";
import { CommunicationError } from "./recovery-store";

export type ReplyMonitorResult = {
  status: ReaderStatus | "scanning" | "catchup";
  code?: string;
  scanned?: number;
  hasMore?: boolean;
};

/** One read-only provider page or bounded history poll. Never opens a reader,
 * initializes a cursor to today, starts the warm tick or reads private timeline data. */
export async function runGmailReplyMonitorTick(
  deps = { getClient: getGmailReaderClient, now: () => new Date() },
): Promise<ReplyMonitorResult> {
  try {
    const { account } = await readGmailSenderEvidence();
    if (account !== SCOTT_GMAIL_ADDRESS) return { status: "closed", code: "MAILBOX_NOT_CONFIGURED" };
    const { rows } = await db.execute<{
      id: string; authEpoch: number; accountVersion: number; state: string;
      account_fingerprint: string | null; history_cursor: string | null; version: number;
    }>(sql`
      SELECT u.id, u.auth_epoch AS "authEpoch", u.account_version AS "accountVersion",
             s.state, s.account_fingerprint, s.history_cursor, coalesce(r.version, 0) AS version
      FROM gmail_mailbox_reader_state s
      JOIN users u ON lower(u.email) = s.account_email AND u.role = 'admin' AND u.account_state = 'active'
      LEFT JOIN crm_gmail_metadata_recovery r USING (account_email)
      WHERE s.account_email = ${account} AND s.state IN ('active','needs_resync')
      LIMIT 2
    `);
    if (rows.length !== 1) return { status: "closed", code: "READER_OR_OWNER_UNAVAILABLE" };
    const { id, authEpoch, accountVersion, state, account_fingerprint, history_cursor, version } = rows[0];
    if (account_fingerprint !== mailboxFingerprint(account)) return { status: "unavailable", code: "MAILBOX_ACCOUNT_CHANGED" };
    const actor = { id, authEpoch, accountVersion };
    if (state === "needs_resync") {
      const page = await recoverGmailMetadata(actor, { accountId: account, expectedVersion: version }, deps, true);
      return { status: page.state, scanned: page.scanned, hasMore: true };
    }
    if (!history_cursor) return { status: "unavailable", code: "READER_CURSOR_MISSING" };
    const result = await pollMailboxOnce({ ...deps, monitorOwner: actor, coalesceRecent: true });
    return { status: result.status, code: result.code, scanned: result.messages,
      hasMore: result.code === "HISTORY_CURSOR_EXPIRED" || result.hasMore === true };
  } catch (error) {
    const code = error instanceof CommunicationError ? error.code : "GMAIL_MONITOR_READ_FAILED";
    return { status: code === "READER_LEASED_ELSEWHERE" ? "leased_elsewhere" : "error", code };
  }
}
