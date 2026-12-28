import { createHash } from "node:crypto";
import type { Pool } from "pg";
import { z } from "zod";
import { parseMailbox } from "../gmail-mime";
import { ghlEmailHeaders } from "../ghl-message-normalization";
import { libertyLocation, phoneKey } from "../meta-lead-history";
import type { HistoryItem } from "./contact-mail-history";

type Read = (path: string) => Promise<any>;
type Contact = { addressOnly?: true; id: number; ghl_contact_id: string; email: string | null; phone: string | null };
const providerId = z.string().regex(/^[\w-]{1,128}$/);
const valid = (id: unknown): id is string => providerId.safeParse(id).success;
const count = z.number().int().nonnegative().safe();
const work = z.object({
  id: count, ghl: providerId, threads: z.array(providerId).max(100),
  pages: z.array(providerId).max(500),
  pending: z.array(z.object({id: providerId, parent: providerId})).max(4000),
  done: z.boolean(),
});
const progress = z.object({
  v: z.literal(1), before: count, turn: count, failed: count, work: work.optional(),
});
type Work = z.infer<typeof work>;
type Cursor = z.infer<typeof progress>;
const fresh = (): Cursor => ({ v: 1, before: 2147483648, turn: 0, failed: 0 });
const GETS = 16;
const PAGE = 20;
const bad = (): never => { throw Error("GHL_HISTORY_UNVERIFIED_PAGE"); };

function scoped(row: any, contact: Contact, thread?: string) {
  if (!valid(row?.id) || row.contactId !== contact.ghl_contact_id || row.locationId !== libertyLocation ||
      (thread && row.conversationId !== thread)) bad();
}

function oneMailbox(value: any): string | undefined {
  if (Array.isArray(value)) value = value.length === 1 ? value[0] : null;
  const addresses = typeof value === "string" ? [value] : [value?.email,value?.address].filter(v=>v!=null);
  let address: string | undefined;
  for (const raw of addresses) {
    if (typeof raw !== "string" || raw.length > 512 || /[\r\n\0;,]/.test(raw)) return;
    const box = parseMailbox(raw);
    if (!box || /[<>@]/.test(box.name ?? "")) return;
    const normalized = box.address.toLowerCase();
    if (address && normalized !== address) return;
    address = normalized;
  }
  return address;
}

// HighLevel can repeat a single envelope in normalized fields and two header
// collections. All representations must agree. Repeated headers within one
// collection, extra recipients, and ambiguous mailbox lists are not evidence.
function emailParticipants(m: any, c: Contact) {
  const parties = new Map<string,string>();
  for (const envelope of [m,m.meta?.email]) {
    if (envelope == null) continue;
    if (typeof envelope !== "object" || Array.isArray(envelope)) return false;
    for (const [isHeader, collection] of [[false,envelope],[true,envelope.headers]] as const) {
      if (collection == null) continue;
      if (typeof collection !== "object") return false;
      const names = new Set<string>();
      const fields = Array.isArray(collection)
        ? collection.map(h => [h?.name ?? h?.key,h?.value]) : Object.entries(collection);
      if (isHeader && !Array.isArray(collection) && ("name" in collection || "key" in collection))
        fields.push([collection.name ?? collection.key,collection.value]);
      for (const [key,value] of fields) {
        if (typeof key !== "string") return false;
        const field = key.trim().toLowerCase();
        const name = field.replace(/^email|email$/g,"");
        if (!["to","from","cc","bcc"].includes(name)) continue;
        const label = isHeader ? name : field;
        if (names.has(label)) return false;
        names.add(label);
        if (name === "cc" || name === "bcc") {
          if (value != null && value !== "" && !(Array.isArray(value) && !value.length)) return false;
          continue;
        }
        if (value == null && !isHeader) continue;
        const address = oneMailbox(value);
        if (!address || (parties.has(name) && parties.get(name) !== address)) return false;
        parties.set(name,address);
      }
    }
  }
  const outbound = m.direction === "outbound";
  const contact = c.email?.trim().toLowerCase();
  const peer = parties.get(outbound ? "to" : "from");
  const staff = parties.get(outbound ? "from" : "to");
  return (peer ? peer === contact : !c.addressOnly) && (!staff || staff !== contact);
}

