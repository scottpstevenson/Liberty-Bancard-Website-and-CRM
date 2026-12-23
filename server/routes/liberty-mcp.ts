import type { Express } from "express";
import { z } from "zod";
import { isDashboardUser } from "../replit_integrations/auth";
import { searchCompanies, readCompanyMembers } from "../services/company-authority";
import { commandInboxWork,inboxWorkFields } from "../services/inbox-work-command";
import { bindWorkActor, WorkCommandError } from "../services/work-item-command";

// Session and CSRF middleware are shared with the dashboard. Until the client and
// its consent policy are configured this route has no registered transport.
const version = "2025-06-18";
const rpc = z.object({
  jsonrpc:z.literal("2.0"), id:z.union([z.string().max(128),z.number().int()]).optional(),
  method:z.string().max(80), params:z.record(z.string(),z.unknown()).optional(),
}).strict();
const tools = [
  {name:"companies_search", description:"Search the companies visible to the signed-in user.",
    inputSchema:{type:"object",properties:{q:{type:"string",minLength:2,maxLength:100},cursor:{type:"string",maxLength:2048}},required:["q"],additionalProperties:false}},
  {name:"company_members",description:"List visible company members and their relationship roles.",
    inputSchema:{type:"object",properties:{companyId:{type:"integer",minimum:1,maximum:2147483647}},required:["companyId"],additionalProperties:false}},
];
export function registerLibertyMcp(app:Express) {
  if (process.env.LIBERTY_MCP_READ_ENABLED!=="true" || !process.env.APP_URL) return;
  const origin=new URL(process.env.APP_URL).origin;
  const localWrites=process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED==="true";
  const localWorkTool={name:"inbox_work_edit",description:"Edit authorized internal inbox assignment, status or staff notes. Never sends or books.",
    annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},
    inputSchema:{type:"object",properties:{sourceKey:{type:"string",minLength:1,maxLength:1024},fields:z.toJSONSchema(inboxWorkFields)},required:["sourceKey","fields"],additionalProperties:false}};
  app.get("/api/liberty/mcp",isDashboardUser,(_req,res)=>{res.sendStatus(405);});
  app.post("/api/liberty/mcp",isDashboardUser,async(req,res)=>{
    res.set("Cache-Control","no-store");
    if(req.get("origin")!==origin)return res.status(403).json({message:"Origin denied"});
    if(!req.is("application/json"))return res.status(415).json({message:"JSON required"});
    const data=rpc.safeParse(req.body);
    if(!data.success)return res.status(400).json({jsonrpc:"2.0",id:null,error:{code:-32600,message:"Invalid request"}});
    const {id,method,params}=data.data;
    if(id===undefined)return res.status(method.startsWith("notifications/")?202:400).end();
    const result=(value:unknown)=>res.json({jsonrpc:"2.0",id,result:value});
    const error=(code:number,message:string)=>res.json({jsonrpc:"2.0",id,error:{code,message}});
    if(method==="initialize"){
      if(typeof params?.protocolVersion!=="string")return error(-32602,"Protocol version required");
      return result({protocolVersion:version,capabilities:{tools:{}},serverInfo:{name:"liberty-crm",version:"1.0.0"}});
    }
    if(req.get("mcp-protocol-version")!==version)return res.status(400).json({message:"Unsupported protocol version"});
    if(method==="ping")return result({});
    if(method==="tools/list")return result({tools:localWrites?[...tools,localWorkTool]:tools});
    if(method!=="tools/call")return error(-32601,"Method not found");
    try{
      const actor=bindWorkActor(req.user);
      let output:unknown;
      if(params?.name==="companies_search"){
        const args=z.object({q:z.string().trim().min(2).max(100),cursor:z.string().min(1).max(2048).optional()}).strict().parse(params.arguments);
        output=await searchCompanies(actor,args);
      }else if(params?.name==="company_members"){
        const args=z.object({companyId:z.number().int().positive().max(2147483647)}).strict().parse(params.arguments);
        output=(await readCompanyMembers(actor,args.companyId)).map(({id,firstName,lastName,role})=>({id,firstName,lastName,role}));
      }else if(params?.name==="inbox_work_edit" && localWrites){
        const args=z.object({sourceKey:z.string().min(1).max(1024),fields:inboxWorkFields}).strict().parse(params.arguments);
        const captured=bindWorkActor(req.user,args.fields.expectedActorId,args.fields.expectedAccountVersion);
        output=await commandInboxWork({actor:captured,sourceKey:args.sourceKey,operation:"edit",fields:args.fields});
      }else return error(-32602,"Unknown tool");
      return result({content:[{type:"text",text:JSON.stringify(output)}],structuredContent:{receipt:output}});
    }catch(err){
      if(err instanceof z.ZodError)return error(-32602,"Invalid tool arguments");
      if(err instanceof WorkCommandError)return result({isError:true,structuredContent:{code:err.status===409?"CONFLICT":"UNAVAILABLE",status:err.status},content:[{type:"text",text:err.status===409?"The record or retained command changed. Reload before retrying.":"Context unavailable"}]});
      return error(-32603,"Read unavailable");
    }
  });
}
