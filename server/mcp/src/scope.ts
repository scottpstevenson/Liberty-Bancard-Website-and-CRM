import {z} from "zod";
import {WorkCommandError} from "../../services/work-item-command";
export const fieldNames=["dba","website","notes"] as const;
const grant=z.object({companyIds:z.array(z.number().int().positive().max(2147483647)).max(500),
 fields:z.array(z.enum(fieldNames)).max(3),write:z.boolean().default(false),inboxWork:z.boolean().default(false)}).strict();
/** Deployment is the tenant boundary. Client input/headers cannot choose a tenant or widen grants. */
export function scopeFor(userId:string){
 const configured=process.env.LIBERTY_MCP_COMPANY_SCOPES;
 if(!configured)return {companyIds:undefined,fields:[] as Array<typeof fieldNames[number]>,write:false,inboxWork:true};
 try{
  const grants=z.record(z.string(),grant).parse(JSON.parse(configured));
  return grants[userId]??{companyIds:[],fields:[],write:false,inboxWork:false};
 }catch{throw new WorkCommandError("MCP scope unavailable",404)}
}
export function assertCompanyScope(userId:string,id:number,fields?:string[]){
 const scope=scopeFor(userId);
 if(scope.companyIds&&!scope.companyIds.includes(id))throw new WorkCommandError("Company context unavailable",404);
 if(fields&&(process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED!=="true"||!scope.write||fields.some(field=>!scope.fields.includes(field as any))))
  throw new WorkCommandError("Company edit unavailable",404);
 return scope;
}