function sameParticipant(m: any, channel: HistoryItem["channel"], c: Contact) {
  if (channel === "email") return emailParticipants(m,c);
  const side = m.direction === "outbound" ? "to" : "from";
  // A provider ID is sufficient without an envelope. Never override a contradictory envelope.
  return [m[side],m.meta?.[channel]?.[side]].every(value => {
    if (value == null) return true;
    const single = Array.isArray(value) ? (value.length === 1 ? value[0] : null) : value;
    return typeof single === "string" && /^\+?[0-9(). -]+$/.test(single) &&
      !!phoneKey(c.phone) && phoneKey(single) === phoneKey(c.phone);
  });
}

function occurrence(m: any, channel: HistoryItem["channel"], c: Contact): HistoryItem | undefined {
  if (c.addressOnly && channel !== "email") return;
  if (m.direction !== "inbound" && m.direction !== "outbound") return;
  const status = String(channel === "call" ? m.meta?.call?.status ?? m.meta?.callStatus ?? m.status ?? "unknown"
    : m.status ?? "unknown").toLowerCase();
  if (m.isDraft || !/^[a-z][a-z_ -]{0,47}$/.test(status) || status === "draft" || !sameParticipant(m,channel,c)) return;
  const at = typeof m.dateAdded === "string" ? Date.parse(m.dateAdded) : NaN;
  if (!Number.isFinite(at) || at > Date.now() + 60000) return;
  const aliases = [m.altId].filter(valid);
  if (channel === "email") {
    aliases.push(...[m.gmailMessageId,m.meta?.email?.gmailMessageId,m.meta?.email?.altId].filter(valid));
    const headers = m.headers ?? m.meta?.email?.headers;
    const rfc = Array.isArray(headers)
      ? headers.filter(h => h?.name?.toLowerCase() === "message-id").map(h => h.value)
      : Object.entries(headers ?? {}).filter(([key]) => key.toLowerCase() === "message-id").map(([,v]) => v);
    if (rfc.length === 1 && typeof rfc[0] === "string" && /^<[^<>\s]{1,990}>$/.test(rfc[0])) aliases.push(rfc[0]);
  }
  return {
    id: m.id, thread: channel === "email" && valid(m.threadId) ? m.threadId : m.conversationId,
    aliases: [...new Set(aliases)].filter(id => id !== m.id),
    contactId: c.id, ...(c.addressOnly ? {observedGhlId:c.ghl_contact_id} : {ghlId:c.ghl_contact_id}), at: new Date(at).toISOString(),
    ...(channel === "email" ? { subject: ghlEmailHeaders(m).subject, email: c.email?.trim().toLowerCase() } : {}),
    direction: m.direction, channel, status,
  };
}

function searchThreads(result: any, c: Contact): string[] {
  const rows = result?.conversations;
  if (!Array.isArray(rows) || rows.length > 100 || result.nextPage ||
      (result.total != null ? Number(result.total) !== rows.length : rows.length === 100)) bad();
  const ids = rows.map((row: any) => { scoped(row,c); return row.id; });
  if (new Set(ids).size !== ids.length) bad();
  return ids;
}

