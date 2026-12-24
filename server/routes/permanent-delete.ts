import type {Express} from "express";
import {requireRole} from "../replit_integrations/auth";
import {bindWorkActor} from "../services/work-item-command";
import {stageDeletedUser,userStage,target,confirmation,governedDelete} from "../services/permanent-delete";
import {operationsFailure} from "./department-report";
export function registerPermanentDelete(app:Express){
 app.get("/api/operations/permanent-delete",requireRole("admin"),(_req,res)=>{res.set("Cache-Control","no-store").json({enabled:process.env.LIBERTY_PERMANENT_DELETE==="true"})});
 app.post("/api/operations/permanent-delete/user-trash",requireRole("admin"),async(req,res)=>{
  try{res.json(await stageDeletedUser(bindWorkActor(req.user),userStage.parse(req.body)))}catch(e){operationsFailure(res,e)}
 });
 app.post("/api/operations/permanent-delete/preview",requireRole("admin"),async(req,res)=>{
  try{res.set("Cache-Control","no-store").json(await governedDelete(bindWorkActor(req.user),target.parse(req.body)))}catch(e){operationsFailure(res,e)}
 });
 app.post("/api/operations/permanent-delete/confirm",requireRole("admin"),async(req,res)=>{
  try{const b=confirmation.parse(req.body);res.set("Cache-Control","no-store").json(await governedDelete(bindWorkActor(req.user),b,b))}catch(e){operationsFailure(res,e)}
 });
}
