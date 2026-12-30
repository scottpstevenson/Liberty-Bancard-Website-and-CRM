import { SCOTT_GMAIL_ADDRESS, GMAIL_MESSAGE_ID } from "@shared/scott-gmail";
import type { WorkActor } from "./work-item-command";
import {mirrorNativeReadCheckpoint} from './communications/native-checkpoint';
/**
 * Gmail mailbox reader for the website warm lane. Read-only, default CLOSED, single-leased. Historical recovery uses the separately authorized metadata resync.
 *
 * What it proves: that replies, bounces and automatic replies to the connected mailbox are being observed (the reply
 * path proof the lane requires before any send), and it applies stop/bounce evidence to active warm admissions.
 * What it never does: send, delete, label, mark read, or read message bodies (metadata headers only).
 *
 * Cursor rule: the history cursor advances only after every message of the page batch is durably applied (or recorded
 * as unapplied evidence). A failure leaves the cursor in place; replays are idempotent through the unique evidence key.
 */
import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { getGmailReaderClient, readGmailSenderEvidence } from "./gmail-oauth";
import { recordInboundEventInTx } from "./communication-events";
import {
  classifyMailboxMessage,
  extractAddress,
  extractAddresses,
  mailboxEvidenceHash,
  type MailboxClassification,
  type MailboxMessageHeaders,
} from "./website-email-contracts";
import { revokeAdmissionInTx, rowsOf, type Exec } from "./website-email-lane-store";
import { lockForContact, settleAcceptedInTx } from "./website-email-runtime";

export const GMAIL_READ_OPTIONS = { timeout: 12_000, retry: false } as const;
export const READER_LEASE_MS = 5 * 60 * 1000;
const MAX_HISTORY_PAGES = 5;
export const METADATA_HEADERS = ["From", "To", "Delivered-To", "Subject", "Message-ID", "In-Reply-To", "References", "Auto-Submitted", "Precedence", "X-Autoreply", "X-Failed-Recipients", "Content-Type"];

export type ReaderStatus =
  | "closed"
  | "leased_elsewhere"
  | "recently_polled"
  | "unavailable"
  | "needs_resync"
  | "initialized"
  | "polled"
  | "error";

export interface ReaderTally {
  status: ReaderStatus;
  code?: string;
  messages: number;
  hasMore?: boolean;
  applied: number;
  unapplied: number;
  duplicates: number;
  ignored: number;
}

const tally = (status: ReaderStatus, code?: string): ReaderTally => ({ status, code, messages: 0, applied: 0, unapplied: 0, duplicates: 0, ignored: 0 });

export interface ReaderGmail {
  users: {
    getProfile(args: { userId: string }, options?: typeof GMAIL_READ_OPTIONS): Promise<{ data: { historyId?: string | null; emailAddress?: string | null } }>;
    history: { list(args: Record<string, unknown>, options?: typeof GMAIL_READ_OPTIONS): Promise<{ data: { history?: Array<{ id?: string | null; messagesAdded?: Array<{ message?: { id?: string | null; labelIds?: string[] | null } }> }>; historyId?: string | null; nextPageToken?: string | null } }> };
    messages: { get(args: Record<string, unknown>, options?: typeof GMAIL_READ_OPTIONS): Promise<{ data: { id?: string | null; threadId?: string | null; labelIds?: string[] | null; internalDate?: string | null; payload?: { headers?: Array<{ name?: string | null; value?: string | null }> } } }> };
  };
}

export interface ReaderDeps {
  getClient: () => Promise<{ ok: true; gmail: unknown; account: string } | { ok: false; code: string }>;
  now: () => Date;
  /** The history worker must still own the same account it selected. */
  monitorOwner?: WorkActor;
  coalesceRecent?: boolean;
}

const defaultDeps = (): ReaderDeps => ({ getClient: getGmailReaderClient as ReaderDeps["getClient"], now: () => new Date() });

export const mailboxFingerprint = (account: string) => createHash("sha256").update(`gmail-account:${account.toLowerCase()}`).digest("hex");

