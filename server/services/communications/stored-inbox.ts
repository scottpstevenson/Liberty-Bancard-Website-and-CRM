import {sql} from 'drizzle-orm';
import {PgDialect} from 'drizzle-orm/pg-core';
import {communicationVisibilityPredicate} from './message-visibility';
import {createHash,createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import type {Pool,PoolClient} from 'pg';
import {inboxHistory,historyKeyForSource} from './stored-inbox-sync';
import {parseWorklistQuery,crmInboxSources} from '../../../shared/inbox-worklist';
import {WorkCommandError,type WorkActor} from '../work-item-command';
import {storedInboxHeaders} from '../ghl-message-normalization';
import {ownerEmailText} from '../owner-email';
const digest=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
const channelSource=`coalesce(i.source_projection->>'source',CASE i.source_item_type WHEN 'site' THEN 'live_chat' WHEN 'sms' THEN 'ghl_sms' WHEN 'ghl_chat' THEN 'ghl_chat' WHEN 'voicemail' THEN 'ghl_voicemail' ELSE CASE WHEN i.source_namespace='audit:local' THEN 'email_audit' ELSE 'ghl_email' END END)`;
const newestType={email_audit:'email',ghl_email:'email',ghl_sms:'sms',ghl_chat:'ghl_chat',ghl_voicemail:'voicemail',live_chat:'site'} as const;
const secret=()=>{if(!process.env.SESSION_SECRET)throw Error('Inbox cursor authority unavailable');return process.env.SESSION_SECRET};
const sign=(body:string)=>createHmac('sha256',secret()).update(body).digest('base64url');
/** Older Sales reply observations kept a snippet without the email subject. Resolve the exact audit
 * and canonical event together, for this authorized page only. Nothing is copied into team-visible storage. */
export async function readAuditSubjects(db: Pool | PoolClient, actorId: string, itemIds: number[]) {
  const subjects = new Map<number, string>();
  if (!itemIds.length) return subjects;
  const visible = new PgDialect().sqlToQuery(communicationVisibilityPredicate(sql`e`, sql.raw("$2"))).sql;
  const {rows} = await db.query(`SELECT i.id, coalesce(nullif(trim(a.details->>'subject'),''), e.subject) AS subject
    FROM inbox_items i JOIN users p ON p.id=$2
    JOIN audit_logs a ON a.id=substring(i.source_item_id FROM '^email:([1-9][0-9]{0,9})$')::bigint
    JOIN communication_events e ON e.id=substring(a.details->>'communicationEventId' FROM '^([1-9][0-9]{0,9})$')::bigint
    JOIN contacts c ON c.id=i.contact_id AND c.archived_at IS NULL
    WHERE i.id=ANY($1::int[]) AND i.source_namespace='audit:local' AND i.source_item_type='email'
      AND a.entity_type='contact' AND a.entity_id=i.contact_id AND e.contact_id=i.contact_id
      AND a.action IN ('email_inbound','inbound_email_received','inbound_message_processed')
      AND a.details->>'channel'='email' AND e.channel='email' AND e.direction='inbound'
      AND (p.role<>'agent' OR ${ownerEmailText("c.assigned_to","p.email")})
      AND (p.role='admin' OR (coalesce(a.details->>'visibility','Team')<>'Restricted'
        AND e.automation_stop_reason IS DISTINCT FROM 'sfp_sales_reply'))
      AND ${visible}`, [itemIds, actorId]);
  for (const row of rows) {
    const subject = storedInboxHeaders({subject:row.subject}).subject;
    if (subject) subjects.set(row.id, subject);
  }
  return subjects;
}
export async function readStoredInbox(pool:Pool,actor:WorkActor,raw:Record<string,unknown>,countOnly=false){
 const q=z.object({channel:z.enum(['all','email','sms','ghl_chat','voicemail','site']).default('all'),filter:z.enum(['all','unread','needs_reply']).default('all'),q:z.string().trim().max(160).default(''),limit:z.coerce.number().int().min(1).max(200).default(50),cursor:z.string().max(4096).optional()}).parse(Object.fromEntries(['channel','filter','q','limit','cursor'].filter(k=>raw[k]!==undefined).map(k=>[k,raw[k]])));
 // A site row is updated in place on each visitor reply. Page sessions by
 // their immutable admission id so a reply cannot move a row past the cursor.
 const siteSessions=q.channel==='site';
 const order=siteSessions?'i.id DESC':"coalesce(i.source_received_at,i.created_at AT TIME ZONE 'UTC') DESC,i.id DESC";
 const work=parseWorklistQuery(raw),queryKey=digest([siteSessions?'site-admission-v1':q.channel,q.filter,q.q,q.limit,work]);
 const client=await pool.connect();try{
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await client.query("SET LOCAL statement_timeout='5s'");
 const {rows:[p]}=await client.query('SELECT id,email,role,auth_epoch,account_version,account_state FROM users WHERE id=$1',[actor.id]);
 if(!p||!['admin','manager','agent'].includes(p.role)||p.account_state!=='active'||p.auth_epoch!==actor.authEpoch||p.account_version!==actor.accountVersion)throw new WorkCommandError('Inbox unavailable',404);
 const actorKey=digest(p),params:unknown[]=[];const bind=(v:unknown)=>{params.push(v);return '$'+params.length};
 const terms=[`i.source_item_type IN('email','sms','ghl_chat','voicemail','site')`,`(i.source_item_type<>'site' OR lc.id IS NOT NULL) AND (CASE WHEN i.source_item_type='site' THEN lc.contact_id ELSE i.contact_id END IS NULL OR (c.id IS NOT NULL AND c.archived_at IS NULL))`];
 if(p.role==='agent')terms.push(ownerEmailText("c.assigned_to",bind(p.email)));
 terms.push(`(coalesce(i.source_projection->>'visibility','Team')<>'Restricted' OR ${bind(p.role==='admin')} OR i.owner_id=${bind(p.id)} OR coalesce(i.source_projection->'allowedUserIds','[]'::jsonb) ? ${bind(p.id)})`);
 // The stored snippet is an immutable observation. Recheck its current source before
 // counting, searching or paginating. Only fixed aliases and a bound parameter enter SQL.
 const viewerParam=bind(p.id);
 const visible=(alias:'original'|'reply'|'e')=>new PgDialect().sqlToQuery(
  communicationVisibilityPredicate(sql.raw(alias),sql.raw(viewerParam))).sql;
 terms.push(`(coalesce(i.source_namespace,'') NOT IN ('canonical:local','timeline') OR EXISTS(
  SELECT 1 FROM communication_events original
  WHERE original.id=CASE WHEN i.source_namespace='timeline' THEN substring(i.source_item_id FROM '^([1-9][0-9]{0,9})$')::bigint
    ELSE substring(i.source_item_id FROM '^event:([1-9][0-9]{0,9})$')::bigint END
  AND original.contact_id IS NOT DISTINCT FROM i.contact_id AND ${visible('original')}))`);
 if(q.channel!=='all')terms.push(`i.source_item_type=${bind(q.channel)}`);
 if(work.source!=='all')terms.push(`${channelSource}=${bind(work.source)}`);
 if(work.owner==='me')terms.push(`i.owner_id=${bind(p.id)}`);if(work.owner==='unassigned')terms.push('i.owner_id IS NULL');
 if(work.owner==='team'||work.department!=='all')terms.push(`i.department=${bind(work.department)}`);
 if(work.company)terms.push(`c.company_name ILIKE ${bind('%'+work.company+'%')}`);
 if(work.companyId)terms.push(`EXISTS(SELECT 1 FROM contact_companies cc WHERE cc.contact_id=c.id AND cc.company_id=${bind(work.companyId)})`);
 if(work.contactId)terms.push(`c.id=${bind(work.contactId)}`);
 // Messages whose sender matched no single live contact. Agents never reach these rows (their scope requires an owned contact).
 if(work.sender==='unknown')terms.push('c.id IS NULL');
 if(q.q)terms.push(`to_tsvector('simple',coalesce(i.source_body,'')||' '||coalesce(i.source_projection->>'subject','')||' '||coalesce(i.source_projection->>'sender','')) @@ websearch_to_tsquery('simple',${bind(q.q)})`);
 if(q.filter!=='all')terms.push(`i.status='new' AND coalesce(i.source_projection->>'isRead','false')<>'true'`);
 if(q.filter==='needs_reply')terms.push(`NOT EXISTS(SELECT 1 FROM communication_events reply WHERE ${visible('reply')} AND reply.direction='outbound' AND reply.status IN('sent','delivered','opened','clicked','replied') AND reply.contact_id=i.contact_id AND (reply.created_at AT TIME ZONE 'UTC')>=i.source_received_at AND i.provider_conversation_id IS NOT NULL AND reply.metadata->>'nativeThreadId'=i.provider_conversation_id AND coalesce(reply.metadata->>'nativeAccountId',reply.metadata->>'providerAccountId',reply.metadata->>'locationId','')=coalesce(i.source_projection->>'accountId',''))`);
 const where=terms.join(' AND '),from=`FROM inbox_items i LEFT JOIN live_chats lc ON i.source_item_type='site' AND lc.session_id=i.provider_conversation_id LEFT JOIN contacts c ON c.id=CASE WHEN i.source_item_type='site' THEN lc.contact_id ELSE i.contact_id END`,baseParams=[...params];
 const {rows:[totals]}=await client.query(`SELECT count(*)::int AS count ${from} WHERE ${where}`,baseParams);
 const href='/dashboard/comms-hub?'+new URLSearchParams({channel:q.channel,filter:q.filter,...(q.q?{q:q.q}:{}),...Object.fromEntries(Object.entries(work).filter(([,v])=>v!==undefined).map(([k,v])=>[k,String(v)]))});
 if(countOnly){await client.query('COMMIT');return {count:totals.count,href,scope:'retained_local_messages',asOf:new Date().toISOString()};}
 let boundary='';if(q.cursor){try{const [body,sig]=q.cursor.split('.');const expected=Buffer.from(sign(body)),actual=Buffer.from(sig??'');if(actual.length!==expected.length||!timingSafeEqual(actual,expected))throw Error();const c=JSON.parse(Buffer.from(body,'base64url').toString());if(c.query!==queryKey||c.actor!==actorKey||!Number.isSafeInteger(c.id)||!Number.isFinite(Date.parse(c.time)))throw Error();boundary=siteSessions?` AND i.id<${bind(c.id)}`:` AND (coalesce(i.source_received_at,i.created_at AT TIME ZONE 'UTC'),i.id)<(${bind(c.time)}::timestamptz,${bind(c.id)})`;}catch{throw new WorkCommandError('Inbox cursor changed. Reload the results.',400)}}
 const {rows}=await client.query(`WITH selected AS MATERIALIZED(SELECT i.*,c.id AS authorized_contact_id,c.first_name,c.last_name,c.company_name ${from} WHERE ${where}${boundary} ORDER BY ${order} LIMIT ${bind(q.limit+1)}) SELECT i.*,${channelSource} AS source,d.name AS deal_name,d.id AS visible_deal_id,
 coalesce(i.source_received_at,i.created_at AT TIME ZONE 'UTC') AS received,
 r.created_at AT TIME ZONE 'UTC' AS last_reply_at,r.direction AS last_reply_direction
 FROM selected i LEFT JOIN deals d ON d.id=i.deal_id AND d.archived_at IS NULL AND (${bind(p.role!=='agent')} OR ${ownerEmailText("d.owner",bind(p.email))})
 LEFT JOIN LATERAL(SELECT e.created_at,e.direction FROM communication_events e WHERE ${visible('e')} AND e.contact_id=i.contact_id AND i.provider_conversation_id IS NOT NULL AND e.metadata->>'nativeThreadId'=i.provider_conversation_id AND coalesce(e.metadata->>'nativeAccountId',e.metadata->>'providerAccountId',e.metadata->>'locationId','')=coalesce(i.source_projection->>'accountId','') AND (e.direction='inbound' OR e.status IN('sent','delivered','opened','clicked','replied')) ORDER BY e.created_at DESC,e.id DESC LIMIT 1) r ON true
 ORDER BY ${order}`,params);
 const page=rows.slice(0,q.limit),last=page.at(-1);let nextCursor=null;if(rows.length>q.limit&&last){const body=Buffer.from(JSON.stringify({query:queryKey,actor:actorKey,id:last.id,time:last.received.toISOString()})).toString('base64url');nextCursor=body+'.'+sign(body)}
 const auditSubjects=await readAuditSubjects(client,p.id,page.filter(r=>r.source_namespace==='audit:local'&&!r.source_projection?.subject).map(r=>r.id));
 const {rows:health}=await client.query("SELECT source,max(last_read_at) AS observed FROM crm_communication_accounts GROUP BY source");
 const history=await inboxHistory(client);
 const {rows:[newest]}=await client.query(`SELECT ${crmInboxSources.map(source=>`(SELECT coalesce(i.source_received_at,i.created_at AT TIME ZONE 'UTC') FROM inbox_items i WHERE i.source_item_type='${newestType[source]}' AND ${channelSource}='${source}' ORDER BY coalesce(i.source_received_at,i.created_at AT TIME ZONE 'UTC') DESC,i.id DESC LIMIT 1) AS ${source}`).join(',')}`);
 const shown=crmInboxSources.filter(s=>work.source==='all'||s===work.source),loaded=shown.every(source=>history[historyKeyForSource(source)].state==='done');
 await client.query('COMMIT');
 return {items:page.map(r=>{
  const headers=storedInboxHeaders(r.source_projection);
  const contactName=[r.first_name,r.last_name].filter(Boolean).join(' ').trim()||headers.senderName||r.company_name||
    (r.source==='ghl_email'?'HighLevel sender unavailable':'Sender unavailable');
  return {id:(r.source_namespace??'legacy')+'::'+r.source_item_id,contactId:r.authorized_contact_id??null,contactName,senderName:headers.senderName,senderAddress:headers.senderAddress,companyName:r.company_name??'',channel:r.source_item_type,direction:'inbound',detailAccess:r.authorized_contact_id?'authorized_read':r.source_item_type==='email'&&r.source_namespace==='audit:local'?'unlinked_email_read':r.source_item_type==='site'?undefined:'unmapped_contact',body:r.source_item_type==='site'?'':r.source_body??'',preview:(r.source_body??'').slice(0,180),subject:headers.subject??auditSubjects.get(r.id)??'',durationSeconds:Number(r.source_projection?.durationSeconds)||null,hasRecording:r.source_projection?.hasRecording===true,receivedAt:r.received.toISOString(),isRead:r.status!=='new'||r.source_projection?.isRead===true,intentLabel:null,confidence:null,ghlConversationId:r.provider_conversation_id,liveChatSessionId:r.source_item_type==='site'?r.source_projection?.liveChatSessionId:undefined,liveChatStatus:r.source_item_type==='site'?r.source_projection?.liveChatStatus:undefined,work:{ownerId:r.owner_id,department:r.department},deal:r.visible_deal_id?{id:r.visible_deal_id,name:r.deal_name}:null,lastReply:r.last_reply_at?{at:r.last_reply_at.toISOString(),direction:r.last_reply_direction}:null,visibility:r.source_projection?.visibility==='Restricted'?'Restricted':'Team',senderIdentity:r.source_projection?.accountId??null,version:r.version,unknownSender:r.authorized_contact_id===null?r.source_projection?.unknownSender??'unlinked':null};}),knownFilteredCount:totals.count,hasMoreKnown:!!nextCursor,totalIsExact:true,complete:!nextCursor&&loaded,historyComplete:loaded,partial:false,resultScope:'retained_local_messages',sourceScope:'retained_local_messages',nextCursor,sourceStatus:shown.map(source=>{const h=history[historyKeyForSource(source)];
  // Until its older messages are copied a source is incomplete, whatever its live connection says.
  return {source,status:h.state==='done'?'ok':'incomplete',fetched:page.filter(r=>r.source===source).length,truncated:!!nextCursor,
   history:{state:h.state,percent:h.percent,checkedAt:h.checkedAt},newestMessageAt:newest[source]?.toISOString()??null,
   lastSyncAt:health.find(a=>a.source===(source.startsWith('ghl')?'ghl':source==='live_chat'?'site_chat':null))?.observed?.toISOString()??null,syncState:'source_observation_only'};})};
 }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
}