// Validate the entire provider page before exposing any of its direct messages. Grouped
// email headers describe a thread, never a sent/received occurrence or a Gmail alias.
function messagePage(response: any, c: Contact, state: Work) {
  const page = response?.messages, thread = state.threads[0];
  if (!Array.isArray(page?.messages) || page.messages.length > PAGE || typeof page.nextPage !== "boolean") bad();
  if (page.nextPage && (!page.messages.length || !valid(page.lastMessageId) ||
      state.pages.includes(page.lastMessageId) || state.pages.length >= 500)) bad();
  const items: HistoryItem[] = [];
  const pending: Work["pending"] = [];
  const seen = new Set<string>();
  for (const m of page.messages) {
    scoped(m, c, thread);
    if (seen.has(m.id)) bad();
    seen.add(m.id);
    const type = String(m.messageType ?? m.type).toUpperCase().replace(/^(?:TYPE_)?(?:CAMPAIGN_)?/, "");
    const channel = type === "EMAIL" ? "email" : type === "CALL" ? "call"
      : ["SMS","SMS_REVIEW_REQUEST","SMS_NO_SHOW_REQUEST"].includes(type) ? "sms" : null;
    if (!channel) continue;
    const ids = m.meta?.email?.messageIds;
    if (channel === "email" && ids != null) {
      if (!Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(valid)) bad();
      for (const id of new Set<string>(ids)) pending.push({ id, parent: m.id });
      continue;
    }
    const item = occurrence(m,channel,c);
    if (item) items.push(item);
  }
  state.pending = pending;
  state.done = !page.nextPage;
  if (page.nextPage) state.pages.push(page.lastMessageId);
  return items;
}

async function readThread(c: Contact, state: Work, read: Read) {
  const thread = state.threads[0];
  if (state.pending.length) {
    const {id,parent} = state.pending[0];
    const res = await read("/conversations/messages/email/" + id);
    const m = res?.emailMessage ?? res;
    scoped(m,c,thread);
    if (m.id !== id || m.threadId !== parent) bad();
    const item = occurrence(m,"email",c);
    state.pending.shift();
    return item ? [item] : [];
  }
  const last = state.pages.at(-1);
  return messagePage(await read("/conversations/" + thread + "/messages?limit=" + PAGE +
    (last ? "&lastMessageId=" + last : "")), c, state);
}

function advance(state: Work) {
  if (state.done && !state.pending.length) {
    state.threads.shift();
    state.pages = [];
    state.done = false;
  }
}

const linked = `SELECT c.id,btrim(c.ghl_contact_id) AS ghl_contact_id,c.email,c.phone FROM contacts c
  WHERE c.archived_at IS NULL AND c.record_class='production' AND btrim(c.ghl_contact_id) ~ '^[a-zA-Z0-9_-]{1,128}$'
    AND NOT EXISTS(SELECT FROM contacts other WHERE btrim(other.ghl_contact_id)=btrim(c.ghl_contact_id)
      AND other.ghl_contact_id IS NOT NULL AND btrim(other.ghl_contact_id)<>'' AND other.id<>c.id)`;

// A small head refresh keeps recent replies visible while a full sweep is still
// running. Its limit leaves at least five reads for the exhaustive cursor.
async function recent(pool: Pool, read: Read) {
  const response = await read("/conversations/search?locationId=" + libertyLocation + "&limit=5");
  const rows = response?.conversations;
  if (!Array.isArray(rows) || rows.length > 5 || rows.some((r:any) =>
    !valid(r?.id) || !valid(r.contactId) || r.locationId !== libertyLocation)) bad();
  const contacts = await pool.query<Contact>(linked + " AND btrim(c.ghl_contact_id)=ANY($1::text[])",[rows.map((r:any) => r.contactId)]);
  const items: HistoryItem[] = [];
  for (const row of rows) {
    const c = contacts.rows.find(x => x.ghl_contact_id === row.contactId);
    if (!c) continue;
    const state: Work = { id:c.id, ghl:c.ghl_contact_id, threads:[row.id], pages:[], pending:[], done:false };
    items.push(...await readThread(c,state,read));
    if (state.pending.length) {
      const group = state.pending[0].parent;
      state.pending = state.pending.filter(x => x.parent === group).slice(-1);
      items.push(...await readThread(c,state,read));
    }
  }
  return items;
}