/** Include the current OAuth binding and actor generation in each monitor fence. */
export function readerAuthority(account: string, actor: WorkActor) {
  return sql`EXISTS (SELECT 1 FROM system_settings WHERE key='gmail_oauth_email' AND lower(value #>> '{}')=${account})
    AND NOT EXISTS (SELECT 1 FROM crm_communication_accounts WHERE source='gmail' AND account_id=${account}
      AND (direction NOT IN ('read','bidirectional') OR state<>'active' OR (owner_user_id IS NOT NULL AND owner_user_id<>${actor.id})))
    AND NOT EXISTS (SELECT 1 FROM users WHERE lower(email)=${account} AND role='admin' AND account_state='active' AND id<>${actor.id})
    AND EXISTS (SELECT 1 FROM users WHERE id=${actor.id} AND role='admin' AND account_state='active'
      AND lower(email)=${account} AND auth_epoch=${actor.authEpoch} AND account_version=${actor.accountVersion ?? null})`;
}

// ── Admin controls ───────────────────────────────────────────────────────────

/** Open the reader for the connected account. The first poll initializes the cursor to "now": nothing earlier is read. */
export async function openMailboxReader(): Promise<{ ok: true; account: string } | { ok: false; code: "GMAIL_NOT_CONNECTED" }> {
  const { account } = await readGmailSenderEvidence();
  if (!account) return { ok: false, code: "GMAIL_NOT_CONNECTED" };
  await db.execute(sql`
    INSERT INTO gmail_mailbox_reader_state (account_email, state, account_fingerprint, updated_at)
    VALUES (${account}, 'active', ${mailboxFingerprint(account)}, now())
    ON CONFLICT (account_email) DO UPDATE
      SET state = 'active', history_cursor = NULL, last_error = NULL, lease_token = NULL, lease_expires_at = NULL,
      phase7_generation=gen_random_uuid(),phase7_history_complete=false,last_success_at=NULL,
          account_fingerprint = ${mailboxFingerprint(account)}, updated_at = now()
    WHERE gmail_mailbox_reader_state.state <> 'active'
       OR gmail_mailbox_reader_state.account_fingerprint IS DISTINCT FROM EXCLUDED.account_fingerprint
  `);
  return { ok: true, account };
}

export async function closeMailboxReader(): Promise<{ ok: boolean }> {
  const { account } = await readGmailSenderEvidence();
  if (!account) return { ok: false };
  await db.execute(sql`UPDATE gmail_mailbox_reader_state SET state = 'closed', lease_token = NULL, lease_expires_at = NULL, updated_at = now() WHERE account_email = ${account}`);
  return { ok: true };
}

export async function readMailboxReaderStatus(): Promise<{ account: string | null; state: string; lastSuccessAt: string | null; lastError: string | null; hasCursor: boolean; unappliedEvidence: number }> {
  const { account } = await readGmailSenderEvidence();
  if (!account) return { account: null, state: "closed", lastSuccessAt: null, lastError: null, hasCursor: false, unappliedEvidence: 0 };
  const row = rowsOf<any>(await db.execute(sql`SELECT state, last_success_at, last_error, history_cursor FROM gmail_mailbox_reader_state WHERE account_email = ${account}`))[0];
  const unapplied = rowsOf<{ n: string }>(await db.execute(sql`SELECT count(*)::text AS n FROM website_inbound_evidence WHERE account_email = ${account} AND state = 'unapplied'`))[0];
  return {
    account,
    state: row?.state ?? "closed",
    lastSuccessAt: row?.last_success_at ? new Date(row.last_success_at).toISOString() : null,
    lastError: row?.last_error ?? null,
    hasCursor: Boolean(row?.history_cursor),
    unappliedEvidence: Number(unapplied?.n ?? 0),
  };
}

// ── Message application ──────────────────────────────────────────────────────

type MessageMeta = { providerMessageId: string; threadId: string | null; labelIds: string[]; receivedAt: Date | null; headers: MailboxMessageHeaders };

