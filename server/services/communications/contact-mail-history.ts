import {createHash} from "node:crypto";
import type {Pool, PoolClient} from "pg";
import {SCOTT_GMAIL_ADDRESS as owner, GMAIL_MESSAGE_ID} from "@shared/scott-gmail";
import {parseMailbox} from "../gmail-mime";
import {libertyLocation} from "../meta-lead-history";

export type HistoryItem = {
  id:string; thread?:string; aliases:string[]; contactId:number; ghlId?:string; observedGhlId?:string; email?:string;
  at:string; subject?:string; direction:"inbound"|"outbound"; channel:"email"|"sms"|"call"; status:string;
};
type Source = "gmail"|"ghl";
type Page = {next:unknown;items:HistoryItem[];scanned:number;hasMore:boolean};
type Cursor = {phase:"scan"|"changes";anchor:string;page?:string;rescanAt:number};
const hash = (s:string)=>createHash("sha256").update(s).digest("hex");
const account = (source:Source)=>source==="gmail"?owner:libertyLocation;
const prefix="contact-history:v1:";
const headers=["From","To","Cc","Bcc","Subject","Message-ID"];
const codeOf=(e:any)=>e?.response?.status ?? e?.code;

// Older provider pages can replay a queued or sent state after a delivery
// receipt. Keep terminal failures and only advance positive delivery evidence.
function advanceStatus(previous:string, current:string){
  if(previous===current || current==="unknown")return previous;
  const failures=["bounced","undelivered","failed","rejected","cancelled","canceled"];
  if(failures.includes(previous))return previous;
  if(failures.includes(current))return current;
  const progress=["sent","delivered","read","opened","clicked"];
  if(progress.includes(previous) && progress.indexOf(current)<progress.indexOf(previous))return previous;
  if(["received","completed","answered","missed","no-answer","busy"].includes(previous))return previous;
  return current;
}

