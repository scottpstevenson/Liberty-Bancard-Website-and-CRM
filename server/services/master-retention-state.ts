import {sql,type SQL} from 'drizzle-orm';
import {WorkCommandError} from './work-item-command';
/** Authorization remains with each existing owner. This is a separate, local
 * visibility state, never a commercial classification or access grant. */
export const masterStateSql=(kind:'company'|'location',id:SQL)=>sql`coalesce((SELECT state FROM crm_master_record_retention mr WHERE mr.kind=${kind} AND mr.record_id=${id}),'active')`;
export const activeMasterSql=(kind:'company'|'location',id:SQL)=>sql`${masterStateSql(kind,id)}='active'`;
export async function assertActiveMaster(tx:{execute:(query:SQL)=>Promise<any>},kind:'company'|'location',id:number){
 const r=await tx.execute(sql`SELECT state FROM crm_master_record_retention WHERE kind=${kind} AND record_id=${id} FOR SHARE`);
 if(['archived','trashed'].includes(r.rows?.[0]?.state))throw new WorkCommandError('This local master record is '+r.rows[0].state+'. Review and restore it before editing or adding a relationship.',409);
}