function batch(get: Read, next: {failed: number}) {
  const items: HistoryItem[] = [];
  let remaining = GETS;
  function finish(scanned: number, hasMore: boolean) {
    // The recent lane may also encounter the full scan's current message. An
    // alias shared by different occurrences, however, cannot establish a mirror.
    const owner = new Map<string,string>();
    const byId = new Map<string,HistoryItem>();
    const ambiguous = new Set<string>();
    for (const item of items) {
      const prior = byId.get(item.id);
      if (prior && (prior.contactId !== item.contactId || prior.direction !== item.direction ||
          prior.channel !== item.channel || prior.at !== item.at || prior.thread !== item.thread)) ambiguous.add(item.id);
      for (const key of [item.id,...item.aliases]) {
        const other = owner.get(key);
        if (other && other !== item.id) { ambiguous.add(other); ambiguous.add(item.id); }
        owner.set(key,item.id);
      }
      byId.set(item.id,item);
    }
    next.failed += ambiguous.size;
    return { next, items:[...byId.values()].filter(item=>!ambiguous.has(item.id)), scanned, hasMore };
  }
  const started = Date.now();
  const limited: Read = async path => {
    if (remaining-- <= 0) return bad();
    try { return await get(path); }
    catch (e) {
      if (/GHL API error (401|403|429|5[0-9]{2})|not configured|rate limit|failed after [0-9]+ retries|fetch failed|AbortError/i.test(String(e))) {
        throw Error("GHL_HISTORY_READ_UNAVAILABLE");
      }
      throw Error("GHL_HISTORY_READ_FAILED");
    }
  };
  const exhausted = () => remaining <= 0 || Date.now() - started >= 20000;
  async function consume(c: Contact, state: Work) {
    while (state.threads.length) {
      if (exhausted()) return false;
      try {
        items.push(...await readThread(c,state,limited));
      } catch (e) {
        if (e instanceof Error && e.message === "GHL_HISTORY_READ_UNAVAILABLE") throw e;
        // An absent child cannot strand later messages. A broken page supplies no trusted continuation.
        next.failed++;
        if (state.pending.length) state.pending.shift();
        else state.done = true;
      }
      advance(state);
    }
    return true;
  }
  return { items, limited, exhausted, consume, finish };
}

/** One bounded step. No bodies or addresses in checkpoints. A descending keyset
 * keeps newly created contacts from starving older records. A failed contact is
 * counted, then retried on the next sweep rather than pinning the worker forever. */
export async function readGhlHistoryPage(pool: Pool, cursor: any, read?: Read):
    Promise<{ next: any; items: HistoryItem[]; scanned: number; hasMore: boolean }> {
  if (process.env.GHL_LOCATION_ID !== libertyLocation) throw Error("GHL_HISTORY_WRONG_LOCATION");
  const get = read ?? (await import("../ghl")).readMetaLeadResource;
  const parsed = progress.safeParse(cursor);
  const next = parsed.success ? parsed.data : fresh();
  if (next.work && next.work.id >= next.before) throw Error("GHL_HISTORY_INVALID_CURSOR");
  const { items, limited, exhausted, consume, finish } = batch(get,next);
  let scanned = 0;
  if (++next.turn % 5 === 0) {
    try { items.push(...await recent(pool,limited)); }
    catch (e) {
      if (e instanceof Error && e.message === "GHL_HISTORY_READ_UNAVAILABLE") throw e;
      next.failed++;
    }
  }
  const { rows } = await pool.query<Contact>(linked + " AND c.id<$1::bigint ORDER BY c.id DESC LIMIT 17",[next.before]);
  for (const c of rows) {
    if (exhausted()) break;
    if (next.work && (next.work.id !== c.id || next.work.ghl !== c.ghl_contact_id)) next.work = undefined;
    // Freeze the upper bound even when this contact spans multiple calls.
    next.before = c.id + 1;
    try {
      if (!next.work) {
        const query = new URLSearchParams({locationId:libertyLocation,contactId:c.ghl_contact_id,limit:"100"});
        const threads = searchThreads(await limited("/conversations/search?" + query), c);
        next.work = { id:c.id, ghl:c.ghl_contact_id, threads, pages:[], pending:[], done:false };
      }
      if (!await consume(c,next.work)) return finish(scanned,true);
    } catch (e) {
      if (e instanceof Error && e.message === "GHL_HISTORY_READ_UNAVAILABLE") throw e;
      next.failed++;
      // Never log a transport error that could include private provider data.
    }
    next.before = c.id;
    next.work = undefined;
    scanned++;
  }
  const hasMore = scanned < rows.length || rows.length === GETS + 1;
  if (!hasMore) { next.before = fresh().before; next.work = undefined; }
  return finish(scanned,hasMore);
}

