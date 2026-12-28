import type { Pool } from "pg";
import { libertyLocation } from "../meta-lead-history";
import { ghlEmailHeaders, ghlEmailSender, storedInboxHeaders } from "../ghl-message-normalization";
import { isOptOutMessage } from "./opt-out-text";

type Options = {
  apply?: boolean;
  limit?: number;
  afterId?: number;
  budgetMs?: number;
  locationId?: string;
  read?: (path: string) => Promise<unknown>;
};
const providerId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,128}$/.test(id);
const missing = (value: unknown) => typeof value !== "string" || !value.trim();
const missingSubject = (value: unknown) => missing(value) || /^\(?no subject\)?$/i.test(String(value).trim());
// A newly indexed email may lack either header. Retry after 30 minutes, then a day, then weekly.
// Do not poll genuinely subjectless mail every time the worker runs.
const retryMinutes = [30, 1440, 10080] as const;

export function safeProviderText(message: {body?: unknown; html?: unknown}) {
  const content = [message.body, message.html].filter((v): v is string => typeof v === "string").join(" ").trim();
  return !!content && !isOptOutMessage(content);
}

// Only these two resource shapes are permitted. No arbitrary URLs, redirects, searches or writes.
async function readResource(path: string, token: string, timeout: number) {
  if (!/^\/conversations\/(?:messages\/email\/[\w-]{1,128}|[\w-]{1,128}\/messages\?limit=100&type=TYPE_EMAIL)$/.test(path)) {
    throw Error("GHL_INBOX_READ_REFUSED");
  }
  const response = await fetch("https://services.leadconnectorhq.com" + path, {
    method: "GET", redirect: "error", signal: AbortSignal.timeout(timeout),
    headers: { Authorization: "Bearer " + token, Version: "2021-07-28", Accept: "application/json" },
  });
  if (!response.ok || !response.body) {
    await response.body?.cancel();
    throw Object.assign(Error("GHL_EMAIL_UNAVAILABLE"), { status: response.status });
  }
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const part of response.body as any) {
    bytes += part.length;
    if (bytes > 2_000_000) throw Error("GHL_EMAIL_TOO_LARGE");
    chunks.push(part);
  }
  const responseData = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (path.startsWith("/conversations/messages/email/")) {
    const message = responseData?.emailMessage ?? responseData;
    if (message && !safeProviderText(message)) message.refuseLink = true;
  }
  return responseData;
}

/** A parent can represent multiple messages. Display only unanimous incoming
 * headers. Never link contacts or pick a representative occurrence from a group. */
async function readOccurrence(get: (path: string) => Promise<any>, id: string, location: string, conversation: string) {
  const detail = async (key: string) => {
    const response = await get("/conversations/messages/email/" + key);
    return response?.emailMessage ?? response;
  };
  try {
    return { raw: await detail(id), occurrenceId: id };
  } catch (error: any) {
    if (![400, 404, 422].includes(error?.status)) throw error;
  }
  const page = await get("/conversations/" + conversation + "/messages?limit=100&type=TYPE_EMAIL");
  const messages = page?.messages?.messages ?? page?.messages;
  if (!Array.isArray(messages) || messages.length > 100) throw Error("GHL_EMAIL_THREAD_UNAVAILABLE");
  const matches = messages.filter(row => row?.id === id);
  const parent = matches[0], ids = parent?.meta?.email?.messageIds;
  if (matches.length !== 1 || parent.locationId !== location || parent.conversationId !== conversation ||
      !providerId(parent.contactId) || !/^(?:TYPE_)?(?:CAMPAIGN_)?EMAIL$/i.test(parent.messageType ?? "") ||
      !Array.isArray(ids) || !ids.length || ids.length > 20 || new Set(ids).size !== ids.length ||
      ids.some(key => !providerId(key) || key === id)) return null;
  if (ids.length > 1) {
    const inbound = [];
    for (const key of ids) {
      const msg = await detail(key);
      if (msg?.id !== key || msg.locationId !== location || msg.conversationId !== conversation ||
          msg.contactId !== parent.contactId || msg.threadId !== id || msg.meta?.email?.messageIds != null ||
          !["inbound","outbound"].includes(msg.direction) ||
          (msg.messageType != null && !/^(?:TYPE_)?(?:CAMPAIGN_)?EMAIL$/i.test(msg.messageType))) return null;
      if (msg.direction === "inbound") inbound.push(ghlEmailHeaders(msg));
    }
    const first = inbound[0];
    if (!first?.senderAddress || !first.subject ||
        inbound.some(h => h.senderAddress?.toLowerCase() !== first.senderAddress!.toLowerCase() || h.subject !== first.subject)) return null;
    const name = inbound.every(h => h.senderName === first.senderName) ? first.senderName : undefined;
    return { threadSummary:true, occurrenceId:id, raw:{id, locationId:location, conversationId:conversation,
      contactId:parent.contactId, direction:"inbound", from:{email:first.senderAddress,name}, subject:first.subject, refuseLink:true} };
  }
  if (parent.direction != null && parent.direction !== "inbound") return null;
  const raw = await detail(ids[0]);
  if (raw?.threadId !== id || raw.contactId !== parent.contactId) return null;
  return { raw, occurrenceId: ids[0] };
}

