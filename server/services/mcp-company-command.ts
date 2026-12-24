import {z} from "zod";
import {sql} from "drizzle-orm";
import {db} from "../db";
import {insertCompanySchema} from "../../shared/schema";
import {pinActor,pinCompany,updateOwnedCompany} from "./company-authority";
import {recordsHash,recordRows} from "./records-command";
import {WorkCommandError,type WorkActor} from "./work-item-command";

/** Only local descriptive fields; no ownership, class, stage, consent or provider commands. */
export const mcpCompanyFields=insertCompanySchema.pick({dba:true,website:true,notes:true}).partial().strict()
  .refine(fields=>Object.keys(fields).length>0,"At least one company field is required");
const inputSchema=z.object({companyId:z.number().int().positive().max(2147483647),expectedVersion:z.number().int().positive(),
  commandId:z.string().uuid(),fields:mcpCompanyFields}).strict();
export type McpCompanyEdit=z.infer<typeof inputSchema>;

/** Authority is rechecked even on replay. Edit, audit and receipt commit or roll back together. */
export async function commandMcpCompanyEdit(actor:WorkActor,raw:McpCompanyEdit){
 const input=inputSchema.parse(raw);
 return db.transaction(async tx=>{
  const principal=await pinActor(tx,actor);
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${actor.id+':'+input.commandId},0))`);
  const before=await pinCompany(tx,principal,input.companyId);
  const fingerprint=recordsHash(['mcp_company_edit',input.companyId,input.expectedVersion,input.fields]);
  const prior=recordRows(await tx.execute(sql`SELECT kind,fingerprint,receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND command_id=${input.commandId}::uuid`))[0];
  if(prior){
   if(prior.kind!=='mcp_company_edit'||prior.fingerprint!==fingerprint)throw new WorkCommandError('Command identity was reused with different changes',409);
   return prior.receipt;
  }
  const after=await updateOwnedCompany(actor,input.companyId,input.fields,input.expectedVersion,tx);
  const keys=Object.keys(input.fields) as Array<keyof typeof input.fields>;
  const receipt={commandId:input.commandId,companyId:input.companyId,version:after.editVersion,
   before:Object.fromEntries(keys.map(key=>[key,before[key]??null])),after:Object.fromEntries(keys.map(key=>[key,after[key]??null])),
   source:'local_company',externalEffects:false};
  await tx.execute(sql`INSERT INTO crm_records_commands(actor_id,command_id,kind,fingerprint,receipt) VALUES(${actor.id},${input.commandId}::uuid,'mcp_company_edit',${fingerprint},${JSON.stringify(receipt)}::jsonb)`);
  return receipt;
 });
}

/** Durable outcome recovery after a client reconnect; never widens current object authority. */
export async function readMcpCompanyReceipt(actor:WorkActor,companyId:number,commandId:string){
 z.number().int().positive().max(2147483647).parse(companyId);z.string().uuid().parse(commandId);
 return db.transaction(async tx=>{
  const principal=await pinActor(tx,actor);await pinCompany(tx,principal,companyId);
  const row=recordRows(await tx.execute(sql`SELECT receipt FROM crm_records_commands WHERE actor_id=${actor.id} AND command_id=${commandId}::uuid AND kind='mcp_company_edit'`))[0];
  if(!row||row.receipt.companyId!==companyId)throw new WorkCommandError('Command receipt unavailable',404);
  return row.receipt;
 });
}
