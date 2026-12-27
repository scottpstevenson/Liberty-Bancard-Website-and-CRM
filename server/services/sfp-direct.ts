import { createHash, createHmac, randomInt } from "node:crypto";
import type { Pool } from "pg";

type Store = Pick<Pool,"query">;
export const digest = (s:string) => createHash("sha256").update(s).digest("hex");
export const gap = () => randomInt(50,61);
export const grade = (accepted:number,bounced:number) =>
  accepted && bounced*100 >= accepted*5 ? "hold" : accepted && bounced*100 >= accepted*2 ? "warning" : "ok";

export function directMessage(html:string, campaign:string, receipt:string, staff=false) {
  const secret = receipt==="preview" ? "preview-only-no-mapping-available" : process.env.EMAIL_ENGAGEMENT_TRACKING_SECRET;
  if (!secret || secret.length<32 || !receipt) throw Error("SFP_REFERENCE_KEY_UNAVAILABLE");
  const slug = campaign.toLowerCase().replace(/[^a-z0-9_]+/g,"-").slice(0,65);
  const refs:Record<string,string>={};
  const body = html.replace(/<img\b[^>]*>/gi,"").replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi,"$1")
    .replace(/https:\/\/libertybancard\.com\/(book|upload-statement)(?=[.,!?]?(?:[\s<]|$))/g, (_,path:string) => {
      const token=createHmac("sha256",secret).update(JSON.stringify(["sfp1",staff,receipt,path,slug])).digest("base64url").slice(0,24);
      refs[path]=token;
      return "https://libertybancard.com/"+path+"?utm_source=sfp&amp;utm_medium=email&amp;utm_campaign="+(staff?"staff-":"")+slug+"#sfp="+token;
    });
  if (/\{\{|\}\}|<img\b|email-engagement\/|guaranteed savings|risk.free|act now|(?:https?:\/\/)(?!libertybancard\.com\/(?:book|upload-statement)\?utm_source=sfp&amp;utm_medium=email&amp;utm_campaign=[a-z0-9_-]+#sfp=[\w-]{24}[.,!?]?(?:[\s<]|$))/i.test(body))
    throw Error("SFP_UNSAFE_COPY");
  return {html:body,refs};
}

export async function registerReferences(db:Store, refs:Record<string,string>, id:number) {
  for (const [path,ref] of Object.entries(refs)) {
    await db.query(`INSERT INTO system_settings(key,value,updated_at)
      VALUES($1,jsonb_build_object('sendId',$2::int,'path',$3::text,'expires',now()+interval '30 days'),now())
      ON CONFLICT(key) DO NOTHING`,["sfp_ref:"+digest(ref),id,path]);
  }
}

export async function confirmReference(db:Store,token:string,contactId:number,email:string,eventId:string) {
  if(!/^[\w-]{24}$/.test(token)) return;
  await db.query(`INSERT INTO system_settings(key,value,updated_at)
    SELECT $2,jsonb_build_object('sendId',l.id,'contactId',l.contact_id,'kind','statement','event',$5::text),now()
    FROM system_settings s JOIN outbound_send_log l ON l.id=(s.value->>'sendId')::int
    WHERE s.key=$1 AND s.value->>'path'='upload-statement' AND (s.value->>'expires')::timestamptz>now()
    AND l.contact_id=$3 AND lower(trim(l.to_address))=lower(trim($4::text)) AND l.status IN ('sent','delivered')
    ON CONFLICT(key) DO NOTHING`,["sfp_ref:"+digest(token),"sfp_conversion:statement:"+digest(eventId),contactId,email,eventId]);
}

// A consented handoff only supplies a candidate. The signed appointment projection owns conversions.
export async function bookingHandoff(db:Store,token:string) {
  if(!/^[\w-]{24}$/.test(token)) return;
  await db.query(`INSERT INTO system_settings(key,value,updated_at)
    SELECT $2,jsonb_build_object('sendId',l.id,'contactId',l.contact_id),now()
    FROM system_settings s JOIN outbound_send_log l ON l.id=(s.value->>'sendId')::int
    WHERE s.key=$1 AND s.value->>'path'='book' AND (s.value->>'expires')::timestamptz>now()
    AND l.status IN ('sent','delivered') AND l.contact_id IS NOT NULL
    ON CONFLICT(key) DO UPDATE SET updated_at=now()`,["sfp_ref:"+digest(token),"sfp_booking:"+digest(token)]);
}

export async function mailboxReport(db:Store,address:string) {
  const {rows:[r]}=await db.query(`WITH attempts AS (
    SELECT l.id,l.status,l.sent_at FROM outbound_send_log l JOIN sequence_enrollments e ON e.id=l.sequence_enrollment_id
    WHERE lower(l.from_address)=lower($1) AND l.channel='email_smtp' AND l.contact_id IS NOT NULL
    AND e.metadata ? 'canonicalRelease' AND NOT (e.metadata ? 'staffOnceHash')
  ), accepted AS (
    SELECT * FROM attempts WHERE sent_at IS NOT NULL AND status IN ('sent','delivered','bounced','complained')
    ORDER BY sent_at DESC,id DESC LIMIT 100
  ), results AS (
    SELECT a.*, EXISTS (SELECT 1 FROM communication_events c WHERE c.direction='inbound' AND c.channel='email'
      AND c.automation_stop_reason='sfp_sales_reply' AND c.metadata->'sfp'->>'sendId'=a.id::text) AS replied
    FROM accepted a
  ) SELECT (SELECT count(*)::int FROM attempts) AS attempts,count(*)::int AS accepted,
    count(*) FILTER(WHERE status='bounced')::int AS bounced,count(*) FILTER(WHERE replied)::int AS replies,
    count(*) FILTER(WHERE status='sent' AND NOT replied)::int AS unconfirmed,
    (SELECT count(*)::int FROM system_settings s JOIN attempts a ON a.id::text=s.value->>'sendId'
      WHERE starts_with(s.key,'sfp_conversion:')) AS conversions,
    (SELECT value->>'nextAt' FROM system_settings WHERE key='sfp_delivery_clock:'||lower($1)) AS next_at,
    (SELECT daily_limit FROM sending_identities WHERE lower(email_address)=lower($1) ORDER BY id LIMIT 1) AS sender_cap,
    (SELECT value FROM system_settings WHERE key='outboundDailyEmailCap') AS account_cap,
    (SELECT value FROM system_settings WHERE key='coldEmailChannelPaused') AS paused,
    (SELECT count(*)::int FROM sequence_enrollments e WHERE e.status='active' AND e.metadata ? 'canonicalRelease') AS active_prospects,
    (SELECT value FROM system_settings WHERE key='sfp_verified_external_volume:'||lower($1)) AS external
    FROM results`,[address]);
  const ex=r.external;
  const warmup=ex?.day===new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York'}).format(new Date())
    && Number.isInteger(ex?.maximum) && ex.maximum>=0 ? ex.maximum : null;
  const {external,...rest}=r;
  return {...rest,warmup,grade:grade(r.accepted,r.bounced),capacityVerified:warmup!==null && r.sender_cap===30 && warmup+30<=50};
}
