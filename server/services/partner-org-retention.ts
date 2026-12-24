import {sql} from 'drizzle-orm';
import {db} from '../db';
import {recordsActor,recordsCommand,recordRows,recordsHash,type RecordsTx} from './records-command';
import {auditChange} from './audit-change';
import {WorkCommandError,type WorkActor} from './work-item-command';
type Action='archive'|'restore';
class PartnerOrgPermissionError extends Error {readonly status=403;constructor(){super('Admin only.')}}
const policy='Local archive retains organization, members, referrals, proposals and financial history. Portal access stops; old sessions remain invalid after restore. No provider copies, commissions, messages or linked records are deleted or sent.';
async function inspect(tx:RecordsTx,actor:WorkActor,id:number,action:Action){
 const p=await recordsActor(tx,actor,true);if(p.role!=='admin')throw new PartnerOrgPermissionError();
 const root=recordRows(await tx.execute(sql`SELECT * FROM partner_organizations WHERE id=${id} FOR UPDATE`))[0];if(!root)throw new WorkCommandError('Organization unavailable.',404);
 const graph:unknown[]=[],dependencies:Array<{kind:string;id:number;label:string;status:string}>=[];
 for(const table of ['partner_org_users','contacts','deals','co_branded_proposals','agent_payouts']){
  const rows=recordRows(await tx.execute(sql`SELECT * FROM ${sql.raw(table)} WHERE partner_org_id=${id} ORDER BY id LIMIT 1001 FOR SHARE`));
  if(rows.length>1000)throw new WorkCommandError('More than 1000 linked '+table.replaceAll('_',' ')+' need a separate review. Nothing changed.',409);
  graph.push([table,rows]);
  dependencies.push(...rows.map(r=>({kind:table,id:r.id,label:r.name??r.merchant_name??r.first_name??`Retained ${table.replaceAll('_',' ')} #${r.id}`,status:r.status??r.stage??'retained'})));
 }
 const blocked=action==='archive'?!!root.archived_at:!root.archived_at;
 return {id,name:root.name,action,blocked,reason:blocked?(action==='archive'?'Already archived.':'Only archived organizations can be restored.'):null,before:root.status,after:action==='archive'?'archived':root.archive_prior_status,dependencies,policy,fingerprint:recordsHash([action,root,graph])};
}
export function previewPartnerOrgRetention(actor:WorkActor,id:number,action:Action){return db.transaction(tx=>inspect(tx,actor,id,action))}
export function changePartnerOrgRetention(actor:WorkActor,id:number,b:{action:Action;reason:string;fingerprint:string;commandId:string;confirmed:true}){
 return recordsCommand(actor,b.commandId,'partner_org_retention',{id,...b},async(tx,p)=>{
  if(p.role!=='admin')throw new PartnerOrgPermissionError();
  const view=await inspect(tx,actor,id,b.action);if(view.blocked||view.fingerprint!==b.fingerprint)throw new WorkCommandError('Organization or linked records changed. Review the current impact before confirming.',409);
  await tx.execute(sql`UPDATE partner_organizations SET status=${view.after},archived_at=${b.action==='archive'?sql`clock_timestamp()`:sql`NULL`},archive_prior_status=${b.action==='archive'?view.before:null},archive_version=archive_version+1,updated_at=clock_timestamp() WHERE id=${id}`);
  await auditChange({userId:actor.id,action:'partner_org_'+b.action,entityType:'partner_organization',entityId:id,before:{status:view.before},after:{status:view.after},details:{reason:b.reason,commandId:b.commandId,providerEffects:false,linkedRecordsRetained:true}},tx);
  return {id,status:view.after,archived:b.action==='archive',providerEffects:false,policy};
 },true);
}