// Gmail's list gives message IDs. Read only envelope headers, never MIME bodies.
// Refuse lists, multiple header instances, ambiguous display names and self mail.
function single(value:string) {
  if (/[\r\n\0]/.test(value) || /[,;@<>]/.test(value.includes("<")?value.slice(0,value.lastIndexOf("<")).replace(/^"[^"]*"\s*$/,""):"")) return;
  return parseMailbox(value)?.address.toLowerCase();
}
export function gmailEnvelope(m:any, id:string) {
  if(m?.id!==id || !GMAIL_MESSAGE_ID.test(id)) throw Error("MAIL_ID_MISMATCH");
  if(!Array.isArray(m.labelIds)||m.labelIds.some((s:string)=>["SPAM","DRAFT","TRASH"].includes(s))) return;
  const fields=new Map<string,string>();
  for(const h of m.payload?.headers??[]){
    const name=String(h.name).toLowerCase();
    if(fields.has(name)) return;
    fields.set(name,String(h.value??"").trim());
  }
  const from=single(fields.get("from")??"");
  const to=single(fields.get("to")??"");
  const sent=m.labelIds.includes("SENT");
  if(!from || !to || fields.get("cc") || fields.get("bcc") || from===to ||
     (sent ? from!==owner : to!==owner)) return;
  const date=new Date(Number(m.internalDate));
  if(!Number.isFinite(date.getTime()) || date.getTime()<=0) return;
  const rfc=fields.get("message-id");
  return {id,thread:GMAIL_MESSAGE_ID.test(m.threadId??"")?m.threadId:undefined,
    aliases:rfc && /^<[^<>\s]{1,990}>$/.test(rfc)?[rfc]:[], email:sent?to:from,
    at:date.toISOString(),subject:fields.get("subject")?.slice(0,998),
    direction:sent?"outbound" as const:"inbound" as const,channel:"email" as const,status:sent?"sent":"received"};
}

export async function readGmailHistoryPage(pool:Pool, previous:Cursor|undefined, users:any):Promise<Page>{
  const opts={timeout:12000,retry:false};
  const {data:profile}=await users.getProfile({userId:"me"},opts);
  if(profile.emailAddress?.toLowerCase()!==owner || !/^\d+$/.test(profile.historyId??"")) throw Error("MAILBOX_MISMATCH");
  const fresh:Cursor={phase:"scan",anchor:profile.historyId,rescanAt:Date.now()+30*86400000};
  const state=(!previous || previous.phase==="changes" && !previous.page && Date.now()>=previous.rescanAt)?fresh:previous;
  const params={userId:"me",maxResults:50,pageToken:state.page};
  const scan=state.phase==="scan";
  let data;
  try{
    data=(scan?await users.messages.list({...params,includeSpamTrash:false},opts):
      await users.history.list({...params,startHistoryId:state.anchor,historyTypes:["messageAdded"]},opts)).data;
  }catch(e){
    if((!scan && codeOf(e)===404)||(state.page && codeOf(e)===400))
      return {next:fresh,items:[],scanned:0,hasMore:true};
    throw e;
  }
  if(!data || (!scan && !/^\d+$/.test(data.historyId??"")) ||
    (data.nextPageToken && data.nextPageToken===state.page)) throw Error("MAIL_PAGE_INVALID");
  const refs=scan?data.messages??[]:(data.history??[]).flatMap((h:any)=>(h.messagesAdded??[]).map((v:any)=>v.message));
  if(!Array.isArray(refs)||refs.some((r:any)=>typeof r?.id!=="string"||!GMAIL_MESSAGE_ID.test(r.id))) throw Error("MAIL_REFS_INVALID");
  const ids=Array.from(new Set<string>(refs.map((r:any)=>r.id)));
  const rows=[];
  for(let i=0;i<ids.length;i+=5){
    const batch=await Promise.all(ids.slice(i,i+5).map(async id=>{
      try {
        const {data}=await users.messages.get({userId:"me",id,format:"metadata",metadataHeaders:headers},opts);
        return gmailEnvelope(data,id);
      }catch(e){if(codeOf(e)!==404)throw e;}
    }));
    for(const row of batch) if(row) rows.push(row);
  }
  const eligible=new Map<string,number>();
  if(rows.length){
    const result=await pool.query(`SELECT lower(btrim(email)) email,min(id) id FROM contacts
      WHERE lower(btrim(email))=ANY($1::text[]) GROUP BY 1
      HAVING count(*)=1 AND bool_and(archived_at IS NULL AND record_class='production')`,[rows.map(r=>r.email)]);
    for(const r of result.rows) eligible.set(r.email,r.id);
  }
  const items=rows.flatMap(row=>{const contactId=eligible.get(row.email);return contactId?[{...row,contactId}]:[];});
  const next=data.nextPageToken?{...state,page:data.nextPageToken}:
    {phase:"changes",anchor:scan?state.anchor:data.historyId,rescanAt:state.rescanAt};
  return {items,next,scanned:ids.length,hasMore:!!data.nextPageToken||scan};
}

async function checkScope(db:Pool|PoolClient,source:Source,lock=false){
  const {rows}=await db.query(`SELECT a.version,u.id,u.auth_epoch,u.account_version
    FROM crm_communication_accounts a JOIN users u ON lower(u.email)=$3 AND u.role='admin' AND u.account_state='active'
    WHERE a.source=$1 AND a.account_id=$2 AND a.state='active' AND a.direction IN ('read','bidirectional')
      AND (a.source<>'gmail' OR a.owner_user_id IS NULL OR a.owner_user_id=u.id)
    ${lock?"FOR SHARE OF a,u":""}`,[source,account(source),owner]);
  if(rows.length!==1) throw Error("HISTORY_SOURCE_CLOSED");
  return JSON.stringify(rows[0]);
}

// These are observations only. No outbox, consent, campaign, reply, or canonical
// communication event is created by looking at historic mail.
export async function syncHistoryPage(pool:Pool,lane:Source|"ghl-address",apply=false,read?:(cursor:any)=>Promise<Page>){
  const source:Source=lane==="ghl-address"?"ghl":lane;
  const key=prefix+lane+":"+account(source);
  const scope=await checkScope(pool,source);
  const previous=(await pool.query("SELECT value FROM system_settings WHERE key=$1",[key])).rows[0]?.value??null;
  const load=read??(async(cursor:any)=>{
    if(lane==="ghl-address")return (await import("./ghl-contact-history")).readGhlAddressPage(pool,cursor);
    if(source==="ghl")return (await import("./ghl-contact-history")).readGhlHistoryPage(pool,cursor);
    const reader=await (await import("../gmail-oauth")).getGmailReaderClient();
    if(!reader.ok||reader.account!==owner)throw Error("HISTORY_READER_UNAVAILABLE");
    return readGmailHistoryPage(pool,cursor,reader.gmail.users);
  });
  const page=await load(previous?.cursor);
  const failed=source==="ghl"?Math.max(0,Number((page.next as any)?.failed??0)-Number(previous?.cursor?.failed??0)):0;
  const result={source,failed,scanned:page.scanned,matched:page.items.length,inserted:0,refreshed:0,duplicates:0,conflicts:0,hasMore:page.hasMore,apply};

  const tx=await pool.connect();
  try{
    await tx.query(apply?"BEGIN":"BEGIN READ ONLY");
    await tx.query("SET LOCAL lock_timeout='3s'");
    if(apply)await tx.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",[prefix]);
    const present=apply?(await tx.query("SELECT value FROM system_settings WHERE key=$1 FOR UPDATE",[key])).rows[0]?.value??null:previous;
    if(JSON.stringify(previous)!==JSON.stringify(present)||scope!==await checkScope(tx,source,apply))throw Error("STALE_HISTORY_PAGE");
    const addresses=page.items.flatMap(item=>item.email?[item.email]:[]);
    const emails=new Map<string,number>();
    if(addresses.length){
      const found=await tx.query(`SELECT lower(btrim(email)) email,id FROM contacts WHERE lower(btrim(email))=ANY($1::text[]) ${apply?"FOR SHARE":""}`,[addresses]);
      for(const row of found.rows) emails.set(row.email,emails.has(row.email)?-1:row.id);
    }
    // Resolve every alias in two set queries, including conflicting records on
    // other contacts. Never use subject, snippet or timestamp as identity.
    const keys=[...new Set(page.items.flatMap(item=>[item.id,...item.aliases]))];
    const seen=new Map<string,Set<any>>();
    const remember=(row:any)=>{
      for(const alias of row.aliases.filter(Boolean)){
        if(!seen.has(alias))seen.set(alias,new Set());
        seen.get(alias)!.add(row);
      }
    };
    const contacts=new Map<number,string>();
    const observed=page.items.flatMap(item=>item.observedGhlId?[item.observedGhlId]:item.ghlId?[item.ghlId]:[]);
    const alreadyLinked=new Map<string,number>();
    if(observed.length){
      const linked=await tx.query(`SELECT id,btrim(ghl_contact_id) AS ghl_contact_id FROM contacts WHERE btrim(ghl_contact_id)=ANY($1::text[]) ${apply?"FOR SHARE":""}`,[observed]);
      for(const row of linked.rows)alreadyLinked.set(row.ghl_contact_id,alreadyLinked.has(row.ghl_contact_id)?-1:row.id);
    }
    if(keys.length){
      const active=await tx.query(`SELECT id,btrim(ghl_contact_id) AS ghl_contact_id FROM contacts WHERE id=ANY($1::int[])
        AND archived_at IS NULL AND record_class='production' ${apply?"FOR SHARE":""}`,[page.items.map(i=>i.contactId)]);
      for(const c of active.rows)contacts.set(c.id,c.ghl_contact_id);
      const canonical=await tx.query(`SELECT contact_id,direction,channel,external_message_id,ghl_message_id,metadata->>'providerMessageId' provider_id,metadata->>'nativeMessageId' native_id,metadata->'metaAliases' extra
        FROM communication_events WHERE external_message_id=ANY($1::text[]) OR ghl_message_id=ANY($1::text[]) OR metadata->'metaAliases' ?| $1::text[] OR metadata->>'providerMessageId'=ANY($1::text[]) OR metadata->>'nativeMessageId'=ANY($1::text[])`,[keys]);
      for(const row of canonical.rows)remember({...row,aliases:[row.external_message_id,row.ghl_message_id,row.provider_id,row.native_id,...(Array.isArray(row.extra)?row.extra:[])]});
      const receipts=await tx.query(`SELECT id,source,provider_message_id,direction,payload,occurred_at
        FROM crm_communication_receipts WHERE payload->>'historyVersion'='1' AND payload->'aliases' ?| $1::text[]
          AND provider_event_id='contact-history:v1:'||provider_message_id
          AND ((source='gmail' AND account_id=$2) OR (source='ghl' AND account_id=$3)) ${apply?"FOR UPDATE":""}`,[keys,owner,libertyLocation]);
      for(const row of receipts.rows)remember({...row,aliases:row.payload.aliases,channel:row.payload.channel,contact_id:row.payload.contactId});
    }
    const inserts:any[]=[];
    const updates:any[]=[];
    for(const item of page.items){
      if(!GMAIL_MESSAGE_ID.test(item.id)||!contacts.has(item.contactId)||
        (lane==="ghl-address"?(!item.observedGhlId||item.channel!=="email"||!item.email||!!item.ghlId||
          contacts.get(item.contactId)?.trim()||alreadyLinked.has(item.observedGhlId)):
          source==="gmail"?!item.email:!item.ghlId||contacts.get(item.contactId)!==item.ghlId||alreadyLinked.get(item.ghlId)!==item.contactId)||
        item.email && emails.get(item.email)!==item.contactId){
        result.conflicts++;continue;
      }
      const aliases=[...new Set([item.id,...item.aliases])];
      const hits=[...new Set(aliases.flatMap(alias=>[...(seen.get(alias)??[])]))];
      if(hits.length>1||hits.some(h=>h.contact_id!==item.contactId||h.direction!==item.direction||h.channel!==item.channel)){
        result.conflicts++;continue;
      }
      const payload={historyVersion:1,contactId:item.contactId,aliases,channel:item.channel,status:item.status,
        subject:item.subject?.slice(0,998),emailHash:item.email?hash(item.email):undefined,ghlId:item.ghlId,observedGhlId:item.observedGhlId};
      const prior=hits[0];
      if(prior){
        if(prior.id && prior.source===source && prior.provider_message_id===item.id){
          if(prior.payload.observedGhlId!==item.observedGhlId || prior.payload.ghlId!==item.ghlId || prior.payload.emailHash!==payload.emailHash ||
             new Date(prior.occurred_at).getTime()!==Date.parse(item.at)){result.conflicts++;continue;}
          const merged={...prior.payload,aliases:[...new Set([...prior.aliases,...aliases])],
            subject:prior.payload.subject||payload.subject,status:advanceStatus(prior.payload.status,item.status)};
          if(merged.status!==prior.payload.status||merged.subject!==prior.payload.subject||merged.aliases.length!==prior.aliases.length){
            updates.push({id:prior.id,payload:merged,digest:hash(JSON.stringify(merged))});
            continue;
          }
        }
        result.duplicates++;continue;
      }
      remember({aliases,contact_id:item.contactId,direction:item.direction,channel:item.channel});
      inserts.push({id:item.id,thread:item.thread,direction:item.direction,at:item.at,payload,digest:hash(JSON.stringify(payload))});
    }
    if(!apply){await tx.query("ROLLBACK");return {...result,wouldInsert:inserts.length,wouldRefresh:updates.length};}
    if(inserts.length)result.inserted=(await tx.query(`INSERT INTO crm_communication_receipts
      (source,account_id,provider_event_id,provider_message_id,native_thread_id,kind,direction,occurred_at,payload,payload_hash)
      SELECT $1,$2,'contact-history:v1:'||x.id,x.id,x.thread,'message',x.direction,x.at,x.payload,x.digest
      FROM jsonb_to_recordset($3::jsonb) AS x(id text,thread text,direction text,at timestamptz,payload jsonb,digest text)`,
      [source,account(source),JSON.stringify(inserts)])).rowCount??0;
    if(updates.length)result.refreshed=(await tx.query(`UPDATE crm_communication_receipts r SET payload=x.payload,payload_hash=x.digest
      FROM jsonb_to_recordset($1::jsonb) AS x(id uuid,payload jsonb,digest text)
      WHERE r.id=x.id AND r.source=$2 AND r.account_id=$3 AND r.provider_event_id='contact-history:v1:'||r.provider_message_id`,
      [JSON.stringify(updates),source,account(source)])).rowCount??0;
    const state={cursor:page.next,version:(previous?.version??0)+1,scanned:(previous?.scanned??0)+page.scanned,
      inserted:(previous?.inserted??0)+result.inserted,failed:(previous?.failed??0)+result.failed,
      conflicts:(previous?.conflicts??0)+result.conflicts,duplicates:(previous?.duplicates??0)+result.duplicates,lastPageAt:new Date().toISOString(),hasMore:page.hasMore};
    await tx.query(`INSERT INTO system_settings(key,value,updated_at) VALUES($1,$2,now())
      ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()`,[key,state]);
    await tx.query("COMMIT");
    return result;
  }catch(e){await tx.query("ROLLBACK");throw e;}finally{tx.release();}
}

// The route also enforces current access to the contact. Recheck the exact
// mailbox owner and current identity here even for an otherwise privileged admin.
export async function privateHistory(pool:Pool|PoolClient,contactId:number,actorId:string,limit:number,sentOnly=false){
  const {rows}=await pool.query(`WITH target AS MATERIALIZED (
      SELECT c.id,btrim(c.ghl_contact_id) AS ghl_contact_id,lower(btrim(c.email)) AS email FROM contacts c
      JOIN users u ON u.id=$2 AND u.account_state='active' AND u.role='admin' AND lower(u.email)=$3
      WHERE c.id=$1 AND c.archived_at IS NULL AND c.record_class='production'
    ), verified AS MATERIALIZED (
      SELECT t.*,NOT EXISTS (SELECT 1 FROM contacts other WHERE other.id<>t.id AND lower(btrim(other.email))=t.email) AS unique_email
      FROM target t
    )
    , canonical_keys AS MATERIALIZED (
      SELECT DISTINCT k FROM communication_events e
      CROSS JOIN LATERAL unnest(ARRAY[e.external_message_id,e.ghl_message_id,e.metadata->>'providerMessageId',e.metadata->>'nativeMessageId'] ||
        ARRAY(SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(e.metadata->'metaAliases')='array' THEN e.metadata->'metaAliases' ELSE '[]'::jsonb END))) k
      WHERE k IS NOT NULL AND EXISTS(SELECT 1 FROM verified)
    )
    SELECT r.id,r.source,r.provider_message_id,r.native_thread_id,r.direction,r.occurred_at,r.payload,v.email,v.unique_email
    FROM crm_communication_receipts r JOIN verified v ON r.payload->>'contactId'=v.id::text
    JOIN crm_communication_accounts a USING(source,account_id)
    WHERE r.provider_event_id='contact-history:v1:'||r.provider_message_id AND r.payload->>'historyVersion'='1'
      AND a.state='active' AND a.direction IN ('read','bidirectional')
      AND ((r.source='gmail' AND r.account_id=$3 AND (a.owner_user_id IS NULL OR a.owner_user_id=$2) AND v.unique_email)
        OR (r.source='ghl' AND r.account_id=$4 AND ((r.payload->>'ghlId'=v.ghl_contact_id AND NOT EXISTS (SELECT 1 FROM contacts other WHERE other.id<>v.id AND btrim(other.ghl_contact_id)=v.ghl_contact_id)) OR
          (r.payload ? 'observedGhlId' AND r.payload ? 'emailHash' AND v.unique_email AND
            (nullif(trim(v.ghl_contact_id),'') IS NULL OR v.ghl_contact_id=r.payload->>'observedGhlId') AND
            NOT EXISTS (SELECT 1 FROM contacts other WHERE other.id<>v.id AND btrim(other.ghl_contact_id)=r.payload->>'observedGhlId')))))
      AND (NOT $6::boolean OR (r.direction='outbound' AND r.payload->>'channel' IN ('email','sms')
        AND r.payload->>'status' IN ('sent','delivered','read','opened','clicked','failed','undelivered','bounced')
        AND NOT EXISTS (SELECT 1 FROM outbound_send_log l WHERE l.contact_id=$1 AND r.payload->'aliases' ? l.provider_message_id)))
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(r.payload->'aliases') entry(alias)
        JOIN canonical_keys ON k=alias)
    ORDER BY r.occurred_at DESC,r.id LIMIT $5`,[contactId,actorId,owner,libertyLocation,limit,sentOnly]);
  return rows.filter(r=>!r.payload.emailHash || r.unique_email && r.email && r.payload.emailHash===hash(r.email)).map(r=>({
    id:"history-"+r.id,contactId,channel:r.payload.channel,provider:r.source,direction:r.direction,
    subject:r.payload.subject??null,body:null,status:r.payload.status,visibility:"Restricted",
    createdAt:r.occurred_at,sentBy:"unknown",externalMessageId:r.provider_message_id,
    metadata:{history:true,threadId:r.native_thread_id},
    ...(sentOnly && r.payload.emailHash ? {recipient:r.email} : {})
  }));
}

// A Gmail Message-ID can already be represented by an exact HighLevel import.
// The timeline reads the original event. Surface its delivery here too when
// there is no send-log entry under any of its verified message IDs.
export async function retainedHighLevelDeliveries(pool:Pool|PoolClient,contactId:number,actorId:string){
  const {rows}=await pool.query(`
    SELECT 'event-'||e.id AS id,e.channel,e.subject,e.status,e.created_at AS "createdAt",
      'HighLevel' AS source,'Restricted' AS visibility
    FROM communication_events e
    JOIN contacts c ON c.id=e.contact_id AND c.archived_at IS NULL AND c.record_class='production'
    JOIN users u ON u.id=$2 AND u.account_state='active' AND u.role='admin' AND lower(u.email)=$3
    WHERE e.contact_id=$1 AND e.provider='ghl' AND e.direction='outbound' AND e.channel IN ('email','sms')
      AND e.receipt_key IS NOT NULL AND nullif(e.ghl_message_id,'') IS NOT NULL
      AND e.metadata->>'locationId'=$4 AND e.metadata->>'source'='meta_lead_history'
      AND e.status IN ('sent','delivered','read','opened','clicked','failed','undelivered','bounced')
      AND EXISTS (SELECT FROM crm_communication_accounts a WHERE a.source='ghl' AND a.account_id=$4
        AND a.state='active' AND a.direction IN ('read','bidirectional'))
      AND NOT EXISTS (SELECT FROM outbound_send_log l WHERE l.contact_id=$1 AND
        (l.provider_message_id IN (e.external_message_id,e.ghl_message_id,e.metadata->>'providerMessageId',e.metadata->>'nativeMessageId')
          OR e.metadata->'metaAliases' ? l.provider_message_id))
    ORDER BY e.created_at DESC,e.id DESC LIMIT 200`,[contactId,actorId,owner,libertyLocation]);
  return rows;
}
