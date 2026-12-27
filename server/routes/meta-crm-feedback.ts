import type { Express, RequestHandler } from "express";
import type { Pool } from "pg";
import { z } from "zod";
import { isMilestone } from "../../shared/meta-feedback";
import { feedbackBlock, review } from "../services/meta-crm-feedback";

const params = z.string().uuid();
const stage = z.custom<import("../../shared/meta-feedback").Milestone>(isMilestone);
const decision = z.discriminatedUnion("cancel",[
  z.object({stage,cancel:z.literal(true)}).strict(),
  z.object({stage,cancel:z.literal(false),verified:z.literal(true),occurred:z.string().datetime().transform(s=>new Date(s))}).strict(),
]);

export function registerMetaFeedbackRoutes(app:Express,pool:Pool,staff:RequestHandler,admin:RequestHandler) {
  const path="/api/admin/meta-feedback/:id";
  app.get(path,staff,admin,async(req,res)=>{
    res.setHeader("Cache-Control","no-store");
    if (!params.safeParse(req.params.id).success) return res.sendStatus(400);
    try {
      const id=params.parse(req.params.id);
      if (process.env.META_CRM_REVIEW_ENABLED!=="true") {
        return res.json({stages:[],rows:[],blocked:await feedbackBlock(pool,id)});
      }
      res.json(await review(pool,id));
    }
    catch {res.sendStatus(503);}
  });
  app.post(path,staff,admin,async(req,res)=>{
    const actor=(req as {user?:{id?:string}}).user?.id;
    if (!actor) return res.sendStatus(403);
    const body=z.union([decision,z.object({action:z.enum(["grant","revoke","qualify","unqualify"])}).strict()]).safeParse(req.body);
    if (!params.safeParse(req.params.id).success || !body.success) return res.sendStatus(400);
    try {
      const result=await review(pool,params.parse(req.params.id),{actor,...body.data});
      if (!result) return res.sendStatus(409);
      res.json(result);
    } catch {res.sendStatus(503);}
  });
}