// A page-local email match cannot exclude a conflicting HighLevel identity on
// later pages. Census first, then re-read the search AND local ownership before
// fetching each conversation. No email, phone, names or message content in state.
const token = z.string().regex(/^[a-f0-9]{32}$/);
const digest = (text:string) => createHash("sha256").update(text).digest("hex").slice(0,32);
const MAX_INVENTORY = 8192;
const addressProgress = z.object({
  v: z.literal(1), phase:z.enum(["census","messages"]), failed:count,
  total:count.max(MAX_INVENTORY).optional(), index:count.max(MAX_INVENTORY),
  after: count.optional(), offset:count.max(100), work:work.optional(),
  // Conversation token, HighLevel identity token, CRM record, binding token
  inventory:z.array(z.tuple([token,token,count,token])).max(MAX_INVENTORY),
});
type AddressCursor = z.infer<typeof addressProgress>;
type DirectoryRow = { id:number; email:string|null; ghl_contact_id:string|null; eligible:boolean };
type SearchRow = { id:string; contactId:string; email?:string; sort:number[]; locationId:string };
function freshAddress(failed=0): AddressCursor {
  return {v:1,phase:"census",failed,index:0,offset:0,inventory:[]};
}

async function directory(pool:Pool, rows:SearchRow[]) {
  const addresses=rows.map(r=>oneMailbox(r.email)).filter((s):s is string=>!!s);
  // Include archived/test rows when detecting collisions; filtering first could
  // turn a shared address into a false unique match.
  const result=await pool.query<DirectoryRow>(`SELECT c.id,lower(btrim(c.email)) email,c.ghl_contact_id,
      (c.archived_at IS NULL AND c.record_class='production') eligible
    FROM contacts c WHERE lower(btrim(c.email))=ANY($1::text[]) OR btrim(c.ghl_contact_id)=ANY($2::text[])`,
    [addresses,rows.map(r=>r.contactId)]);
  const assigned=new Set<string>();
  const unique=new Map<string,number>();
  for (const row of result.rows) {
    const linkedId=row.ghl_contact_id?.trim();
    if (linkedId) assigned.add(linkedId);
    if (row.email) unique.set(row.email,unique.has(row.email) || linkedId || !row.eligible ? 0 : row.id);
  }
  return rows.map(row=>{
    const email=oneMailbox(row.email);
    const id=email ? unique.get(email) ?? 0 : 0;
    const match: AddressCursor["inventory"][number]=[
      digest(row.id),digest(row.contactId),id,digest(JSON.stringify([row.id,row.contactId,id,email])),
    ];
    const contact: Contact | undefined = id && email && !assigned.has(row.contactId)
      ? {id,email,ghl_contact_id:row.contactId,phone:null,addressOnly:true} : undefined;
    return {row,match,contact};
  });
}

// A second, different value permanently disqualifies the key for this sweep.
function bind<K,V>(map:Map<K,V|null>, key:K, value:V) {
  map.set(key,map.has(key) && map.get(key)!==value ? null : value);
}

