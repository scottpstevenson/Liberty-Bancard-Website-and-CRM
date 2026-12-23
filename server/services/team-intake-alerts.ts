import {isStaffTestSubmission} from "../../shared/staff-test-label";
import {submittedIntakeAnswers,safeIntakeText,safeSubmittedIntakeContext} from "../../shared/intake-safe-summary";
import {departmentForSource,departments} from "../../shared/intake-departments";
import {brandedIntakeEmail} from "./intake-email-layout";
import {sanitizeAuditPayload} from "./audit-sanitizer";
/** Staff-only intake alerts. No customer send, approval, enrollment or historical backfill. */
import {createHash,randomUUID} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {db} from '../db';

export const TEAM_INTAKE_RECIPIENT='scott@libertybancard.com';
export const TEAM_INTAKE_MAX_ATTEMPTS=5;
type Tx=Parameters<Parameters<typeof db.transaction>[0]>[0];
type Executor=Pick<Tx,'execute'>;
export type TeamIntakeSource='application'|'introduction'|'referral'|'merchant_referral'|'inbound'|'merchant_application'|'ghl_booking';
export type TeamIntakeClaim={alertId:string;attemptToken:string};
const rows=(r:any):any[]=>r.rows??r;
const query=async(tx:Executor,q:any)=>rows(await tx.execute(q));
const one=async(tx:Executor,q:any)=>(await query(tx,q))[0];
const clean=(v:unknown,max=200)=>String(v??'').replace(/[\r\n\u0000-\u001f\u007f]/g,' ').trim().slice(0,max);
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
const uuid=(v:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

async function source(tx:Executor,kind:TeamIntakeSource,id:string){
 if(['application','introduction','inbound','ghl_booking'].includes(kind)?!uuid(id):!(/^[1-9]\d{0,9}$/.test(id)&&Number(id)<=2147483647))return null;
 if(kind==='ghl_booking')return one(tx,sql`SELECT r.source_type,r.source_received_at,r.attribution_refs,r.submitted_email AS email,r.assigned_to AS owner,r.sla_due_at AS response_due_at,c.phone AS phone,
   coalesce(nullif(r.attribution_refs->>'businessName',''),c.company_name) AS company,
   coalesce(nullif(r.attribution_refs->>'submittedName',''),concat_ws(' ',c.first_name,c.last_name)) AS name
   FROM inbound_requests r LEFT JOIN contacts c ON c.id=r.contact_id
   WHERE r.id=${id}::uuid AND r.source_category='ghl_webhook' AND r.source_type='appointment_booked'`);
 if(kind==='inbound')return one(tx,sql`SELECT coalesce(nullif(r.attribution_refs->>'businessName',''),nullif(trim(c.company_name),'')) AS company,
   coalesce(nullif(r.attribution_refs->>'submittedName',''),concat_ws(' ',c.first_name,c.last_name)) AS name,r.submitted_email AS email,
   coalesce(nullif(r.attribution_refs->>'submittedPhone',''),nullif(r.attribution_refs->>'phone',''),c.phone) AS phone,
   r.source_type,r.source_received_at,r.attribution_refs,r.assigned_to AS owner,r.sla_due_at AS response_due_at,
   CASE WHEN r.source_type='statement_upload' THEN (SELECT count(DISTINCT document_id)::int FROM statement_upload_commands sc WHERE sc.request_id=r.idempotency_key AND sc.document_id IS NOT NULL) ELSE NULL END AS attachment_count
   FROM inbound_requests r LEFT JOIN contacts c ON c.id=r.contact_id WHERE r.id=${id}::uuid`);
 if(kind==='merchant_application')return one(tx,sql`SELECT concat_ws(' ',owner_first_name,owner_last_name) AS name,legal_business_name AS company,coalesce(nullif(owner_email,''),business_email) AS email,submitted_at AS source_received_at,
   jsonb_build_object('dba',dba,'location',concat_ws(', ',business_city,business_state),'businessType',vertical,'phone',owner_phone,
    'statedMonthlyVolume',estimated_monthly_volume,'averageTicket',estimated_avg_ticket,'currentProvider',current_processor,'equipment',terminal_type,'referralSource',referral_source) AS attribution_refs FROM merchant_applications WHERE id=${Number(id)}`);
 if(kind==='application')return one(tx,sql`SELECT a.path,p.contact_name AS name,p.company_name AS company,p.email,p.phone,a.profession AS role,a.created_at AS source_received_at,a.answers AS attribution_refs
   FROM partner_applications a JOIN partners p ON p.id=a.partner_id WHERE a.id=${id}::uuid`);
 if(kind==='introduction')return one(tx,sql`SELECT i.contact_name AS name,i.business_name AS company,i.contact_email AS email,p.company_name AS referrer,i.created_at AS source_received_at,jsonb_build_object('phone',i.contact_phone,'note',i.context) AS attribution_refs
   FROM partner_introductions i JOIN partners p ON p.id=i.partner_id WHERE i.id=${id}::uuid`);
 if(kind==='referral')return one(tx,sql`SELECT r.referred_name AS name,r.referred_company AS company,r.referred_email AS email,r.referred_phone AS phone,r.created_at AS source_received_at,jsonb_build_object('note',r.notes) AS attribution_refs,p.company_name AS referrer,
   EXISTS(SELECT 1 FROM partner_introductions i WHERE r.notes='Partner introduction '||i.id::text AND i.partner_id=r.partner_id AND i.contact_id=r.contact_id) AS introduction_owned
   FROM referrals r LEFT JOIN partners p ON p.id=r.partner_id WHERE r.id=${Number(id)}`);
 if(kind==='merchant_referral')return one(tx,sql`SELECT referred_name AS name,referred_company AS company,referred_email AS email,created_at AS source_received_at,jsonb_build_object('note',notes,'referralSource',referral_code) AS attribution_refs FROM merchant_referrals WHERE id=${Number(id)}`);
 return null;
}

/** Caller must pass the transaction that inserts the source record. Never called by historical recovery scans. */
export async function enqueueTeamIntakeAlert(tx:Executor,kind:TeamIntakeSource,id:string){
 const record=await source(tx,kind,id);
 if(!record)throw Error('TEAM_INTAKE_SOURCE_MISSING');
 if(record.introduction_owned)return; // The introduction already owns the alert, including held/duplicate referrals.
 const eventKind=kind==='ghl_booking'?'ghl_appointment_booked':kind==='inbound'?'website_submission':kind==='merchant_application'?'merchant_application':kind==='application'?(record.path==='sales_agent'?'sales_agent_application':'referral_partner_application'):'merchant_referral';
 if(kind==='application'&&!['sales_agent','referral'].includes(record.path))throw Error('TEAM_INTAKE_APPLICATION_PATH_INVALID');
 const submitted=safeSubmittedIntakeContext(record.attribution_refs);
 const payload={phone:safeIntakeText(record.phone??submitted.phone,40),role:safeIntakeText(record.role??submitted.role,100),owner:safeIntakeText(record.owner,254),responseDueAt:record.response_due_at?new Date(record.response_due_at).toISOString():null,attachmentCount:record.attachment_count??null,name:safeIntakeText(record.name,200),company:safeIntakeText(record.company,200),email:clean(record.email,254),referrer:safeIntakeText(record.referrer,200),
   staffTest:isStaffTestSubmission({texts:[record.company,record.name]}),department:departmentForSource(kind,record.source_type),sourceType:clean(record.source_type),receivedAt:record.source_received_at?new Date(record.source_received_at).toISOString():null,
   answers:submittedIntakeAnswers(record.attribution_refs)};
 await tx.execute(sql`INSERT INTO team_intake_alerts(event_key,event_kind,source_kind,source_id,recipient,payload)
   VALUES(${kind+':'+id},${eventKind},${kind},${id},${TEAM_INTAKE_RECIPIENT},${JSON.stringify(payload)}::jsonb)
   ON CONFLICT(event_key) DO NOTHING`);
}

/** The authenticated provider endpoint is the producer for these metadata-only staff alerts, including callers with no CRM match. */
export async function enqueueVerifiedGhlActivityAlert(activity: { locationId: string; messageId: string; channel: "call" | "sms" }) {
  const sourceId = createHash("sha256").update(JSON.stringify([activity.locationId, activity.channel, activity.messageId])).digest("hex");
  const eventKind = activity.channel === "call" ? "ghl_inbound_call" : "ghl_inbound_sms";
  await db.execute(sql`INSERT INTO team_intake_alerts(event_key,event_kind,source_kind,source_id,recipient,payload)
    VALUES(${"ghl_activity:" + sourceId},${eventKind},'ghl_activity',${sourceId},${TEAM_INTAKE_RECIPIENT},'{}'::jsonb)
    ON CONFLICT(event_key) DO NOTHING`);
}

const GHL_ALERT_CONTENT = {
  ghl_inbound_call: { title: "New inbound call", path: "/dashboard/comms-hub?tab=calls", label: "Open Communications" },
  ghl_inbound_sms: { title: "New inbound text", path: "/dashboard/comms-hub?tab=messages", label: "Open Messages" },
  ghl_appointment_booked: { title: "New sales meeting booked", path: "/dashboard/tasks-appointments?tab=calendar", label: "Open CRM Calendar" },
} as const;

export function renderTeamIntakeAlert(row:{event_kind:string;source_kind:string;source_id:string;payload:any}){
 const communication = row.source_kind==='ghl_booking'?undefined:GHL_ALERT_CONTENT[row.event_kind as keyof typeof GHL_ALERT_CONTENT];
 if (communication) {
   const { title, path, label } = communication;
   const link = `https://libertybancard.com${path}`;
   const body = "HighLevel reported this activity. Open the CRM to review details.";
   return { to: TEAM_INTAKE_RECIPIENT, subject: `Liberty Bancard: ${title}`,
     html: brandedIntakeEmail(title, body, `<p><a href="${escape(link)}">${label}</a></p>`, false),
     text: `${title}\n${body}\n${label}: ${link}`, category: "internal_ops" as const };
 }
 const p=row.payload??{};
 const inboundTitles:Record<string,string>={general_inquiry:'New general inquiry',equipment_inquiry:'New equipment inquiry',statement_upload:'New statement upload',support_form:'New support request',estimate_form:'New estimate request',get_started_form:'New merchant inquiry',integration_request:'New integration request',callback_form:'New callback request',equipment_order:'New equipment order',testimonial_submit:'New testimonial',newsletter_signup:'New newsletter request'};
 const title=row.source_kind==='ghl_booking'?'New sales meeting booking':row.source_kind==='inbound'?(inboundTitles[p.sourceType]??'New website submission'):row.source_kind==='merchant_application'?'New merchant application':row.event_kind==='sales_agent_application'?'New sales-agent application':row.event_kind==='referral_partner_application'?'New referral-partner application':'New merchant referral';
 const kind=({inbound:'forms',ghl_booking:'forms',merchant_application:'merchants',application:'applications',introduction:'introductions',referral:'referrals',merchant_referral:'merchant_referrals'} as Record<string,string>)[row.source_kind]??'forms';
 const params=new URLSearchParams({tab:kind==='merchant_referrals'?'referrals':kind});
 if(kind==='forms')params.set('ref',row.source_id.replaceAll('-','').slice(0,8));
 params.set('reviewKind',kind);params.set('reviewId',row.source_id);
 if(kind==='applications')params.set('application',row.source_id);
 if(kind==='introductions')params.set('introduction',row.source_id);
 const path='/dashboard/intake?'+params;
 const link=`https://libertybancard.com${path}`;
 const label='Open Intake Center';
 const department=departments[departmentForSource(row.source_kind,p.sourceType)].title;
 const fields=[['Department queue',department],['Name',safeIntakeText(p.name)||'Not supplied'],['Business',safeIntakeText(p.company)||'Not supplied'],['Email',clean(p.email,254)||'Not supplied'],['Phone',safeIntakeText(p.phone,40)||'Not supplied'],['Role',safeIntakeText(p.role,100)||'Not supplied'],['Referred by',safeIntakeText(p.referrer)],
   ['Received (UTC)',clean(p.receivedAt)||'Not recorded'],['Form source',clean(p.sourceType)||clean(row.source_kind)],
   ...(Array.isArray(p.answers)?p.answers.filter((a:any)=>a&&typeof a.label==='string'&&typeof a.value==='string').slice(0,40).map((a:any)=>[clean(a.label,80),safeIntakeText(a.value,2000)]):[]),
   ['Recorded owner',safeIntakeText(p.owner,254)||'Unassigned'],['Monitored fallback','Scott Stevenson — scott@libertybancard.com'],['Recorded response / SLA target',clean(p.responseDueAt)||'Not yet recorded — open CRM'],['Next action','Review the saved request and record the next step in CRM'],
   ['Attachments',Number.isSafeInteger(p.attachmentCount)?`${p.attachmentCount} recorded file link(s); verify usability in authenticated CRM`:'Availability and protected details require authenticated CRM access'],['Reference',clean(row.source_id)]];
 const text=[title,'Received for review.',...fields.filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`),`${label}: ${link}`].join('\n');
 const html=brandedIntakeEmail(title,`Received for review.\n\n${fields.filter(([,v])=>v).map(([k,v])=>`${k}: ${v}`).join('\n')}`,`<p><a href="${escape(link)}">${label}</a></p>`,false);
 return {to:TEAM_INTAKE_RECIPIENT,subject:`${p.staffTest?"[STAFF TEST] ":""}[${department}] ${title} — ${clean(p.company)||'Business not supplied'} — ${clean(row.source_id,8)}`,html,text,category:'internal_ops' as const};
}

type Message={to:string;subject:string;html:string;text?:string;category?:string;commercialPurpose?:string;contactId?:number;inboundRequestId?:string;seedTest?:unknown;inboundAck?:unknown;phase7Attempt?:unknown};
/** Called by the canonical SMTP pause authority and again at the final dispatch boundary. No caller boolean bypass. */
async function verify(tx:Executor,message:Message,claim:TeamIntakeClaim,mark:boolean){
 if(process.env.NODE_ENV!=='production'&&!(process.env.NODE_ENV==='test'&&(globalThis.fetch as any)[Symbol.for('liberty.certification.fatal-egress-denied')]===true))return {ok:false as const,error:'TEAM_INTAKE_NON_PRODUCTION'};
 if(message.to!==TEAM_INTAKE_RECIPIENT||message.category!=='internal_ops'||message.commercialPurpose||message.contactId||message.inboundRequestId||message.seedTest||message.inboundAck||message.phase7Attempt||process.env.EMAIL_OVERRIDE_TO?.trim())return {ok:false as const,error:'TEAM_INTAKE_PURPOSE_MISMATCH'};
 if(!uuid(claim.alertId)||!uuid(claim.attemptToken))return {ok:false as const,error:'TEAM_INTAKE_CLAIM_INVALID'};
 const row=await one(tx,sql`SELECT * FROM team_intake_alerts WHERE id=${claim.alertId}::uuid AND state='attempting'
   AND attempt_token=${claim.attemptToken}::uuid AND lease_expires_at>clock_timestamp() AND attempt_count BETWEEN 1 AND 5 FOR UPDATE`);
 if(!row||row.recipient!==TEAM_INTAKE_RECIPIENT||row.dispatched_at)return {ok:false as const,error:'TEAM_INTAKE_CLAIM_UNAVAILABLE'};
 const current=row.source_kind==='ghl_activity'
   ? (/^[a-f0-9]{64}$/.test(row.source_id) && ['ghl_inbound_call','ghl_inbound_sms'].includes(row.event_kind) ? {} : null)
   : await source(tx,row.source_kind,row.source_id);
 if(!current||current.introduction_owned||(row.source_kind==='application'&&(current.path==='sales_agent'?'sales_agent_application':'referral_partner_application')!==row.event_kind))return {ok:false as const,error:'TEAM_INTAKE_SOURCE_UNAVAILABLE'};
 const expected=renderTeamIntakeAlert(row);
 if(message.subject!==expected.subject||message.html!==expected.html||message.text!==expected.text)return {ok:false as const,error:'TEAM_INTAKE_MESSAGE_MISMATCH'};
 if(mark)await tx.execute(sql`UPDATE team_intake_alerts SET dispatched_at=clock_timestamp(),updated_at=now() WHERE id=${claim.alertId}::uuid`);
 return {ok:true as const};
}
export function verifyTeamIntakeAlertCapability(message:Message,claim:TeamIntakeClaim){return db.transaction(tx=>verify(tx,message,claim,false));}
export function markTeamIntakeAlertDispatch(message:Message,claim:TeamIntakeClaim){return db.transaction(tx=>verify(tx,message,claim,true));}

export async function readTeamIntakeAlertStatus(){
 const counts=await query(db,sql`SELECT state,count(*)::integer count FROM team_intake_alerts GROUP BY state ORDER BY state`);
 const ghlCounts=await query(db,sql`SELECT event_kind,state,count(*)::integer count FROM team_intake_alerts
   WHERE source_kind IN ('ghl_activity','ghl_booking') GROUP BY event_kind,state ORDER BY event_kind,state`);
 const bookingConsent=await query(db,sql`SELECT state,count(*)::integer count FROM ghl_booking_sms_consent_checks
   GROUP BY state ORDER BY state`);
 const {isSmtpConfigured}=await import('./smtp-email');
 return {recipient:TEAM_INTAKE_RECIPIENT,sendWhileOutboundPaused:true,smtpConfigured:isSmtpConfigured(),liveDeliveryEnvironment:process.env.NODE_ENV==='production',counts,ghlCounts,bookingConsent,
  note:'Staff intake alerts only. Customer/prospect outbound pause is unchanged. Sent means accepted by SMTP, not inbox delivery.'};
}

/** Reused by the existing partner-intake recovery tick. Safe to run concurrently across processes. */
export async function processTeamIntakeAlerts(limit=20){
 const stats={sent:0,waiting:0,uncertain:0,failed:0};
 // Local previews/normal dev workers must never send real staff mail. Tests use a fatal denied provider boundary.
 if(process.env.NODE_ENV!=='production'&&!(process.env.NODE_ENV==='test'&&(globalThis.fetch as any)[Symbol.for('liberty.certification.fatal-egress-denied')]===true))return {...stats,disabledNonProduction:true};
 const {isSmtpConfigured,sendSmtpEmail}=await import('./smtp-email');
 if(!isSmtpConfigured()||process.env.EMAIL_OVERRIDE_TO?.trim())return {...stats,waiting:1};
 await db.execute(sql`UPDATE team_intake_alerts SET state=CASE WHEN dispatched_at IS NOT NULL THEN 'uncertain' WHEN attempt_count>=5 THEN 'failed' ELSE 'pending' END,
   last_error=CASE WHEN dispatched_at IS NOT NULL THEN 'CRASH_AFTER_DISPATCH' WHEN attempt_count>=5 THEN 'ATTEMPTS_EXHAUSTED' ELSE 'CLAIM_EXPIRED_BEFORE_DISPATCH' END,
   attempt_token=NULL,lease_expires_at=NULL,next_attempt_at=now(),updated_at=now() WHERE state='attempting' AND lease_expires_at<=clock_timestamp()`);
 for(let i=0;i<Math.min(100,Math.max(0,limit));i++){
  const token=randomUUID();
  const row=await db.transaction(tx=>one(tx,sql`UPDATE team_intake_alerts SET state='attempting',attempt_token=${token}::uuid,
    lease_expires_at=clock_timestamp()+interval '5 minutes',attempt_count=attempt_count+1,dispatched_at=NULL,updated_at=now()
    WHERE id=(SELECT id FROM team_intake_alerts WHERE state='pending' AND next_attempt_at<=clock_timestamp() AND attempt_count<5 ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`));
  if(!row)break;
  const claim={alertId:String(row.id),attemptToken:token};
  let result:Awaited<ReturnType<typeof sendSmtpEmail>>;
  try{result=await sendSmtpEmail({...renderTeamIntakeAlert(row),teamIntakeAlert:claim});}
  catch{result={success:false,outcome:'uncertain',error:'UNEXPECTED_TRANSPORT_FAILURE'};}
  const state=result.success?'sent':result.outcome==='uncertain'?'uncertain':Number(row.attempt_count)>=5?'failed':'pending';
  // Never retain raw SMTP error strings (which may contain addresses/content). The typed outcome drives retry safety.
  const reason=result.success?null:result.outcome==='uncertain'?'TRANSPORT_OUTCOME_UNKNOWN':state==='failed'?'ATTEMPTS_EXHAUSTED':'DELIVERY_UNAVAILABLE';
  await db.transaction(async tx=>{
   const updated=await one(tx,sql`UPDATE team_intake_alerts SET state=${state},attempt_token=NULL,lease_expires_at=NULL,
     dispatched_at=CASE WHEN ${state}='pending' THEN NULL ELSE dispatched_at END,next_attempt_at=clock_timestamp()+${Math.min(3600,60*2**(Number(row.attempt_count)-1))}*interval '1 second',
     provider_message_id=${result.success?clean(result.messageId,255):null},last_error=${reason},updated_at=now()
     WHERE id=${row.id}::uuid AND state='attempting' AND attempt_token=${token}::uuid RETURNING id`);
   if(!updated)throw Error('TEAM_INTAKE_SETTLEMENT_FENCE_LOST');
   await tx.execute(sql`INSERT INTO audit_logs(action,entity_type,entity_key,actor_type,details) VALUES('team_intake_alert_delivery','team_intake_alert',${String(row.id)},'system',
     ${JSON.stringify(sanitizeAuditPayload({state,attempt:Number(row.attempt_count),reason,recipient:TEAM_INTAKE_RECIPIENT}))}::jsonb)`);
  });
  if(state==='sent')stats.sent++;else if(state==='uncertain')stats.uncertain++;else if(state==='failed')stats.failed++;else stats.waiting++;
 }
 return stats;
}
