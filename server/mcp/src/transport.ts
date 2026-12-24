import {randomUUID} from "node:crypto";
import type {Request,RequestHandler} from "express";
import {z} from "zod";
import {McpServer} from "@modelcontextprotocol/sdk/server/mcp.js";
import {StreamableHTTPServerTransport} from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {isInitializeRequest} from "@modelcontextprotocol/sdk/types.js";
import {searchCompanies,readCompanies,readCompanyMembers,pinActor} from "../../services/company-authority";
import {commandMcpCompanyEdit,readMcpCompanyReceipt,mcpCompanyFields,type McpCompanyEdit} from "../../services/mcp-company-command";
import {commandInboxWork,inboxWorkFields} from "../../services/inbox-work-command";
import {bindWorkActor,WorkCommandError,type WorkActor} from "../../services/work-item-command";
import {db} from "../../db";
import {sql} from "drizzle-orm";
import {revenuePredicateSql} from "../../services/revenue-read-authority";
import {taskReadPredicate} from "../../services/task-read-authority";
import {assertCompanyScope,scopeFor,recordKinds} from "./scope";
import {readRecordSummary} from "./record-summary";

const ttl=15*60_000;
const companyId=z.number().int().positive().max(2147483647);
const reply=(receipt:unknown)=>({content:[{type:"text" as const,text:JSON.stringify(receipt)}],structuredContent:{receipt}});
function failure(error:unknown){
 const status=error instanceof WorkCommandError?error.status:(error as any)?.name==="ZodError"?400:503;
 return {isError:true,content:[{type:"text" as const,text:status===409?"The record or command changed. Reload before retrying.":status===400?"Invalid tool arguments":"Context unavailable"}],structuredContent:{code:status===409?"CONFLICT":status===400?"INVALID_ARGUMENTS":"UNAVAILABLE",status}};
}
function sessionOwner(req:Request){return JSON.stringify([req.sessionID,bindWorkActor(req.user)])}

function createServer(actor:WorkActor){
 const server=new McpServer({name:"liberty-crm",version:"1.1.0"});
 type Proposal={input:Omit<McpCompanyEdit,"commandId">;expires:number};
 const proposals=new Map<string,Proposal>();
 const safe=(fn:(args:any)=>Promise<unknown>)=>async(args:any)=>{try{return reply(await fn(args))}catch(error){return failure(error)}};
 const annotations={readOnlyHint:true,destructiveHint:false,openWorldHint:false};
 server.registerTool("companies_search",{description:"Search companies within this user's current record scope.",annotations,
  inputSchema:z.object({q:z.string().trim().min(2).max(100),cursor:z.string().min(1).max(2048).optional()}).strict()},safe(async args=>{
   const scope=scopeFor(actor.id);return searchCompanies(actor,{...args,companyIds:scope.companyIds});
 }));
 server.registerTool("company_members",{description:"Read authorized company members, without hidden contact details.",annotations,
  inputSchema:z.object({companyId}).strict()},safe(async args=>{
   assertCompanyScope(actor.id,args.companyId);
   return (await readCompanyMembers(actor,args.companyId)).map(({id,firstName,lastName,role})=>({id,firstName,lastName,role}));
 }));
 server.registerTool("company_context",{description:"Read local company identity/version, granted fields and optionally an owned durable command receipt.",annotations,
  inputSchema:z.object({companyId,commandId:z.string().uuid().optional()}).strict()},safe(async args=>{
   const scope=assertCompanyScope(actor.id,args.companyId),company=await readCompanies(actor,args.companyId) as any;
   const commandReceipt=args.commandId?await readMcpCompanyReceipt(actor,args.companyId,args.commandId):undefined;
   if(commandReceipt&&Object.keys(commandReceipt.after).some(field=>!scope.fields.includes(field as any)))throw new WorkCommandError("Receipt fields unavailable",404);
   return {id:company.id,legalName:company.legalName,editVersion:company.editVersion,
    fields:Object.fromEntries(scope.fields.map(field=>[field,company[field]??null])),...(commandReceipt?{commandReceipt}:{})};
 }));
 const grant=scopeFor(actor.id);
 for(const kind of recordKinds){
  if(!grant.records[kind].length)continue;
  server.registerTool(kind+"_context",{description:grant.summary?"Read a permitted "+kind+" by ID: name, state, owner name, dates and next step. No contact details.":"Read a permitted "+kind+" display name by ID.",annotations,
   inputSchema:z.object({id:companyId}).strict()},safe(async ({id})=>db.transaction(async tx=>{
    const principal=await pinActor(tx,actor);
    const unavailable=()=>new WorkCommandError("Record unavailable",404);
    if(!scopeFor(actor.id).records[kind].includes(id))throw unavailable();
    const contact=revenuePredicateSql(principal,"contact",{recordClass:"production"});
    const visibleTask=taskReadPredicate({actor:principal,asOf:new Date(),timezone:"UTC"});
    const query={
     contact:sql`SELECT id,concat_ws(' ',first_name,last_name) AS label FROM contacts WHERE id=${id} AND ${contact}`,
     deal:sql`SELECT id,name AS label FROM deals WHERE id=${id} AND ${revenuePredicateSql(principal,"deal",{recordClass:"production"})}`,
     task:sql`SELECT id,title AS label FROM tasks WHERE id=${id} AND ${visibleTask}`,
     ticket:sql`SELECT id,subject AS label FROM tickets WHERE id=${id} AND EXISTS(SELECT 1 FROM contacts WHERE contacts.id=tickets.contact_id AND ${contact})`
    }[kind];
    const hidden=kind==="task"||kind==="ticket"?sql` AND NOT EXISTS(SELECT 1 FROM crm_work_trash WHERE object_kind=${kind} AND object_id=${id} AND restored_at IS NULL)`:sql``;
    const [row]=(await tx.execute(sql`${query}${hidden}`)).rows;
    if(!row)throw unavailable();
    // The grant is read again here, so removing it stops the extra facts on the next call.
    return scopeFor(actor.id).summary?{...row,...await readRecordSummary(tx,kind,id,visibleTask)}:row;
   })));
 }
 if(process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED==="true"&&grant.write){
  server.registerTool("company_change_propose",{description:"Preview an exact versioned local company edit. Does not save or contact a provider.",annotations,
   inputSchema:z.object({companyId,expectedVersion:z.number().int().positive(),fields:mcpCompanyFields}).strict()},safe(async args=>{
    const fields=Object.keys(args.fields);assertCompanyScope(actor.id,args.companyId,fields);
    const company=await readCompanies(actor,args.companyId) as any;
    if(company.editVersion!==args.expectedVersion)throw new WorkCommandError("Company changed",409);
    for(const [id,p] of proposals)if(p.expires<Date.now())proposals.delete(id);
    if(proposals.size>=100)throw new WorkCommandError("Too many retained proposals",409);
    const proposalId=randomUUID(),expires=Date.now()+ttl;
    proposals.set(proposalId,{input:args,expires});
    return {proposalId,companyId:args.companyId,expectedVersion:args.expectedVersion,expiresAt:new Date(expires).toISOString(),
     before:Object.fromEntries(fields.map(field=>[field,company[field]??null])),after:args.fields,externalEffects:false};
  }));
  server.registerTool("company_edit",{description:"Apply an existing proposal once through the CRM company service. Local descriptive fields only.",
   annotations:{readOnlyHint:false,destructiveHint:false,idempotentHint:true,openWorldHint:false},
   inputSchema:z.object({proposalId:z.string().uuid(),commandId:z.string().uuid()}).strict()},safe(async args=>{
    const proposal=proposals.get(args.proposalId);
    if(!proposal||proposal.expires<Date.now())throw new WorkCommandError("Proposal unavailable",404);
    assertCompanyScope(actor.id,proposal.input.companyId,Object.keys(proposal.input.fields));
    return commandMcpCompanyEdit(actor,{...proposal.input,commandId:args.commandId});
  }));
 }
 // Preserve the pre-existing opt-in internal-work command and all its domain guards.
 if(process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED==="true"&&grant.inboxWork){
  server.registerTool("inbox_work_edit",{description:"Edit authorized internal inbox work. Never sends or books.",
   annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false},
   inputSchema:z.object({sourceKey:z.string().min(1).max(1024),fields:inboxWorkFields}).strict()},safe(async args=>{
    if(process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED!=="true"||!scopeFor(actor.id).inboxWork)throw new WorkCommandError("Work unavailable",404);
    if(args.fields.expectedActorId!==actor.id||(args.fields.expectedAccountVersion!==undefined&&args.fields.expectedAccountVersion!==actor.accountVersion))throw new WorkCommandError("Account changed",409);
    return commandInboxWork({actor,sourceKey:args.sourceKey,operation:"edit",fields:args.fields});
  }));
 }
 return server;
}

