import { createHash, timingSafeEqual } from "node:crypto";
import type { RequestHandler } from "express";
import { z } from "zod";
import { generalInquirySchema } from "../../shared/public-inquiry";
import { META_VOLUME_LABELS } from "../../shared/meta-lead-note";
import { isMetaTextYes } from "../../shared/meta-text-permission";

export const nativePath = "/api/webhooks/liberty-meta-intake";
const id = z.string().regex(/^\d{6,24}$/);
const answer = z.string().trim().min(1).max(120).regex(/^[^\r\n]+$/);
const volumeForms = new Map([
  ["29673961418924563", "PROCESSING"],
  ["1507617477964722", "RESTAURANT"],
  ["1854277899155289", "AUTO_REPAIR"],
  // Restricted Volume v3 copies. Accepting a quote never authorizes reporting.
  ["1729818542126332", "PROCESSING"],
  ["1198197553075280", "RESTAURANT"],
  ["1539659908061209", "AUTO_REPAIR"],
]);
const event = z.object({
  page_id: z.literal("655096924355180"), form_id: id, lead_id: id,
  full_name: answer, email: answer, phone_number: answer, company_name: answer,
  business_type: answer, payment_channel: answer, quote_interest: answer,
  monthly_card_volume: answer.optional(),
  ad_id: id.optional(), campaign_id: id.optional(), text_permission: z.string().trim().max(120).optional(),
}).strict();
/**
 * Forms that ask META_TEXT_QUESTION as a required question, from LIBERTY_META_TEXT_FORMS (form ids separated by commas). An
 * answer from any other form is ignored: HighLevel keeps answers on the contact, so it could be left over from another form.
 */
const asksForTexts = (formId: unknown) => (process.env.LIBERTY_META_TEXT_FORMS ?? "").split(",").map(s => s.trim()).includes(String(formId));
// Standard HighLevel Webhook sends a contact envelope plus the mapped fields.
// Only forward the explicit form answers. Never inherit contact-level consent.
function normalizeWebhook(body: any, mapped: Map<string, string>): unknown {
  if (!body?.customData) return body;
  const fields = body.customData;
  if (fields.location_id !== "BbcWy2xmyg4izLjlFfLQ" ||
      body.location?.id !== fields.location_id) return null;
  return {
    page_id: fields.page_id, form_id: fields.form_id, lead_id: fields.lead_id,
    full_name: body.full_name, email: body.email, phone_number: body.phone,
    company_name: fields.company_name, business_type: fields.business_type,
    payment_channel: fields.payment_channel, quote_interest: fields.quote_interest,
    // A returning contact may retain an answer from a different form.
    monthly_card_volume: mapped.has(fields.form_id) ? fields.monthly_card_volume || undefined : undefined,
    ad_id: fields.ad_id || undefined, campaign_id: fields.campaign_id || undefined,
    text_permission: asksForTexts(fields.form_id) ? fields.text_permission || undefined : undefined,
  };
}
const formIds: Record<string,string> = {
  PROCESSING:"2045889419440361", RESTAURANT:"1735622364942836", AUTO_REPAIR:"1506935641382557",
};
const digest = (s:string) => createHash("sha256").update(s).digest();
export const parseNative: RequestHandler = (req,res,next) => {
  const key = process.env.LIBERTY_META_INTAKE_KEY;
  const forms = ["PROCESSING","RESTAURANT","AUTO_REPAIR"].map(name => ({
    name, id: process.env["LIBERTY_META_FORM_"+name] ?? formIds[name]
  }));
  if (!key || key.length<32 || forms.some(f=>!id.safeParse(f.id).success) || new Set(forms.map(f=>f.id)).size!==3)
    return void res.sendStatus(503);
  if (!timingSafeEqual(digest(req.get("Authorization")||""),digest("Bearer "+key)))
    return void res.sendStatus(401);
  // Only explicitly verified forms can use this mapping. Never accept an arbitrary ID
  // or read a stale volume field from an older, non-volume form.
  const mapped = new Map(volumeForms);
  if (process.env.LIBERTY_META_EXTRA_FORMS) {
    try {
      const extra = z.array(z.object({
        id, family: z.enum(["PROCESSING", "RESTAURANT", "AUTO_REPAIR", "FREE_TERMINAL"]),
      }).strict()).max(100).parse(JSON.parse(process.env.LIBERTY_META_EXTRA_FORMS));
      for (const item of extra) {
        if (mapped.has(item.id) || forms.some(f => f.id === item.id)) throw Error("duplicate_form");
        mapped.set(item.id, item.family);
      }
    } catch {
      console.warn("[Meta intake] Invalid additional form configuration");
      return void res.sendStatus(503);
    }
  }
  res.once("finish", () => {
    if (res.statusCode >= 400) console.warn("[Meta intake] Authenticated submission rejected", {
      status: res.statusCode, formId: parsed.success ? parsed.data.form_id : undefined,
    });
  });
  const parsed=event.safeParse(normalizeWebhook(req.body, mapped));
  if (!parsed.success) return void res.sendStatus(400);
  const d=parsed.data;
  const versioned = mapped.get(d.form_id);
  const form=versioned ? {name:versioned} : forms.find(f=>f.id===d.form_id);
  const raw = versioned ? d.monthly_card_volume : undefined;
  const volume = raw && (META_VOLUME_LABELS.get(raw) ?? [...META_VOLUME_LABELS.values()].find(label => label === raw));
  if (versioned && !volume) return void res.sendStatus(400);
  if (!form) return void res.sendStatus(403);
  const inquiry=generalInquirySchema.safeParse({
    mode:"general_inquiry", name:d.full_name, businessName:d.company_name, email:d.email.toLowerCase(),
    phone:d.phone_number, pewcConsent:false, intent:/terminal|\bpos\b/i.test(d.quote_interest)?"equipment":"processing",
    utmSource:"meta",utmMedium:"paid_social",utmCampaign:d.campaign_id||"fl_native_quotes",
    utmContent:d.ad_id||form.name.toLowerCase(),landingPage:"meta:instant-form/"+d.form_id,
    note:["Meta Instant Form • "+form.name,"Business: "+d.business_type,"Payments: "+d.payment_channel,
      "Request: "+d.quote_interest,...(volume ? ["Monthly card volume: "+volume] : []),"Meta lead "+d.lead_id+" / form "+d.form_id].join("\n")
  });
  if (!inquiry.success) return void res.sendStatus(400);
  // The CRM claim contract expects UUIDv4 syntax. Preserve a stable identity across webhook retries.
  const b=digest("liberty:meta:"+d.page_id+":"+d.lead_id).subarray(0,16);
  b[6]=(b[6]&15)|64; b[8]=(b[8]&63)|128;
  req.headers["idempotency-key"]=b.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/,"$1-$2-$3-$4-$5");
  req.body=inquiry.data;
  // Set here only, never read from the request body. A missing or different answer is simply not permission.
  (req as any).metaTextPermission = asksForTexts(d.form_id) && isMetaTextYes(d.text_permission) ? {formId:d.form_id,leadId:d.lead_id} : null;
  next();
};
