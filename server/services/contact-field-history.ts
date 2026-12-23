import {sql} from 'drizzle-orm';import {db} from '../db';
import {recordsActor,recordRows} from './records-command';import {WorkCommandError,type WorkActor} from './work-item-command';
const fields=new Set(['firstName','lastName','email','phone','companyName','vertical','monthlyVolume','currentProvider','preferredChannel','referralSource','city','state','postalCode','website','notes','tags','assignedTo','status','lifecycleState']);
export async function readContactFieldHistory(actor:WorkActor,id:number,before=0){
 return db.transaction(async tx=>{
  const p=await recordsActor(tx,actor);
  const contact=recordRows(await tx.execute(sql`SELECT assigned_to,record_class,archived_at FROM contacts WHERE id=${id} FOR SHARE`))[0];
  if(!contact||p.role==='agent'&&(contact.archived_at||contact.record_class!=='production'||!contact.assigned_to||contact.assigned_to.trim().toLowerCase()!==p.email?.trim().toLowerCase()))throw new WorkCommandError('Contact history unavailable.',404);
  const rows=recordRows(await tx.execute(sql`SELECT a.id,a.created_at AS "createdAt",a.action,a.before_state,a.after_state,coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),'Staff member') AS "actorName" FROM audit_logs a LEFT JOIN users u ON u.id=a.user_id WHERE a.entity_type='contact' AND a.entity_id=${id} AND a.action IN ('contact_updated','local_record_metadata_changed','contact_bulk_assigned','contact_assigned') ${before?sql`AND a.id<${before}`:sql``} ORDER BY a.id DESC LIMIT 26`));
  return {items:rows.slice(0,25).map(({before_state,after_state,...row})=>({...row,fields:Object.keys(after_state??{}).filter(key=>fields.has(key)&&JSON.stringify(before_state?.[key])!==JSON.stringify(after_state[key])).map(key=>({key,beforeRecorded:!!before_state&&Object.hasOwn(before_state,key),before:before_state?.[key]??null,after:after_state[key]}))})),nextCursor:rows.length>25?rows[24].id:null,policy:'Confirmed local field changes. Earlier values may be unavailable in older entries. Personal contact values retain the existing audit redaction; no provider history is invented.'};
 });
}