export function headersFrom(raw: Array<{ name?: string | null; value?: string | null }> | undefined, labelIds: string[]): MailboxMessageHeaders {
  const get = (name: string) => {
    const fields = raw?.filter(h => (h.name ?? "").toLowerCase() === name.toLowerCase());
    if ((name === "From" || name === "Message-ID") && fields?.length !== 1) return null;
    return fields?.[0]?.value ?? null;
  };
  return {
    from: get("From"), subject: get("Subject"), messageId: get("Message-ID"), inReplyTo: get("In-Reply-To"), references: get("References"),
    autoSubmitted: get("Auto-Submitted"), precedence: get("Precedence"), xAutoreply: get("X-Autoreply"), xFailedRecipients: get("X-Failed-Recipients"),
    contentType: get("Content-Type"), labelIds,
  };
}

async function receiptsForRfcIds(tx: Exec, account: string, ids: readonly string[]) {
  if (ids.length === 0) return [];
  return rowsOf<{ id: number; contact_id: number; admission_id: number; outcome: string; rfc_message_id: string }>(await tx.execute(sql`
    SELECT id, contact_id, admission_id, outcome, rfc_message_id FROM website_email_send_receipts
    WHERE lower(provider_account) = ${account.toLowerCase()} AND contact_id IS NOT NULL AND lower(rfc_message_id) IN (${sql.join(ids.map((id) => sql`${id.toLowerCase()}`), sql`, `)})
  `));
}

async function activeAdmissionContactsForAddress(tx: Exec, address: string | null, account: string, receivedAt: Date | null): Promise<number[]> {
  if (!address) return [];
  return rowsOf<{ id: number }>(await tx.execute(sql`
    SELECT DISTINCT a.contact_id AS id FROM website_lifecycle_admissions a JOIN contacts c ON c.id = a.contact_id
    JOIN website_lifecycle_config_revisions cfg ON cfg.id = a.config_revision_id
    WHERE a.state = 'active' AND lower(c.email) = ${address.toLowerCase()}
      AND lower(cfg.sender_account)=${account.toLowerCase()} AND a.created_at<=${receivedAt}
  `)).map((r) => Number(r.id));
}

async function insertEvidence(tx: Exec, account: string, meta: MessageMeta, kind: MailboxClassification["kind"], state: "applied" | "unapplied", reason: string, receiptId: number | null, contactId: number | null) {
  return rowsOf<{ id: number }>(await tx.execute(sql`
    INSERT INTO website_inbound_evidence
      (account_email, provider_message_id, thread_id, rfc_message_id, kind, state, reason, send_receipt_id, contact_id, evidence_hash, received_at)
    VALUES (${account}, ${meta.providerMessageId}, ${meta.threadId}, ${meta.headers.messageId}, ${kind}, ${state}, ${reason}, ${receiptId}, ${contactId},
            ${mailboxEvidenceHash({ account, providerMessageId: meta.providerMessageId, kind, messageId: meta.headers.messageId })}, ${meta.receivedAt})
    ON CONFLICT (account_email, provider_message_id) DO NOTHING
    RETURNING id
  `))[0] ?? null;
}

export type ApplyOutcome = "applied" | "unapplied" | "duplicate" | "ignored";