/** SDK owns initialize, version negotiation, envelope validation and transport sessions. */
export function createLibertyMcpHandler():RequestHandler{
 type Session={owner:string;actor:WorkActor;transport:StreamableHTTPServerTransport;server:McpServer;touched:number};
 const sessions=new Map<string,Session>();
 return async(req,res)=>{
  res.set("Cache-Control","no-store");
  try{
   if(process.env.LIBERTY_MCP_READ_ENABLED!=="true"||!process.env.APP_URL)return void res.sendStatus(404);
   if(req.get("origin")!==new URL(process.env.APP_URL).origin)return void res.status(403).json({message:"Origin denied"});
   if(!["POST","GET","DELETE"].includes(req.method))return void res.sendStatus(405);
   if(req.method==="POST"&&!req.is("application/json"))return void res.status(415).json({message:"JSON required"});
   const actor=bindWorkActor(req.user);
   await db.transaction(tx=>pinActor(tx,actor)); // Also deny stale sessions on tools/list and ping.
   for(const [id,session] of sessions)if(Date.now()-session.touched>ttl){sessions.delete(id);await session.server.close()}
   const id=req.get("mcp-session-id");
   let session=id?sessions.get(id):undefined;
   if(id&&(!session||session.owner!==sessionOwner(req)))return void res.status(404).json({message:"MCP session unavailable"});
   if(req.method==="GET")return void res.sendStatus(405); // No unsolicited SSE or background work.
   if(!session){
    if(req.method!=="POST"||!isInitializeRequest(req.body))return void res.status(400).json({message:"Initialize an MCP session first"});
    if(sessions.size>=100)return void res.status(429).json({message:"MCP session limit reached"});
    const server=createServer(actor);
    const transport=new StreamableHTTPServerTransport({sessionIdGenerator:randomUUID,enableJsonResponse:true,
     onsessioninitialized:sid=>{sessions.set(sid,session!)}});
    session={owner:sessionOwner(req),actor,transport,server,touched:Date.now()};
    await server.connect(transport);
    const sdkOnClose=transport.onclose;
    transport.onclose=()=>{sdkOnClose?.();if(transport.sessionId)sessions.delete(transport.sessionId)};
   }
   session.touched=Date.now();
   await session.transport.handleRequest(req,res,req.body);
  }catch(error){
   if(!res.headersSent)res.status(error instanceof WorkCommandError?error.status:503).json({message:"MCP context unavailable"});
  }
 };
}
