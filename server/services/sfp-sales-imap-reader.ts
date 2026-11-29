import { createHash, randomUUID } from "node:crypto";
import { ImapFlow } from "imapflow";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { isSfpSalesAddress } from "./sender-policy";
import { classifyMailboxMessage } from "./website-email-contracts";
import { finalDsnFailures, imapMessageMetadata } from "./sfp-imap-message";
import { recordSfpMailforgeBounce, recordSfpMailforgeReply } from "./sfp-sales-reply";

const PAGE_SIZE = 40;
const MF_RECOVERY_DAYS = 14;
const RECOVERY_VERSION = 3;
const MAX_REPORT_PART_BYTES = 32 * 1024;
const POLL_PROOF_MS = 10 * 60 * 1000;
export const SALES_MESSAGE_HEADERS = ["From", "Subject", "Message-ID", "In-Reply-To", "References", "Auto-Submitted",
  "Precedence", "X-Autoreply", "X-Autorespond", "X-Auto-Reply-From", "X-Failed-Recipients", "Content-Type"];
type ReaderState = {
  recoveryVersion?: number;
  uidValidity?: string;
  lastUid?: number;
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

export async function salesImapReaderReady() {
  const config = salesImapConfig();
  if (!config) return false;
  const [row] = (await db.execute<{ value: ReaderState }>(sql`SELECT value FROM system_settings WHERE key = ${config.key}`)).rows;
  const state = row?.value;
  return state?.recoveryVersion === RECOVERY_VERSION && !!state.caughtUp && !state.lastError &&
    !!state.lastSuccessAt && Date.now() - Date.parse(state.lastSuccessAt) < POLL_PROOF_MS;
}

async function readPart(client: ImapFlow, uid: number, part?: string): Promise<Buffer> {
  if (!part) return Buffer.alloc(0);
  const downloaded = await client.download(String(uid), part, { uid: true, maxBytes: MAX_REPORT_PART_BYTES });
  if (!downloaded.content) return Buffer.alloc(0);
  const chunks: Buffer[] = [];
  for await (const chunk of downloaded.content) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

/** Read the original mailbox without marking messages read, moving them, or modifying any folders. */
export async function pollSalesImapOnce(): Promise<PollResult> {
  const tally: PollResult = { status: "disabled", scanned: 0, replies: 0, bounces: 0, duplicates: 0, unmatched: 0 };
  const config = salesImapConfig();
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
    await db.execute(sql`UPDATE system_settings SET value = ${JSON.stringify(state)}::jsonb, updated_at = now()
      WHERE key = ${config.key} AND value->>'lease' = ${token}`);
  };
  const client = createSalesImapClient(config);
  const deadline = setTimeout(() => client.close(), 75_000);
  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX", { readOnly: true });
    try {
      if (!client.mailbox || !client.mailbox.uidValidity || !client.mailbox.uidNext) throw new Error("Missing mailbox cursor");
      const uidValidity = String(client.mailbox.uidValidity);
      const highWater = client.mailbox.uidNext - 1;
      const sameCursor = previous.recoveryVersion === RECOVERY_VERSION && previous.uidValidity === uidValidity;
      const lastUid = sameCursor ? previous.lastUid ?? 0 : 0;
      const now = new Date();
      const since = new Date(now.getTime() - MF_RECOVERY_DAYS * 86_400_000);
      const uids = highWater > lastUid
        ? await client.search({ uid: `${lastUid + 1}:${highWater}`, ...(lastUid ? {} : { since }) }, { uid: true })
        : [];
      if (!Array.isArray(uids)) throw new Error("Mailbox search failed");
      const page = uids.filter(uid => uid > lastUid && uid <= highWater).sort((a, b) => a - b).slice(0, PAGE_SIZE);
      const messages = page.length ? await client.fetchAll(page, { uid: true, envelope: true, internalDate: true,
        headers: SALES_MESSAGE_HEADERS, bodyStructure: true }, { uid: true }) : [];
      if (page.length !== messages.length || page.some(uid => !messages.some(message => message.uid === uid))) {
        throw new Error("Mailbox contents changed during the read");
      }

      for (const message of messages) {
        if (!message.headers || !(message.internalDate instanceof Date) || !Number.isFinite(message.internalDate.getTime())) {
          throw new Error("Missing mailbox message metadata");
        }
        tally.scanned++;
        const headers = imapMessageMetadata(message.headers, message.envelope?.subject);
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
        } else if (kind !== "auto_reply" && (headers.inReplyTo || headers.references)) {
          const outcome = await recordSfpMailforgeReply(config.account, { providerMessageId: `${uidValidity}:${message.uid}`,
            threadId: null, receivedAt: message.internalDate, headers, recipientHeaders: [] }, now);
          if (outcome === "applied") tally.replies++;
          else if (outcome === "duplicate") tally.duplicates++;
          else tally.unmatched++;
        }
      }

      const caughtUp = uids.length <= PAGE_SIZE;
      const lastPoll: PollResult = { ...tally, status: "polled" };
      await persist({ recoveryVersion: RECOVERY_VERSION, uidValidity, lastUid: caughtUp ? highWater : page.at(-1), caughtUp,
        lastSuccessAt: new Date().toISOString(), lastError: null, lastPoll });
      if (tally.scanned) console.info("[SFP Mailforge IMAP] Read completed", lastPoll);
      return lastPoll;
    } finally {
      lock.release();
    }
  } catch {
    const lastPoll: PollResult = { ...tally, status: "error" };
    await persist({ recoveryVersion: previous.recoveryVersion, uidValidity: previous.uidValidity,
      lastUid: previous.lastUid, lastSuccessAt: previous.lastSuccessAt,
      caughtUp: false, lastError: "MAILFORGE_IMAP_READ_FAILED", lastPoll });
    console.warn("[SFP Mailforge IMAP] Read failed. Sales sends require a successful poll.");
    return lastPoll;
  } finally {
    clearTimeout(deadline);
    client.close();
  }
}
