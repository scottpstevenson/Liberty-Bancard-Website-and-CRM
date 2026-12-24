import {reconcileCanonicalSentEvidence} from './communications/canonical-sent-evidence';
import {captureSalesMetadata} from './communications/sales-metadata-capture';
import {mirrorNativeReadCheckpoint} from './communications/native-checkpoint';
import { createHash, randomUUID } from "node:crypto";
import { isWarmupSubject, warmupUids } from "./sales-mail-kind";
import { ImapFlow } from "imapflow";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { isSfpSalesAddress } from "./sender-policy";
import { classifyMailboxMessage } from "./website-email-contracts";
import { finalDsnFailures, imapMessageMetadata } from "./sfp-imap-message";
import { recordSfpMailforgeBounce, recordSfpMailforgeReply } from "./sfp-sales-reply";

const PAGE_SIZE = 40;
const MF_RECOVERY_DAYS = 14;
const RECOVERY_VERSION = 4;
const MAX_REPORT_PART_BYTES = 32 * 1024;
const POLL_PROOF_MS = 10 * 60 * 1000;
export const SALES_MESSAGE_HEADERS = ["From", "Subject", "Message-ID", "In-Reply-To", "References", "Auto-Submitted",
  "Precedence", "X-Autoreply", "X-Autorespond", "X-Auto-Reply-From", "X-Failed-Recipients", "Content-Type"];
type FolderCursor = { uidValidity: string; lastUid: number; caughtUp: boolean };
type ReaderState = {
  recoveryVersion?: number;
  historyScope?: 'recent_14_days'|'all_metadata';
  fullRecovery?: boolean;
  folders?: Record<string, FolderCursor>;
  lastSuccessAt?: string;
  lastError?: string | null;
  caughtUp?: boolean;
  lastPoll?: PollResult;
};
type PollResult = {
  status: "disabled" | "busy" | "polled" | "error";
  scanned: number;
  replies: number;
  bounces: number;
  duplicates: number;
  unmatched: number;
};

export function salesImapConfig() {
  const host = process.env.SFP_COLD_IMAP_HOST?.trim().toLowerCase();
  const account = process.env.SFP_COLD_SMTP_USER?.trim().toLowerCase();
  const pass = process.env.SFP_COLD_SMTP_PASS;
  if (!host || !/^[a-z0-9.-]+$/.test(host) || !account || !isSfpSalesAddress(account) || !pass) return null;
  const key = "sfpSalesImap:" + createHash("sha256").update(`${host}:${account}`).digest("hex");
  return { host, account, pass, key };
}

export function createSalesImapClient(config: NonNullable<ReturnType<typeof salesImapConfig>>) {
  const client = new ImapFlow({ host: config.host, port: 993, secure: true, logger: false,
    auth: { user: config.account, pass: config.pass }, disableAutoIdle: true, connectionTimeout: 10_000,
    greetingTimeout: 10_000, socketTimeout: 45_000 });
  client.on("error", () => { /* callers handle errors without logging provider data */ });
  return client;
}

export async function listSalesJunkPaths(client: ImapFlow) {
  return (await client.list()).filter(folder => !folder.flags.has("\\Noselect") &&
    (folder.specialUse === "\\Junk" || /^(junk( e-?mail)?|spam)$/i.test(folder.name))).map(folder => folder.path);
}

export const SALES_INBOX_MESSAGE_ID = /^(?:j:[A-Za-z0-9_-]{1,512}:)?\d{1,20}:[1-9]\d{0,9}$/;

export function salesInboxMessageId(path: string, validity: string, uid: number) {
  return path === "INBOX" ? `${validity}:${uid}` : `j:${Buffer.from(path).toString("base64url")}:${validity}:${uid}`;
}

export async function readSalesImapStatus() {
  const config = salesImapConfig();
  if (!config) return { state: "disconnected" as const, lastSuccessAt: null };
  const [row] = (await db.execute<{ value: ReaderState }>(sql`SELECT value FROM system_settings WHERE key = ${config.key}`)).rows;
  const state = row?.value;
  const fresh = state?.lastSuccessAt && Date.now() - Date.parse(state.lastSuccessAt) < POLL_PROOF_MS;
  return {
    state: state?.lastError==='FULL_METADATA_RECOVERY_REQUESTED'?"catching_up" as const:state?.lastError ? "error" as const : !fresh ? "stale" as const
      : state?.recoveryVersion === RECOVERY_VERSION && state.caughtUp ? "current" as const : "catching_up" as const,
    lastSuccessAt: state?.lastSuccessAt ?? null,historyScope:state?.historyScope??'recent_14_days',fullRecovery:state?.fullRecovery===true,
  };
}

