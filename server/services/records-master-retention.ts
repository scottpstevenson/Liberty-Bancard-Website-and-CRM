import {sql,type SQL} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordRows,recordsHash,type RecordsTx} from './records-command';
import {auditChange} from './audit-change';
import {WorkCommandError,type WorkActor} from './work-item-command';
export const masterRetentionPolicy='Local CRM Archive and Delete to Trash are distinct, reversible states. Trash restores to its prior Active or Archived state. All relationships, child records, original files, messages, MIDs and financial history are retained. Named open/scheduled targets must be resolved through their current authorities first. Archive does not cancel linked work or suppress contacts; restore resumes nothing and grants no access. Separately owned discovery inventory is retained.';
type Kind='company'|'location';
type Plan={kind:Kind;ids:number[];patch:Record<string,string>;reason?:string};
const tableFor={company:'companies',location:'businesses'};
const inIds=(col:SQL,ids:number[])=>ids.length?sql`${col} IN (${sql.join(ids.map(id=>sql`${id}`),sql`,`)})`:sql`FALSE`;
/** Lock root rows first. Existing FK relationships cannot be inserted against
 * these roots while confirmation runs; existing dependency rows are share locked.
 * The complete graph is re-read at confirmation, never a cached list count. */
export async function inspectMasterRetention(tx:RecordsTx,actor:WorkActor,plan:Plan){
 await recordsActor(tx,actor,true);
 const ids=[...new Set(plan.ids)].sort((a,b)=>a-b),results=[];
 const roots=recordRows(await tx.execute(sql`SELECT * FROM ${sql.raw(tableFor[plan.kind])} WHERE id IN(${sql.join(ids.map(id=>sql`${id}`),sql`,`)}) ORDER BY id FOR UPDATE`));
 for(const id of ids){
  const root=roots.find(r=>r.id===id);
  const retention=recordRows(await tx.execute(sql`SELECT * FROM crm_master_record_retention WHERE kind=${plan.kind} AND record_id=${id} FOR UPDATE`))[0]??{state:'active',version:0};
  const details:Array<{kind:string;id:number|string;label:string;status:string;blocking:boolean}>=[],snapshots:unknown[]=[],dependencies:Record<string,number>={};
  async function load(kind:string,query:SQL,label:(r:any)=>string,status:(r:any)=>string,blocking:(r:any)=>boolean=()=>false){
   const rows=recordRows(await tx.execute(query));if(rows.length>1000)throw new WorkCommandError('More than 1000 '+kind.replaceAll('_',' ')+' require review for one master. Use their existing authorities before retrying; nothing changed.',409);dependencies[kind]=rows.length;snapshots.push([kind,rows]);
   for(const r of rows)details.push({kind,id:r.id,label:label(r),status:status(r),blocking:blocking(r)});
   return rows;
  }
  if(root){
   const people=await load('contacts',sql`SELECT * FROM contacts WHERE ${plan.kind==='company'?sql`id IN(SELECT contact_id FROM contact_companies WHERE company_id=${id})`:sql`business_id=${id} OR id IN(SELECT contact_id FROM contact_business_link_decisions WHERE business_id=${id} AND decision='verified' AND superseded_at IS NULL)`} ORDER BY id LIMIT 1001 FOR UPDATE`,r=>[r.first_name,r.last_name].filter(Boolean).join(' '),r=>r.archived_at?'archived':r.record_class);
   const personIds=people.map(r=>r.id);
   const deals=await load('opportunities',sql`SELECT * FROM deals WHERE ${plan.kind==='company'?sql`company_id=${id} OR`:sql``} ${inIds(sql`contact_id`,personIds)} ORDER BY id LIMIT 1001 FOR UPDATE`,r=>r.name??`Opportunity #${r.id}`,r=>r.stage??'unclassified',r=>!r.archived_at&&!['Closed Won','Closed Lost','Cancelled','Live (First Batch)','Active (7 Days)','Active (30 Days)'].includes(r.stage??''));
   const dealIds=deals.map(r=>r.id),children=sql`(${inIds(sql`contact_id`,personIds)} OR ${inIds(sql`deal_id`,dealIds)})`;
   if(plan.kind==='company'){
    await load('memberships',sql`SELECT * FROM contact_companies WHERE company_id=${id} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Contact #${r.contact_id} · ${r.role??'member'}`,()=> 'retained');
    await load('hierarchy',sql`SELECT * FROM crm_company_relationships WHERE parent_company_id=${id} OR child_company_id=${id} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Company #${r.parent_company_id} → #${r.child_company_id}`,r=>r.archived_at?'archived':'active');
   }
   await load('workspace_links',sql`SELECT * FROM crm_business_company_links WHERE ${plan.kind==='company'?sql`company_id=${id}`:sql`business_id=${id}`} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Company #${r.company_id} → Location #${r.business_id}`,r=>r.archived_at?'archived':'active');
   await load('relationship_reviews',sql`SELECT * FROM crm_company_relationship_reviews WHERE ${plan.kind==='company'?sql`company_id=${id}`:sql`business_id=${id}`} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Identity review #${r.id}`,r=>r.status,r=>r.status==='pending');
   await load('commercial_mapping',sql`SELECT * FROM legacy_company_mapping_decisions WHERE ${plan.kind==='company'?sql`company_id=${id}`:sql`business_id=${id}`} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Commercial mapping decision #${r.id}`,r=>r.decision);
   await load('financial_history',sql`SELECT * FROM merchant_residuals WHERE ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Retained merchant financial row #${r.id}`,r=>r.month);
   await load('tasks',sql`SELECT * FROM tasks WHERE ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>r.title,r=>r.authority_state,r=>!r.deleted_at&&['open','in_progress'].includes(r.authority_state));
   await load('tickets',sql`SELECT * FROM tickets WHERE ${inIds(sql`contact_id`,personIds)} ORDER BY id LIMIT 1001 FOR SHARE`,r=>r.subject,r=>r.authority_state,r=>['open','in_progress'].includes(r.authority_state));
   await load('documents',sql`SELECT * FROM documents WHERE ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>r.file_name,r=>r.status??'pending');
   await load('applications',sql`SELECT * FROM merchant_applications WHERE ${plan.kind==='company'?sql`company_id=${id} OR`:sql``} ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>r.legal_business_name??`Application #${r.id}`,r=>r.status??'draft',r=>!['draft','in_progress','cancelled','canceled','withdrawn','rejected','declined','closed','archived'].includes(r.status??''));
   await load('merchant_accounts',sql`SELECT * FROM merchant_mids WHERE ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Merchant account #${r.id}`,r=>r.status,r=>!['closed','cancelled','canceled'].includes(r.status));
   await load('enrollments',sql`SELECT * FROM sequence_enrollments WHERE ${children} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Sequence #${r.sequence_id} · Enrollment #${r.id}`,r=>r.status??'unknown',r=>!['paused','completed','cancelled','canceled','stopped','exited','unsubscribed','archived'].includes(r.status??''));
   await load('outbound_messages',sql`SELECT * FROM outbound_messages WHERE ${inIds(sql`contact_id`,personIds)} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Campaign #${r.campaign_id??'none'} · Message #${r.id}`,r=>r.status??'unknown',r=>!['sent','delivered','opened','replied','bounced','skipped','unsubscribed','cancelled','canceled','dead_letter'].includes(r.status??''));
   await load('workflow_runs',sql`SELECT * FROM workflow_runs WHERE (entity_type='contact' AND ${inIds(sql`entity_id`,personIds)}) OR (entity_type='deal' AND ${inIds(sql`entity_id`,dealIds)}) OR (entity_type=${plan.kind==='company'?'company':'business'} AND entity_id=${id}) ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Workflow #${r.workflow_id} · Run #${r.id}`,r=>r.status??'unknown',r=>!['completed','cancelled','canceled','aborted','retired','superseded'].includes(r.status??''));
   await load('boarding_outbox',sql`SELECT * FROM deal_boarding_outbox WHERE ${inIds(sql`deal_id`,dealIds)} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Opportunity #${r.deal_id} · Processor outbox #${r.id}`,r=>r.status,r=>!['delivered','cancelled','canceled','dead_letter'].includes(r.status));
   await load('stage_effects',sql`SELECT * FROM deal_stage_effect_intents WHERE ${inIds(sql`deal_id`,dealIds)} ORDER BY id LIMIT 1001 FOR SHARE`,r=>`Opportunity #${r.deal_id} · Effect #${r.id}`,r=>r.status??r.state??'unknown',r=>!['succeeded','complete','completed','cancelled','canceled','dead_letter','skipped'].includes(r.status??r.state??''));
  }
  let reason:string|null=!root?'This record is no longer available.':null;
  if(root&&retention.state===plan.patch.retention)reason=`This record is already ${retention.state==='trashed'?'in Trash':retention.state}.`;
  if(root&&retention.state==='trashed'&&plan.patch.retention!=='restore')reason='This record is in Trash. Restore it first.';
  if(root&&plan.patch.retention==='restore'&&retention.state!=='trashed')reason='This record is not in Trash.';
  if(root&&plan.patch.retention==='trashed'&&root.record_class!=='production')reason='This has not been confirmed as a real business, so it cannot go to Trash. You can archive it instead.';
  const target=plan.patch.retention==='restore'?retention.restore_state:plan.patch.retention;
  const blocking=details.filter(d=>d.blocking);
  if(root&&['archived','trashed'].includes(plan.patch.retention)&&blocking.length)reason=`Finish or cancel ${blocking.length} open or scheduled ${blocking.length===1?'item':'items'} linked to this record first.`;
  results.push({id,label:root?(root.legal_name??root.canonical_name):'Unavailable record',eligible:!reason,reason,before:{retention:retention.state},after:{retention:target},owner:root?.steward_user_id??null,dependencies,dependencyDetails:details,recordVersion:retention.version,fence:null,privateFingerprint:recordsHash([root??null,retention,snapshots])});
 }
 return {results,fingerprint:recordsHash([plan.kind,plan.patch,plan.reason??'',results]),matched:ids.length,eligible:results.filter(r=>r.eligible).length,blocked:results.filter(r=>!r.eligible).length};
}
export async function applyMasterRetention(tx:RecordsTx,actor:WorkActor,plan:Plan,commandId:string,reason:string){
 for(const id of [...plan.ids].sort((a,b)=>a-b)){
  const prior=recordRows(await tx.execute(sql`SELECT * FROM crm_master_record_retention WHERE kind=${plan.kind} AND record_id=${id}`))[0]??null;
  const next=plan.patch.retention==='restore'?prior?.restore_state:plan.patch.retention;
  const restoreState=next==='trashed'?(prior?.state??'active'):null;
  await tx.execute(sql`INSERT INTO crm_master_record_retention(kind,record_id,state,restore_state,reason,changed_by) VALUES(${plan.kind},${id},${next},${restoreState},${reason},${actor.id}) ON CONFLICT(kind,record_id) DO UPDATE SET state=excluded.state,restore_state=excluded.restore_state,reason=excluded.reason,changed_by=excluded.changed_by,changed_at=clock_timestamp(),version=crm_master_record_retention.version+1`);
  await auditChange({userId:actor.id,action:'local_master_'+(plan.patch.retention==='restore'?'restored_from_trash':next),entityType:plan.kind,entityId:id,before:prior,after:{state:next,restoreState},details:{commandId,reason,relationshipsRetained:true,providerEffects:false,outreachResumed:false}},tx);
 }
}
export async function readMasterArchive(actor:WorkActor,kind:Kind,q='',after=0,state:'archived'|'trashed'='archived'){
 return db.transaction(async tx=>{
  await recordsActor(tx,actor,true);const name=kind==='company'?'legal_name':'canonical_name';
  const rows=recordRows(await tx.execute(sql`SELECT m.record_id AS id,m.version,m.changed_at AS "archivedAt",m.reason,m.state,m.restore_state AS "restoreState",r.${sql.raw(name)} AS name FROM crm_master_record_retention m JOIN ${sql.raw(tableFor[kind])} r ON r.id=m.record_id WHERE m.kind=${kind} AND m.state=${state} AND m.record_id>${after} AND strpos(lower(r.${sql.raw(name)}),lower(${q}))>0 ORDER BY m.record_id LIMIT 26`));
  return {items:rows.slice(0,25),nextCursor:rows.length>25?rows[24].id:null,policy:masterRetentionPolicy};
 });
}
