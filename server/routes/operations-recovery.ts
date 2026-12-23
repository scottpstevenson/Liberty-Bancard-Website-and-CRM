import type {Express} from "express";
import {z} from "zod";
import {requireRole} from "../replit_integrations/auth";
import {bindWorkActor} from "../services/work-item-command";
import {freezeRecoverySelection,commitRecoverySelection} from "../services/operations-recovery";
import {operationsFailure} from "./department-report";
export function registerOperationsRecovery(app:Express){
 app.post("/api/operations/recovery/preview",requireRole("admin","manager"),async(req,res)=>{try{
  const b=z.object({kind:z.enum(["contact","deal"]),operation:z.enum(["archive","trash","restore"]),ids:z.array(z.number().int().positive().max(2147483647)).max(500).default([]),allMatching:z.boolean().default(false),filterSnapshot:z.object({q:z.string().max(250).optional(),owner:z.string().max(254).optional()}).strict().default({})}).strict().parse(req.body);
  res.set("Cache-Control","private, no-store").json(await freezeRecoverySelection(bindWorkActor(req.user),b));
 }catch(e){operationsFailure(res,e)}});
 app.post("/api/operations/recovery/confirm",requireRole("admin","manager"),async(req,res)=>{try{
  const b=z.object({selectionId:z.string().uuid(),fingerprint:z.string().regex(/^[a-f0-9]{64}$/),commandId:z.string().uuid(),confirmed:z.literal(true)}).strict().parse(req.body);
  res.json(await commitRecoverySelection(bindWorkActor(req.user),b));
 }catch(e){operationsFailure(res,e)}});
}