/** Apply one classified message in its own transaction. Exported for the disposable certification. */
export async function applyMailboxMessage(account: string, meta: MessageMeta, now: Date = new Date()): Promise<ApplyOutcome> {
  const cls = classifyMailboxMessage(meta.headers);
  const untrustedFolder = meta.labelIds.some(label => label === "SPAM" || label === "TRASH");
  if (untrustedFolder && cls.fromSentFolder) return "ignored";
  const known = await db.execute(sql`SELECT 1 FROM website_inbound_evidence WHERE account_email = ${account} AND provider_message_id = ${meta.providerMessageId}`);
  if (rowsOf(known).length > 0) return "duplicate";

  // Resolve correlation outside the write transaction to learn which contact(s) to lock.
  const ownIds = cls.fromSentFolder && meta.headers.messageId ? [meta.headers.messageId] : cls.ourRfcIds;
  const preReceipts = await receiptsForRfcIds(db, account, ownIds);
  const preContacts = new Set<number>(preReceipts.map((r) => Number(r.contact_id)));
  if (!cls.fromSentFolder && (cls.kind === "reply" || cls.kind === "other")) {
    for (const id of await activeAdmissionContactsForAddress(db, cls.fromAddress, account, meta.receivedAt)) preContacts.add(id);
  }
  if (cls.kind === "bounce") {
    for (const addr of cls.failedRecipients) for (const id of await activeAdmissionContactsForAddress(db, addr, account, meta.receivedAt)) preContacts.add(id);
  }

  if (cls.fromSentFolder && preReceipts.length === 0) return "ignored";

  // A recovery scan can reach mail that predates today's admissions. Only
  // admissions already active for this mailbox at receipt time can be stopped.
  const stop = async (tx: Exec, contactId: number, reason: string) => {
    const admissions = rowsOf<{ id: number }>(await tx.execute(sql`
      SELECT a.id FROM website_lifecycle_admissions a
      JOIN website_lifecycle_config_revisions cfg ON cfg.id=a.config_revision_id
      WHERE a.contact_id=${contactId} AND a.state='active' AND lower(cfg.sender_account)=${account.toLowerCase()}
        AND a.created_at<=${meta.receivedAt}
    `));
    for (const a of admissions) await revokeAdmissionInTx(tx, Number(a.id), reason);
  };

  return db.transaction(async (tx): Promise<ApplyOutcome> => {
    for (const contactId of [...preContacts].sort((a, b) => a - b)) await lockForContact(tx, contactId);
    const receipts = await receiptsForRfcIds(tx, account, ownIds);
    const receipt = receipts[0] ?? null;

    if (cls.fromSentFolder) {
      const row = await insertEvidence(tx, account, meta, "other", "applied", receipt!.outcome === "uncertain" ? "SENT_COPY_SETTLED_UNCERTAIN" : "SENT_COPY_MATCHED", Number(receipt!.id), Number(receipt!.contact_id));
      if (!row) return "duplicate";
      if (receipt!.outcome === "uncertain") await settleAcceptedInTx(tx, Number(receipt!.id), { messageId: meta.providerMessageId, threadId: meta.threadId }, now, null);
      return "applied";
    }

    if (cls.kind === "auto_reply") {
      const row = await insertEvidence(tx, account, meta, "auto_reply", "applied", "AUTO_REPLY_EVIDENCE_ONLY", receipt ? Number(receipt.id) : null, receipt ? Number(receipt.contact_id) : null);
      return row ? "applied" : "duplicate";
    }

    if (cls.kind === "bounce") {
      const contactIds = new Set<number>(receipts.map((r) => Number(r.contact_id)));
      for (const addr of cls.failedRecipients) for (const id of await activeAdmissionContactsForAddress(tx, addr, account, meta.receivedAt)) contactIds.add(id);
      if (contactIds.size === 0) {
        const row = await insertEvidence(tx, account, meta, "bounce", "unapplied", cls.failedRecipients.length ? "NO_MATCHING_ADMISSION" : "BOUNCE_RECIPIENT_UNKNOWN", null, null);
        return row ? "unapplied" : "duplicate";
      }
      const row = await insertEvidence(tx, account, meta, "bounce", "applied", "BOUNCE_REVOKED_ADMISSIONS", receipt ? Number(receipt.id) : null, [...contactIds][0]);
      if (!row) return "duplicate";
      for (const contactId of contactIds) {
        await stop(tx, contactId, "BOUNCE_EVIDENCE");
      }
      return "applied";
    }

    // reply, or an uncorrelated message from an address that has an active admission (conservative: stop the journey)
    const contactIds = new Set<number>(receipts.map((r) => Number(r.contact_id)));
    if (contactIds.size === 0) for (const id of await activeAdmissionContactsForAddress(tx, cls.fromAddress, account, meta.receivedAt)) contactIds.add(id);
    if (contactIds.size === 0) {
      const row = await insertEvidence(tx, account, meta, cls.kind === "reply" ? "reply" : "other", "unapplied", cls.kind === "reply" ? "REPLY_RECEIPT_NOT_FOUND" : "NO_CORRELATION", null, null);
      return row ? "unapplied" : "duplicate";
    }
    const primary = [...contactIds][0];
    // Even a single active admission may belong to a shared address. Keep
    // the conservative stop without attaching private mail to any candidate.
    const matches = rowsOf<{id: number; eligible: boolean}>(await tx.execute(sql`
      SELECT id, archived_at IS NULL AND record_class='production' AS eligible
      FROM contacts WHERE lower(btrim(email))=${cls.fromAddress} LIMIT 2 FOR SHARE
    `));
    if (untrustedFolder || contactIds.size !== 1 || extractAddresses(meta.headers.from).length !== 1 ||
        matches.length !== 1 || !matches[0].eligible || Number(matches[0].id) !== primary) {
      const reason = untrustedFolder ? "REPLY_UNTRUSTED_FOLDER" : "REPLY_IDENTITY_CONFLICT";
      const held = await insertEvidence(tx, account, meta, "reply", "unapplied", reason, null, null);
      if (!held) return "duplicate";
      for (const contactId of contactIds) {
        await stop(tx, contactId, reason);
      }
      return "unapplied";
    }
    const row = await insertEvidence(tx, account, meta, "reply", "applied", receipt ? "REPLY_CORRELATED_BY_MESSAGE_ID" : "REPLY_CORRELATED_BY_ADDRESS", receipt ? Number(receipt.id) : null, primary);
    if (!row) return "duplicate";
    for (const contactId of contactIds) {
      await recordInboundEventInTx(tx as never, {
        contactId,
        channel: "email",
        provider: "gmail",
        subject: meta.headers.subject,
        status: "received",
        automationStopped: true,
        automationStopReason: "website_warm_reply",
        externalMessageId: meta.providerMessageId,
        metadata: { providerAccountId: mailboxFingerprint(account), nativeAccountId: account, nativeMessageId: meta.providerMessageId,
          nativeThreadId: meta.threadId, websiteLifecycle: { evidenceId: Number(row.id), receiptId: receipt ? Number(receipt.id) : null } },
        occurredAt: meta.receivedAt ?? now,
      } as never);
      await stop(tx, contactId, "REPLY_RECEIVED");
    }
    return "applied";
  });
}

