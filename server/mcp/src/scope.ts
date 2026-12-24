import {z} from "zod";
import {WorkCommandError} from "../../services/work-item-command";
export const fieldNames=["dba","website","notes"] as const;
export const recordKinds=["contact","deal","task","ticket"] as const;
const ids=z.array(z.number().int().positive().max(2147483647)).max(500).default([]);
const records=z.object({contact:ids,deal:ids,task:ids,ticket:ids}).strict().default({contact:[],deal:[],task:[],ticket:[]});
const grant=z.object({records,companyIds:z.array(z.number().int().positive().max(2147483647)).max(500),
 fields:z.array(z.enum(fieldNames)).max(3),write:z.boolean().default(false),inboxWork:z.boolean().default(false),
 /** Off unless granted: the record tools otherwise return an ID and display name only. */
 summary:z.boolean().default(false)}).strict();
/** Deployment is the tenant boundary. Client input/headers cannot choose a tenant or widen grants. */
export function scopeFor(userId:string){
 const configured=process.env.LIBERTY_MCP_COMPANY_SCOPES;
 if(!configured)return {records:records.parse({}),companyIds:[] as number[],fields:[] as Array<typeof fieldNames[number]>,write:false,inboxWork:false,summary:false};
 try{
  const grants=z.record(z.string(),grant).parse(JSON.parse(configured));
  return grants[userId]??{records:records.parse({}),companyIds:[],fields:[],write:false,inboxWork:false,summary:false};
 }catch{throw new WorkCommandError("MCP scope unavailable",404)}
}
export function assertCompanyScope(userId:string,id:number,fields?:string[]){
 const scope=scopeFor(userId);
 if(!scope.companyIds.includes(id))throw new WorkCommandError("Company context unavailable",404);
 if(fields&&(process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED!=="true"||!scope.write||fields.some(field=>!scope.fields.includes(field as any))))
  throw new WorkCommandError("Company edit unavailable",404);
 return scope;
}