export async function salesImapReaderReady() {
  return (await readSalesImapStatus()).state === "current";
}

export async function readPart(client: ImapFlow, uid: number, part?: string): Promise<Buffer> {
  if (!part) return Buffer.alloc(0);
  const downloaded = await client.download(String(uid), part, { uid: true, maxBytes: MAX_REPORT_PART_BYTES });
  if (!downloaded.content) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  for await (const chunk of downloaded.content) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Read the original mailbox without marking messages read, moving them, or modifying any folders. */
export interface SalesMailboxReadDeps {config:typeof salesImapConfig;client:typeof createSalesImapClient;}
export async function pollSalesImapOnce(deps:SalesMailboxReadDeps={config:salesImapConfig,client:createSalesImapClient}): Promise<PollResult> {
  const tally: PollResult = { status: "disabled", scanned: 0, replies: 0, bounces: 0, duplicates: 0, unmatched: 0 };
  const config = deps.config();
  if (!config) return process.env.SFP_COLD_IMAP_HOST?.trim() ? { ...tally, status: "error" } : tally;
  const token = randomUUID();
  const result = await db.execute<{ value: ReaderState }>(sql`
    INSERT INTO system_settings (key, value, updated_at)
    VALUES (${config.key}, jsonb_build_object('lease', ${token}::text, 'leaseExpiresAt', now() + interval '3 minutes'), now())
    ON CONFLICT (key) DO UPDATE SET value = coalesce(system_settings.value, '{}'::jsonb) || EXCLUDED.value, updated_at = now()
    WHERE coalesce((system_settings.value->>'leaseExpiresAt')::timestamptz, '-infinity') <= now()
    RETURNING value
  `);
  const previous = result.rows[0]?.value;
  if (!previous) return { ...tally, status: "busy" };

  const persist = async (state: ReaderState) => {
    await db.transaction(async tx=>{
      // Same account-before-native-state order as authorized recovery commands.
      await tx.execute(sql`SELECT 1 FROM crm_communication_accounts WHERE source='sales' AND account_id=${config.account} FOR UPDATE`);
      const result=await tx.execute(sql`UPDATE system_settings SET value = ${JSON.stringify(state)}::jsonb, updated_at = now()
        WHERE key = ${config.key} AND value->>'lease' = ${token} RETURNING key`);
      if(result.rows.length)await mirrorNativeReadCheckpoint(tx,'sales',config.account,{cursor:state.folders?JSON.stringify(state.folders):null,lastSuccessAt:state.lastSuccessAt??null,lastError:state.lastError??null});
    });
  };
  const historyScope=previous.historyScope??'recent_14_days';
  const folders: Record<string, FolderCursor> = Object.assign(Object.create(null),
    previous.recoveryVersion === RECOVERY_VERSION ? previous.folders : undefined);
  const client = deps.client(config);
  const deadline = setTimeout(() => client.close(), 75_000);
  try {
    await client.connect();
    const inventory=await client.list();
    const selectable=inventory.filter(folder=>!folder.flags.has('\\Noselect'));
    const junkPaths=selectable.filter(folder=>folder.specialUse==='\\Junk'||/^(junk( e-?mail)?|spam)$/i.test(folder.name)).map(folder=>folder.path);
    const sentPaths=new Set(selectable.filter(folder=>folder.specialUse==='\\Sent'||/^(sent|sent items|sent mail)$/i.test(folder.name)).map(folder=>folder.path));
    const paths = [...new Set(["INBOX", ...junkPaths,...sentPaths])];
    for (const path of paths) {
      const lock = await client.getMailboxLock(path, { readOnly: true });
      try {
        if (!client.mailbox || !client.mailbox.uidValidity || !client.mailbox.uidNext) throw new Error("Missing mailbox cursor");
        const uidValidity = String(client.mailbox.uidValidity);
        const highWater = client.mailbox.uidNext - 1;
        const cursor = folders[path];
        const lastUid = cursor?.uidValidity === uidValidity ? cursor.lastUid : 0;
        const now = new Date();
        const since = new Date(now.getTime() - MF_RECOVERY_DAYS * 86_400_000);
        const uids = highWater > lastUid
          ? await client.search({ uid: `${lastUid + 1}:${highWater}`, ...(lastUid||historyScope==='all_metadata' ? {} : { since }) }, { uid: true })
          : [];
        if (!Array.isArray(uids)) throw new Error("Mailbox search failed");
        const page = uids.filter(uid => uid > lastUid && uid <= highWater).sort((a, b) => a - b).slice(0, PAGE_SIZE);
        const messages = page.length ? await client.fetchAll(page, { uid: true, envelope: true, internalDate: true,
          headers: SALES_MESSAGE_HEADERS, bodyStructure: true }, { uid: true }) : [];
        if (page.length !== messages.length || page.some(uid => !messages.some(message => message.uid === uid))) {
          throw new Error("Mailbox contents changed during the read");
        }

        const warm = await warmupUids(client, page);
        for (const message of messages) {
          if (!message.headers || !(message.internalDate instanceof Date) || !Number.isFinite(message.internalDate.getTime())) {
            throw new Error("Missing mailbox message metadata");
          }
          tally.scanned++;
          const headers = imapMessageMetadata(message.headers, message.envelope?.subject);
          const captured=await captureSalesMetadata({account:config.account,messageId:salesInboxMessageId(path,uidValidity,message.uid),receivedAt:message.internalDate,headers,direction:sentPaths.has(path)?'outbound':'inbound'});
          if(sentPaths.has(path)){await reconcileCanonicalSentEvidence(captured.receiptId);continue;}
          const kind = classifyMailboxMessage(headers).kind;
          if (kind === "bounce") {
            const parts = message.bodyStructure?.childNodes ?? [];
            const report = parts.find(part => part.type === "message/delivery-status" || part.type === "message/global-delivery-status");
            const original = parts.find(part => part.type === "message/rfc822" || part.type === "text/rfc822-headers" || part.type === "message/global");
            if (!report || !original) { tally.unmatched++; continue; }
            const failures = finalDsnFailures(await readPart(client, message.uid, report.part), await readPart(client, message.uid, original.part));
            if (!failures.length) { tally.unmatched++; continue; }
            for (const failure of failures) {
              const outcome = await recordSfpMailforgeBounce({ ...failure, receivedAt: message.internalDate });
              if (outcome === "applied") tally.bounces++;
              else if (outcome === "duplicate") tally.duplicates++;
              else tally.unmatched++;
            }
          } else if (!warm.has(message.uid) && !isWarmupSubject(message.envelope?.subject) && kind !== "auto_reply" && (headers.inReplyTo || headers.references)) {
            const outcome = await recordSfpMailforgeReply(config.account, { providerMessageId: JSON.stringify([path, uidValidity, message.uid]),
              legacyProviderMessageId: path === "INBOX" ? `${uidValidity}:${message.uid}` : undefined,
              salesMessageId: salesInboxMessageId(path, uidValidity, message.uid),
              threadId: null, receivedAt: message.internalDate, headers, recipientHeaders: [] }, now);
            if (outcome === "applied") tally.replies++;
            else if (outcome === "duplicate") tally.duplicates++;
            else tally.unmatched++;
          }
        }

        const caughtUp = uids.length <= PAGE_SIZE;
        folders[path] = { uidValidity, lastUid: caughtUp ? highWater : page.at(-1)!, caughtUp };
      } finally {
        lock.release();
      }
    }
    const caughtUp = paths.every(path => folders[path]?.caughtUp);
    const currentFolders = Object.fromEntries(paths.map(path => [path, folders[path]]));
    const lastPoll: PollResult = { ...tally, status: "polled" };
    await persist({ recoveryVersion: RECOVERY_VERSION,historyScope,fullRecovery:historyScope==='all_metadata'&&!caughtUp, folders: currentFolders, caughtUp,
      lastSuccessAt: new Date().toISOString(), lastError: null, lastPoll });
    if (tally.scanned) console.info("[SFP Mailforge IMAP] Read completed", lastPoll);
    return lastPoll;
  } catch {
    const lastPoll: PollResult = { ...tally, status: "error" };
    await persist({ recoveryVersion: RECOVERY_VERSION,historyScope,fullRecovery:previous.fullRecovery, folders, lastSuccessAt: previous.lastSuccessAt,
      caughtUp: false, lastError: "MAILFORGE_IMAP_READ_FAILED", lastPoll });
    console.warn("[SFP Mailforge IMAP] Read failed. Sales sends require a successful poll.");
    return lastPoll;
  } finally {
    clearTimeout(deadline);
    client.close();
  }
}
