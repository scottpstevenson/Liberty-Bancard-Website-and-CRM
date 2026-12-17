import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { z } from "zod";
import { generalInquirySchema } from "../../shared/public-inquiry";

export const nativePath = "/api/webhooks/liberty-meta-intake";
const id = z.string().regex(/^\d{6,24}$/);
const answer = z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/);
const event = z.object({
  page_id: z.literal("655096924355180"), form_id: id, lead_id: id,
  full_name: answer, email: answer, phone_number: answer, company_name: answer,
  business_type: answer, payment_channel: answer, quote_interest: answer,
  ad_id: id.optional(), campaign_id: id.optional(),
}).strict();
const digest = (s:string) => createHash("sha256").update(s).digest();
export const parseNative: RequestHandler = (req,res,next) => {
  const key = process.env.LIBERTY_META_INTAKE_KEY;
  const forms = ["PROCESSING","RESTAURANT","AUTO_REPAIR"].map(name => ({
    name, id: process.env["LIBERTY_META_FORM_"+name]
  }));
  if (!key || key.length<32 || forms.some(f=>!id.safeParse(f.id).success) || new Set(forms.map(f=>f.id)).size!==3)
    return void res.sendStatus(503);
  if (!timingSafeEqual(digest(req.get("Authorization")||""),digest("Bearer "+key)))
    return void res.sendStatus(401);
  const parsed=event.safeParse(req.body);
  if (!parsed.success) return void res.sendStatus(400);
  const d=parsed.data;
  const form=forms.find(f=>f.id===d.form_id);
  if (!form) return void res.sendStatus(403);
  const inquiry=generalInquirySchema.safeParse({
    mode:"general_inquiry", name:d.full_name, businessName:d.company_name, email:d.email.toLowerCase(),
    phone:d.phone_number, pewcConsent:false, intent:/terminal|\bpos\b/i.test(d.quote_interest)?"equipment":"processing",
    utmSource:"meta",utmMedium:"paid_social",utmCampaign:d.campaign_id||"fl_native_quotes",
    utmContent:d.ad_id||form.name.toLowerCase(),landingPage:"meta:instant-form/"+d.form_id,
    note:["Meta Instant Form • "+form.name,"Business: "+d.business_type,"Payments: "+d.payment_channel,
      "Request: "+d.quote_interest,"Meta lead "+d.lead_id+" / form "+d.form_id].join("\n")
  });
  if (!inquiry.success) return void res.sendStatus(400);
  // The CRM claim contract expects UUIDv4 syntax. Preserve a stable identity across webhook retries.
  const b=digest("liberty:meta:"+d.page_id+":"+d.lead_id).subarray(0,16);
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  req.headers["idempotency-key"]=b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/,"$1-$2-$3-$4-$5");
  req.body=inquiry.data;
  next();
};
