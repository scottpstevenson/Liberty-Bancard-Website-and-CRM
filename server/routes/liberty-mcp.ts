import type {Express,RequestHandler} from "express";
import {isDashboardUser} from "../replit_integrations/auth";

/** No default enabling or root SDK dependency. The isolated package is loaded only on an opted-in request. */
export function registerLibertyMcp(app:Express){
 if(process.env.LIBERTY_MCP_READ_ENABLED!=="true"||!process.env.APP_URL)return;
 let load:Promise<RequestHandler>|undefined;
 const handler:RequestHandler=async(req,res,next)=>{
  try{
   load??=import("../mcp/src/transport").then(module=>module.createLibertyMcpHandler());
   await (await load)(req,res,next);
  }catch(error){
   // Retry a failed package load on the next request, without exposing internals.
   load=undefined;
   if(!res.headersSent)res.status(503).json({message:"MCP unavailable"});
  }
 };
 app.all("/api/liberty/mcp",isDashboardUser,handler);
}