export async function readGhlAddressPage(pool: Pool, cursor: any, read?: Read):
    Promise<{ next: any; items: HistoryItem[]; scanned: number; hasMore: boolean }> {
  if (process.env.GHL_LOCATION_ID !== libertyLocation) throw Error("GHL_HISTORY_WRONG_LOCATION");
  const parsed=addressProgress.safeParse(cursor);
  const next=parsed.success ? parsed.data : freshAddress();
  const get=read ?? (await import("../ghl")).readMetaLeadResource;
  const {limited,exhausted,consume,finish}=batch(get,next);
  const query=new URLSearchParams({locationId:libertyLocation,limit:"100"});
  if (next.after!==undefined) query.set("startAfterDate",String(next.after));
  const response=await limited("/conversations/search?"+query);
  const rows:SearchRow[]=response?.conversations;
  if (!Array.isArray(rows) || rows.length>100 || rows.some(r=>
      !valid(r?.id) || !valid(r.contactId) || r.locationId!==libertyLocation)) bad();
  // A date cursor is not a snapshot. Never mix pages from different searches:
  // reject a shifted page before reading any messages and rebuild the census.
  const restart=()=>({next:freshAddress(next.failed+1),items:[],scanned:0,hasMore:true});
  const total=typeof response.total==="string" && /^\d+$/.test(response.total)
    ? Number(response.total) : response.total;
  if (!Number.isSafeInteger(total) || total<0) bad();
  if (total>MAX_INVENTORY) throw Error("GHL_HISTORY_INVENTORY_LIMIT");
  next.total ??= total;
  if (total!==next.total || rows.length!==Math.min(100,total-next.index) ||
      next.offset>rows.length || (!!next.index)!==(next.after!==undefined)) return restart();
  const end=next.index+rows.length;
  const more=end<total;
  const boundary=rows.at(-1)?.sort?.[0];
  if ((more && (!boundary || !Number.isSafeInteger(boundary) || boundary<=0 ||
      (next.after!==undefined && boundary>=next.after))) || (!more && response.nextPage===true)) return restart();
  const known=new Set(next.inventory.map(x=>x[0]));
  if (known.size!==next.inventory.length) return restart();
  if (next.phase==="census") {
    if (next.index!==known.size) return restart();
    for (const row of rows) {
      const key=digest(row.id);
      if (known.has(key)) return restart();
      known.add(key);
    }
    if (known.size!==end) return restart();
  } else if (known.size!==total || rows.some((row,i)=>digest(row.id)!==next.inventory[next.index+i]?.[0])) {
    return restart();
  }
  const page=await directory(pool,rows);
  if (next.phase==="census") {
    next.inventory.push(...page.map(x=>x.match));
    next.after=more ? boundary : undefined;
    next.index=more ? end : 0;
    if (!more) next.phase="messages";
    return finish(0,true);
  }
  if (page.some((x,i)=>x.match[3]!==next.inventory[next.index+i]?.[3])) return restart();

  const byRemote=new Map<string,number|null>(), byLocal=new Map<number,string|null>();
  for (const [,remote,local] of next.inventory) {
    bind(byRemote,remote,local);
    if (local) bind(byLocal,local,remote);
  }
  let scanned=0;
  for (;next.offset<page.length;next.offset++) {
    const {row,contact,match:[,remote,local]}=page[next.offset];
    if (next.work && (next.work.id!==local || next.work.ghl!==row.contactId ||
        next.work.threads.length!==1 || next.work.threads[0]!==row.id)) next.work=undefined;
    if (contact && byRemote.get(remote)===local && byLocal.get(local)===remote) {
      if (exhausted()) return finish(scanned,true);
      next.work ??= {id:contact.id,ghl:row.contactId,threads:[row.id],pages:[],pending:[],done:false};
      if (!await consume(contact,next.work)) return finish(scanned,true);
    }
    next.work=undefined;
    scanned++;
  }
  next.offset=0;
  next.index=more ? end : 0;
  next.after=more ? boundary : undefined;
  next.work=undefined;
  if (!more) Object.assign(next,freshAddress(next.failed));
  return finish(scanned,more);
}