/** A message can disappear between listing and fetching it. Preserve one
 * review per exact ID, with no invented sender, direction or reply evidence. */
export async function recordMissingMetadata(tx: Exec, account: string, id: string, anchorHistoryId: string) {
  const inserted = await tx.execute(sql`INSERT INTO crm_communication_reviews(source,account_id,kind,record_key,reason,expected_version,details)
    SELECT 'gmail',${account},'repair',${"metadata-missing:" + id},'PROVIDER_METADATA_MESSAGE_NOT_FOUND',version,
      ${JSON.stringify({ nativeMessageId: id, anchorHistoryId, metadataUnavailable: true })}::jsonb
    FROM crm_communication_accounts WHERE source='gmail' AND account_id=${account}
    ON CONFLICT(source,account_id,kind,record_key) WHERE state='open' DO NOTHING RETURNING id`);
  if (inserted.rows.length) await tx.execute(sql`UPDATE crm_communication_accounts SET excluded=excluded+1 WHERE source='gmail' AND account_id=${account}`);
}

// ── Poll ─────────────────────────────────────────────────────────────────────

/** Shared native receipt application for incremental history and metadata recovery. */
export async function applyReaderMetadata(account:string,msg:Awaited<ReturnType<ReaderGmail["users"]["messages"]["get"]>>,id:string,now:Date){
 const labelIds=msg.data.labelIds??[];
 if(labelIds.includes("DRAFT"))return "ignored";
 const timestamp=Number(msg.data.internalDate);
 const meta:MessageMeta={providerMessageId:id,threadId:msg.data.threadId??null,labelIds,
  receivedAt:timestamp>0 && Number.isFinite(new Date(timestamp).getTime())?new Date(timestamp):null,
  headers:headersFrom(msg.data.payload?.headers,labelIds)};
 // A lead who answers, or a colleague who answers them, ends that lead's automatic follow-ups.
 const {noteLeadMail,mailRecipients}=await import('./lead-followup');
 await noteLeadMail({messageId:id,rfcId:meta.headers.messageId,at:meta.receivedAt,to:mailRecipients(msg.data.payload?.headers),classification:classifyMailboxMessage(meta.headers)});
// Spam and Trash may still warrant a conservative suppression. Never let
// them qualify a campaign response or create a canonical private message.
if (labelIds.some(label => label === "SPAM" || label === "TRASH")) return applyMailboxMessage(account, meta, now);
const {ingestPhase7MailboxReceipt}=await import('./phase7-feedback');
await ingestPhase7MailboxReceipt(account,meta);
const { recordSfpSalesReply } = await import("./sfp-sales-reply");
const salesResult = await recordSfpSalesReply(account, {
  ...meta,
  recipientHeaders: (msg.data.payload?.headers ?? [])
    .filter((header) => /^(to|delivered-to)$/i.test(header.name ?? ""))
    .map((header) => header.value ?? null),
}, now);
return salesResult === "ignored" ? await applyMailboxMessage(account, meta, now) : salesResult;
}

