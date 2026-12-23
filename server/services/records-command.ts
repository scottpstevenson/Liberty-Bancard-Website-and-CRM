import {createHash} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {db} from '../db';
import {pinActor} from './company-authority';
import {WorkCommandError,type WorkActor} from './work-item-command';
export type RecordsTx=Parameters<Parameters<typeof db.transaction>[0]>[0];
function stable(value:any):any{if(value instanceof Date)return value.toISOString();if(Array.isArray(value))return value.map(stable);if(value&&typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])]));return value;}
export const recordsHash=(value:unknown)=>createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export const recordRows=(r:any):any[]=>r.rows??r;
export async function recordsActor(tx:RecordsTx,actor:WorkActor,management=false){
 const p=await pinActor(tx,actor);
 if(management&&!['admin','manager'].includes(p.role??''))throw new WorkCommandError('Record unavailable',404);
 return p;
}
/** Transaction-level replay fence; a retry never executes the mutation a second time. */
export async function recordsCommand<T>(actor:WorkActor,commandId:string,kind:string,payload:unknown,run:(tx:RecordsTx,p:Awaited<ReturnType<typeof recordsActor>>)=>Promise<T>,management=false,existingTx?:RecordsTx):Promise<T>{
 const execute=async(tx:RecordsTx)=>{
  const p=await recordsActor(tx,actor,management),fingerprint=recordsHash([kind,payload]);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':'+commandId},0))`);
  const prior=recordRows(await tx.execute(sql`SELECT kind,fingerprint,receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND command_id=${commandId}::uuid`))[0];
  if(prior){if(prior.kind!==kind||prior.fingerprint!==fingerprint)throw new WorkCommandError('Command identity was reused with different changes',409);return prior.receipt as T;}
  const receipt=await run(tx,p);
  await tx.execute(sql`INSERT INTO crm_records_commands(actor_id,command_id,kind,fingerprint,receipt) VALUES(${actor.id},${commandId}::uuid,${kind},${fingerprint},${JSON.stringify(receipt)}::jsonb)`);
  return receipt;
 };
 return existingTx?execute(existingTx):db.transaction(execute);
}