const activeAccount = `SELECT version FROM crm_communication_accounts WHERE source='ghl' AND account_id=$1
  AND state='active' AND direction IN ('read','bidirectional')`;
// Count archived and nonproduction candidates, too. Two different matches (including one match on
// each key) are ambiguous. A different saved email or HighLevel ID cannot be silently replaced.
const candidate = (lock: boolean) => `
  WITH candidates AS MATERIALIZED (
    SELECT id, ghl_contact_id, email, archived_at, record_class FROM contacts
    WHERE ($1::text IS NOT NULL AND btrim(ghl_contact_id)=$1)
       OR ($2::text IS NOT NULL AND lower(trim(email))=lower($2))
    LIMIT 2 ${lock ? "FOR SHARE" : ""}
  ), choice AS (
    SELECT id FROM candidates WHERE (SELECT count(*) FROM candidates)=1
      AND record_class='production' AND archived_at IS NULL
      AND ($1 IS NULL OR nullif(trim(ghl_contact_id),'') IS NULL OR btrim(ghl_contact_id)=$1)
      AND ($2 IS NULL OR nullif(trim(email),'') IS NULL OR lower(trim(email))=lower($2))
  )`;

/**
 * Only returns counts and a keyset cursor. Preview and explicit paging never advance the scheduler.
 * Only a complete observation is final. Incomplete headers retry on a bounded schedule.
 * Missing, mismatched or failed reads stay eligible on the next pass. No transaction or pooled connection remains open over remote I/O.
 */