export async function pollMailboxOnce(overrides: Partial<ReaderDeps> = {}): Promise<ReaderTally> {
  const deps = { ...defaultDeps(), ...overrides };
  const { account } = await readGmailSenderEvidence();
  if (!account) return tally("closed", "GMAIL_NOT_CONNECTED");
  if (deps.monitorOwner && account !== SCOTT_GMAIL_ADDRESS) return tally("closed", "MAILBOX_ACCOUNT_CHANGED");
  // Both schedules enter here. Scott's authorization is a mailbox property,
  // never an optional capability supplied by the caller.
  const scott = account === SCOTT_GMAIL_ADDRESS;
  let authority = sql`TRUE`;
  if (scott) {
    const owners = rowsOf<WorkActor>(await db.execute(sql`SELECT id, auth_epoch AS "authEpoch", account_version AS "accountVersion"
      FROM users WHERE lower(email)=${account} AND role='admin' AND account_state='active' LIMIT 2`));
    const owner = owners[0];
    if (owners.length !== 1 || (deps.monitorOwner && (owner.id !== deps.monitorOwner.id ||
        owner.authEpoch !== deps.monitorOwner.authEpoch || owner.accountVersion !== deps.monitorOwner.accountVersion)))
      return tally("unavailable", "READER_OR_OWNER_UNAVAILABLE");
    authority = sql`${readerAuthority(account, owner)} AND account_fingerprint=${mailboxFingerprint(account)}`;
  }
  const state = rowsOf(await db.execute(sql`
    SELECT state, history_cursor, last_success_at, phase7_history_complete, xmin::text AS row_version,
      (${authority}) AS authorized,
      (last_error IS NULL AND phase7_history_complete AND history_cursor IS NOT NULL
        AND last_success_at > clock_timestamp() - interval '30 seconds') AS recent
    FROM gmail_mailbox_reader_state WHERE account_email = ${account}`))[0];
  if (!state || state.state !== "active") return tally(state?.state === "needs_resync" ? "needs_resync" : "closed");
  if (!state.authorized) return tally("unavailable", "READER_OR_OWNER_UNAVAILABLE");
  if (scott && !state.history_cursor && (deps.monitorOwner || state.last_success_at || state.phase7_history_complete))
    return tally("unavailable", "READER_CURSOR_MISSING");
  // The two minute-based schedules can be offset. A completed healthy poll
  // covers both, but an interrupted page or recovery must continue immediately.
  if (scott && deps.coalesceRecent && state.recent) return tally("recently_polled");

  const now = deps.now();
  const token = randomUUID();
  const claimed = rowsOf(await db.execute(sql`
    UPDATE gmail_mailbox_reader_state SET lease_token = ${token}, lease_expires_at = ${new Date(now.getTime() + READER_LEASE_MS)}, updated_at = now()
    WHERE account_email = ${account} AND state = 'active' AND ${authority}
      AND ${scott ? sql`xmin::text=${state.row_version}` : sql`TRUE`}
      AND (lease_token IS NULL OR lease_expires_at < ${now})
    RETURNING history_cursor, account_fingerprint
  `))[0];
  if (!claimed) return tally("leased_elsewhere");

  const lease = () => sql`account_email=${account} AND state='active' AND lease_token=${token}
    AND lease_expires_at>${deps.now()} AND ${authority}`;
  const validLease = async () => rowsOf(await db.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE ${lease()}`)).length === 1;
  const release = (extra: ReturnType<typeof sql>) => db.transaction(async tx=>{
    const result=await tx.execute(sql`UPDATE gmail_mailbox_reader_state SET ${extra}, lease_token = NULL, lease_expires_at = NULL, updated_at = now()
      WHERE ${lease()} RETURNING history_cursor,last_success_at,last_error,state`);
    const row=result.rows[0] as any;
    if(row)await mirrorNativeReadCheckpoint(tx,'gmail',account,{cursor:row.history_cursor??null,lastSuccessAt:row.last_success_at?new Date(row.last_success_at).toISOString():null,lastError:row.last_error??(row.state==='needs_resync'?'NATIVE_RESYNC_REQUIRED':null)});
    return Boolean(row);
  });
  const fail = async (code: string, status: ReaderStatus = "unavailable", needsResync = false): Promise<ReaderTally> => {
    if (!await release(needsResync ? sql`state = 'needs_resync', phase7_history_complete=false, last_error = ${code}` : sql`last_error = ${code}`))
      return tally("error", "READER_LEASE_LOST");
    return tally(status, code);
  };

  if (claimed.account_fingerprint && claimed.account_fingerprint !== mailboxFingerprint(account)) return fail("MAILBOX_ACCOUNT_CHANGED", "needs_resync", true);

  let readingHistory = false;
  try {
    const client = await deps.getClient();
    if (!client.ok) return fail(client.code);
    if (client.account.toLowerCase() !== account) return fail("MAILBOX_ACCOUNT_CHANGED", "needs_resync", true);
    const gmail = client.gmail as ReaderGmail;
    const profile = account === SCOTT_GMAIL_ADDRESS || !claimed.history_cursor
      ? await gmail.users.getProfile({ userId: "me" }, GMAIL_READ_OPTIONS) : null;
    if (account === SCOTT_GMAIL_ADDRESS && profile?.data.emailAddress?.toLowerCase() !== account)
      return fail("MAILBOX_PROFILE_MISMATCH");
    if (scott && !/^\d+$/.test(profile?.data.historyId ?? "")) return fail("PROFILE_HISTORY_ID_MISSING", "error");
    if (!claimed.history_cursor) {
      const historyId = profile?.data.historyId;
      if (!historyId) return fail("PROFILE_HISTORY_ID_MISSING", "error");
      if (!await release(sql`history_cursor = ${String(historyId)}, account_fingerprint = ${mailboxFingerprint(account)}, last_success_at = now(), last_error = NULL,phase7_history_complete=true`)) return tally("error", "READER_LEASE_LOST");
      return tally("initialized");
    }

    const out = tally("polled");
    const startHistoryId = String(claimed.history_cursor);
    if (scott && !/^\d+$/.test(startHistoryId)) return fail("INVALID_HISTORY_CURSOR", "error");
    let cursor = startHistoryId;
    let pageToken: string | undefined;
    for (let page = 0; page < MAX_HISTORY_PAGES; page++) {
      if (!await validLease()) return tally("error", "READER_LEASE_LOST");
      readingHistory = true;
      // Gmail page tokens continue the original history query. The durable cursor is for the next poll.
      const res = await gmail.users.history.list({ userId: "me", startHistoryId, historyTypes: ["messageAdded"], maxResults: 100, ...(pageToken ? { pageToken } : {}) }, GMAIL_READ_OPTIONS);
      readingHistory = false;
      const added = new Map<string, string[]>();
      let lastRecordId: string | null = null;
      for (const h of res.data.history ?? []) {
        if (scott && (!h.id || !/^\d+$/.test(h.id) || BigInt(h.id) <= BigInt(lastRecordId ?? cursor)))
          return fail("INVALID_HISTORY_PAGE", "error");
        if (h.id) lastRecordId = h.id;
        if (scott && h.messagesAdded?.some(m => !m.message?.id || !GMAIL_MESSAGE_ID.test(m.message.id)))
          return fail("INVALID_HISTORY_MESSAGE", "error");
        for (const m of h.messagesAdded ?? []) if (m.message?.id) added.set(m.message.id, m.message.labelIds ?? []);
      }
      if (scott && (added.size > 100 || (res.data.nextPageToken
        ? !lastRecordId || res.data.nextPageToken === pageToken
        : !res.data.historyId || !/^\d+$/.test(res.data.historyId) || BigInt(res.data.historyId) < BigInt(lastRecordId ?? cursor))))
        return fail("INVALID_HISTORY_PAGE", "error");
      out.messages += added.size;
      for (const [id] of added) {
        if (!await validLease()) return tally("error", "READER_LEASE_LOST");
        const msg = await gmail.users.messages.get({ userId: "me", id, format: "metadata", metadataHeaders: METADATA_HEADERS }, GMAIL_READ_OPTIONS)
          .catch(error => {
            if (!scott || Number(error?.response?.status ?? error?.code) !== 404) throw error;
            return null;
          });
        if (!msg) {
          const recorded = await db.transaction(async tx => {
            const locked = await tx.execute(sql`SELECT 1 FROM gmail_mailbox_reader_state WHERE ${lease()} FOR UPDATE`);
            if (!locked.rows.length) return false;
            await mirrorNativeReadCheckpoint(tx, "gmail", account, { cursor, lastSuccessAt: null, lastError: "METADATA_RECOVERY_CATCHUP_REQUIRED" });
            await recordMissingMetadata(tx, account, id, cursor);
            return true;
          });
          if (!recorded) return tally("error", "READER_LEASE_LOST");
          out.unapplied++;
          continue;
        }
        if (!await validLease()) return tally("error", "READER_LEASE_LOST");
        if (account === SCOTT_GMAIL_ADDRESS && msg.data.id !== id) return fail("GMAIL_MESSAGE_ID_MISMATCH", "error");
        const result = await applyReaderMetadata(account,msg,id,deps.now());
        if (result === "applied") out.applied++;
        else if (result === "unapplied") out.unapplied++;
        else if (result === "duplicate") out.duplicates++;
        else out.ignored++;
      }
      // Every message of this page is durably applied or recorded as evidence: only now may the cursor move.
      pageToken = res.data.nextPageToken ?? undefined;
      cursor = pageToken ? (lastRecordId ?? cursor) : String(res.data.historyId ?? lastRecordId ?? cursor);
      const saved = await db.execute(sql`UPDATE gmail_mailbox_reader_state SET history_cursor = ${cursor},
        phase7_history_complete=false, updated_at = now() WHERE ${lease()} RETURNING 1`);
      if (!saved.rows.length) return tally("error", "READER_LEASE_LOST");
      if (!pageToken) break;
    }
    // A remaining page token is fine: the cursor already sits at the last durably applied record, so the next tick continues.
    if (!await release(sql`history_cursor = ${cursor}, last_success_at = now(),
      last_error = ${pageToken ? "METADATA_RECOVERY_CATCHUP_REQUIRED" : null},phase7_history_complete=${!pageToken}`))
      return tally("error", "READER_LEASE_LOST");
    out.hasMore = Boolean(pageToken);
    return out;
  } catch (error) {
    const status = Number((error as { code?: unknown; response?: { status?: unknown } })?.response?.status ?? (error as { code?: unknown })?.code);
    // 404 on a history id means Google no longer holds the cursor. Never guess a range or backfill: require a resync.
    if (status === 404 && readingHistory) return fail("HISTORY_CURSOR_EXPIRED", "needs_resync", true);
    if (status === 404) return fail("GMAIL_MESSAGE_UNAVAILABLE", "error");
    if (status === 401 || status === 403) return fail("GMAIL_READ_ACCESS_REFUSED", "unavailable");
    return fail("GMAIL_READ_FAILED", "error");
  }
}

/** Test helper: the sender address a reply claims, normalized. */
export const replySenderAddress = (headers: MailboxMessageHeaders) => extractAddress(headers.from);