export async function repairGhlInboxEmails(pool: Pool, options: Options = {}) {
  const { apply = false, limit = 25, budgetMs = 20_000, afterId, read } = options;
  const location = options.locationId ?? process.env.GHL_LOCATION_ID;
  const token = read ? undefined : process.env.GHL_PRIVATE_INTEGRATION_TOKEN || process.env.GHL_API_KEY;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100 || !Number.isInteger(budgetMs) || budgetMs < 1 || budgetMs > 120_000 ||
      (afterId !== undefined && (!Number.isSafeInteger(afterId) || afterId < 0))) throw Error("GHL_INBOX_BATCH_INVALID");
  const stats = { configured: true, scanned: 0, matched: 0, withSender: 0, withSubject: 0, linkable: 0, linked: 0,
    updated: 0, incomplete: 0, skipped: 0, failed: 0, nextCursor: null as number | null };
  if (!providerId(location) || (!read && (!token || location !== process.env.GHL_LOCATION_ID || location !== libertyLocation))) {
    return { ...stats, configured: false };
  }
  const account = async () => (await pool.query(activeAccount, [location])).rows[0]?.version;
  const version = await account();
  if (version == null) return { ...stats, configured: false };
  const deadline = Date.now() + budgetMs;
  const namespace = "ghl:" + location;
  const checkpoint = namespace + ":email-headers-v1";
  const automatic = apply && afterId === undefined;
  const start = automatic ? Number((await pool.query(
    "SELECT last_id FROM crm_inbox_backfill_progress WHERE source=$1", [checkpoint])).rows[0]?.last_id ?? 0) : afterId ?? 0;
  const { rows } = await pool.query(`SELECT id, source_item_id, provider_conversation_id, source_projection,
      contact_id, deal_id, version, source_body FROM inbox_items
    WHERE source_namespace=$1 AND source_item_type='email' AND source_item_id ~ '^message:[A-Za-z0-9_-]{1,128}$'
      AND provider_conversation_id IS NOT NULL AND id>$2
      AND (source_projection->>'ghlEmailObservedAt' IS NULL
        OR nullif(trim(source_projection->>'senderAddress'),'') IS NULL
        OR lower(trim(coalesce(source_projection->>'subject',''))) IN ('','(no subject)','no subject'))
      AND coalesce(source_projection->>'ghlEmailRetryAt','') <= $4
    ORDER BY id LIMIT $3`, [namespace, start, limit + 1, new Date().toISOString()]);
  for (const row of rows.slice(0, limit)) {
    if (stats.scanned && Date.now() >= deadline) break;
    stats.scanned++;
    const id = row.source_item_id.slice("message:".length);
    const projection = row.source_projection ?? {};
    if (!providerId(id) || !providerId(row.provider_conversation_id) ||
        (projection.accountId != null && projection.accountId !== location) ||
        (projection.provider != null && projection.provider !== "ghl") ||
        (projection.source != null && projection.source !== "ghl_email")) {
      stats.skipped++;
      continue;
    }
    const get = async (path: string) => {
      if (await account() !== version) throw Error("GHL_INBOX_ACCOUNT_CHANGED");
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw Error("GHL_INBOX_DEADLINE");
      return read ? read(path) : readResource(path, token!, Math.min(8_000, remaining));
    };
    let result;
    try {
      result = await readOccurrence(get, id, location, row.provider_conversation_id);
    } catch {
      stats.failed++;
      continue;
    }
    const raw = result?.raw;
    if (!result || raw?.id !== result.occurrenceId || raw.meta?.email?.messageIds != null ||
        (projection.ghlEmailOccurrenceId != null && projection.ghlEmailOccurrenceId !== result.occurrenceId) ||
        raw.locationId !== location || raw.conversationId !== row.provider_conversation_id ||
        raw.direction !== "inbound" || (raw.messageType != null && !/^(?:TYPE_)?(?:CAMPAIGN_)?EMAIL$/i.test(raw.messageType)) ||
        (raw.contactId != null && !providerId(raw.contactId)) ||
        (projection.providerContactId != null && raw.contactId !== projection.providerContactId)) {
      stats.skipped++;
      continue;
    }
    const headers = ghlEmailHeaders(raw);
    const observed = storedInboxHeaders(projection);
    if (headers.senderAddress && observed.senderAddress &&
        headers.senderAddress.toLowerCase() !== observed.senderAddress.toLowerCase()) {
      stats.skipped++;
      continue;
    }
    stats.matched++;
    if (headers.senderAddress) stats.withSender++;
    if (headers.subject) stats.withSubject++;
    const patch: Record<string, string | number> = { source: "ghl_email", provider: "ghl", accountId: location, ...(result.threadSummary ? {ghlEmailThreadId:id} : {ghlEmailOccurrenceId:result.occurrenceId}) };
    if (headers.subject && missingSubject(projection.subject)) patch.subject = headers.subject;
    if (headers.senderAddress && missing(projection.senderAddress)) patch.senderAddress = headers.senderAddress;
    if (missing(projection.sender) && headers.senderAddress) patch.sender = headers.senderName ?? headers.senderAddress;
    if (missing(patch.senderAddress ?? projection.senderAddress) || missingSubject(patch.subject ?? projection.subject)) {
      stats.incomplete++;
      const previous = projection.ghlEmailRetryStep;
      const step = Number.isSafeInteger(previous) && previous >= 0 ? Math.min(previous, retryMinutes.length - 1) : 0;
      patch.ghlEmailRetryStep = Math.min(step + 1, retryMinutes.length - 1);
      patch.ghlEmailRetryAt = new Date(Date.now() + retryMinutes[step] * 60_000).toISOString();
    } else {
      patch.ghlEmailObservedAt = new Date().toISOString();
    }
    // Withdrawal requests must stay in the existing manager link transaction, which records consent
    // atomically. The history worker never changes consent, creates contacts, or emits outbound work.
    const canLink = raw.refuseLink !== true && row.contact_id == null && !projection.linkedByUserId && !projection.linkedAt && row.deal_id == null &&
      (projection.visibility ?? "Team") === "Team" && ghlEmailSender(raw) !== null &&
      (!observed.senderAddress || !!headers.senderAddress) &&
      !["archived", "ambiguous_contact"].includes(projection.unknownSender) &&
      !missing(row.source_body) && ![row.source_body, raw.body, projection.subject, headers.subject]
        .some(value => typeof value === "string" && isOptOutMessage(value));
    const keys = [canLink ? raw.contactId ?? null : null, canLink ? headers.senderAddress ?? null : null];
    if (!apply) {
      if (canLink && (await pool.query(candidate(false) + " SELECT id FROM choice", keys)).rowCount) stats.linkable++;
      continue;
    }
    // Resolve and write in the same statement. Compare the entire observation as well as version,
    // so a human link or a changed visibility rule while reading the provider always wins.
    const saved = await pool.query(candidate(true) + `
      UPDATE inbox_items SET source_projection=(coalesce(source_projection,'{}'::jsonb)
        - 'ghlEmailRetryStep' - 'ghlEmailRetryAt' - 'ghlEmailObservedAt') || $3::jsonb,
        contact_id=coalesce(contact_id,(SELECT id FROM choice)), version=version+1, updated_at=now()
      WHERE id=$4 AND version=$5 AND source_namespace=$6 AND source_item_id=$7 AND source_item_type='email'
        AND provider_conversation_id=$8 AND contact_id IS NOT DISTINCT FROM $9
        AND source_projection IS NOT DISTINCT FROM $10::jsonb AND source_body IS NOT DISTINCT FROM $11
        AND deal_id IS NOT DISTINCT FROM $12
        AND EXISTS(SELECT 1 FROM crm_communication_accounts WHERE source='ghl' AND account_id=$13
          AND state='active' AND direction IN ('read','bidirectional') AND version=$14 FOR SHARE)
      RETURNING contact_id`, [...keys, JSON.stringify(patch), row.id, row.version, namespace, row.source_item_id,
        row.provider_conversation_id, row.contact_id, row.source_projection, row.source_body, row.deal_id, location, version]);
    if (saved.rowCount) {
      stats.updated++;
      if (row.contact_id == null && saved.rows[0].contact_id != null) { stats.linked++; stats.linkable++; }
    } else stats.skipped++;
  }
  if (await account() !== version) throw Error("GHL_INBOX_ACCOUNT_CHANGED");
  if (rows.length > stats.scanned) stats.nextCursor = rows[stats.scanned - 1].id;
  if (automatic && (start || stats.nextCursor)) {
    await pool.query(`INSERT INTO crm_inbox_backfill_progress(source,last_id) VALUES($1,$2)
      ON CONFLICT(source) DO UPDATE SET last_id=excluded.last_id,updated_at=now()
      WHERE crm_inbox_backfill_progress.last_id=$3`, [checkpoint, stats.nextCursor ?? 0, start]);
  }
  return stats;
}
