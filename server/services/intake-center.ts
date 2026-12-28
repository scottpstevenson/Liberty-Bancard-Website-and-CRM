import {submittedIntakeAnswers} from "../../shared/intake-safe-summary";
/** Intake follow-up projection. No campaign enrollment, marketing consent, or historical automatic mail. */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, pool } from "../db";
import { storage } from "../storage";
import { claimInboundRequest, linkInboundRequest, orchestrateInboundRequest } from "./inbound-request-authority";
import { ackContentHash, brandedIntakeEmail, getAckCapability, setAckCapability, ACK_PRESENTATION_VERSION } from "./inbound-acknowledgement";
import { resolveDefaultOwnerEmail } from "./inbound-default-owner";
import { reviewBusinessDayDeadline } from "./inbound-review-policy";
import { stampInboundReviewOwner } from "./review-ownership";
import { isStaffTestRecord, markIfStaffTest } from "./staff-test-records";
import { isStaffTestSubmission, STAFF_TEST_TASK_SOURCE } from "../../shared/staff-test-label";
import { enqueueTeamIntakeAlert } from "./team-intake-alerts";
import { getEmailSignatureHtml, getEmailSignaturePlainText, getStoredSignature } from "./email-signatures";

export const INTAKE_ACTIVATION_KEY = "intake_center_automation_enabled_at";
export const intakeKinds = ["forms", "merchants", "applications", "introductions", "referrals", "merchant_referrals"] as const;
export type IntakeKind = typeof intakeKinds[number];
export const intakeTriageViews = ["recent", "attention", "unassigned", "due_today", "overdue", "response_overdue", "delivery", "tests"] as const;
export type IntakeTriageView = typeof intakeTriageViews[number];
const canonicalSalesFormTypes = ["general_inquiry", "equipment_inquiry", "statement_upload"] as const;
function usesInboundSalesTask(kind: IntakeKind, source: IntakeSource) {
 return kind === "forms" && canonicalSalesFormTypes.some(type => type === source.source_type);
}
const definitions: Record<IntakeKind,string> = {
 forms: `SELECT id::text,coalesce(nullif(attribution_refs->>'businessName',''),(SELECT nullif(company_name,'') FROM contacts WHERE contacts.id=inbound_requests.contact_id),replace(source_type,'_',' ')) AS name,coalesce(nullif(attribution_refs->>'submittedName',''),(SELECT concat_ws(' ',first_name,last_name) FROM contacts WHERE contacts.id=inbound_requests.contact_id)) AS recipient_name,submitted_email AS email,source_received_at AS received_at,lifecycle_state AS status,id::text AS request_id,contact_id,source_class,source_type FROM inbound_requests WHERE source_class <> 'intake_submission_request'`,
 merchants: `SELECT id::text,coalesce(legal_business_name,'Merchant application') AS name,owner_first_name AS recipient_name,coalesce(nullif(owner_email,''),business_email) AS email,coalesce(submitted_at,created_at) AS received_at,status,submitted_at IS NOT NULL AS submitted,NULL::text AS request_id,contact_id FROM merchant_applications`,
 applications: `SELECT a.id::text,p.contact_name AS name,p.email,a.created_at AS received_at,a.review_status AS status,a.inbound_request_id::text AS request_id,NULL::integer AS contact_id FROM partner_applications a JOIN partners p ON p.id=a.partner_id`,
 introductions: `SELECT i.id::text,p.contact_name AS name,p.email,i.created_at AS received_at,i.review_state AS status,NULL::text AS request_id,NULL::integer AS contact_id FROM partner_introductions i JOIN partners p ON p.id=i.partner_id`,
 referrals: `SELECT r.id::text,p.contact_name AS name,p.email,r.created_at AS received_at,r.status,NULL::text AS request_id,NULL::integer AS contact_id FROM referrals r LEFT JOIN partners p ON p.id=r.partner_id WHERE NOT EXISTS(SELECT 1 FROM partner_introductions i WHERE r.notes='Partner introduction '||i.id::text AND i.partner_id=r.partner_id AND i.contact_id=r.contact_id)`,
 merchant_referrals: `SELECT r.id::text,coalesce(u.first_name,'Merchant referrer') AS name,u.email,r.created_at AS received_at,r.status,NULL::text AS request_id,NULL::integer AS contact_id FROM merchant_referrals r LEFT JOIN merchant_profiles p ON p.id=r.referrer_profile_id LEFT JOIN users u ON u.id=p.user_id`,
};
export type IntakeSource = {id:string;name:string|null;recipient_name?:string|null;source_class?:string;source_type?:string;email:string|null;received_at:Date;status:string;request_id:string|null;contact_id:number|null};
export async function readIntakeSource(kind:IntakeKind,id:string):Promise<IntakeSource|null> {
 if (!(intakeKinds as readonly string[]).includes(kind)) return null;
 if (["forms","applications","introductions"].includes(kind) ? !/^[0-9a-f-]{36}$/i.test(id) : (!/^[1-9]\d{0,9}$/.test(id)||Number(id)>2147483647)) return null;
 return (await pool.query(`SELECT * FROM (${definitions[kind]}) s WHERE id=$1`,[id])).rows[0] ?? null;
}
const staffAlertKinds = {
 forms: "inbound", merchants: "merchant_application", applications: "application",
 introductions: "introduction", referrals: "referral", merchant_referrals: "merchant_referral",
} as const satisfies Record<IntakeKind, string>;

function staffAlertKind(kind: IntakeKind, source: IntakeSource) {
 return kind === "forms" && source.source_type === "appointment_booked" ? "ghl_booking" : staffAlertKinds[kind];
}

/** A bounded triage view with the same role and source boundaries as the record drawer. */
import {STAFF_ALERT_TARGET_SECONDS} from "@shared/staff-alert";
import {kindsOfType,submissionTypes,type SubmissionPage,type SubmissionRow,type SubmissionType,type SubmissionView} from "@shared/submissions";
import {requestSourceLabel} from "@shared/new-requests";
import {submittedRequestIdentity} from "@shared/submitted-request";
import {staffTestSql} from "@shared/staff-test-label";
import {formDepartmentSql,type Department} from "@shared/intake-departments";
const alertKindSql = `CASE r.kind ${intakeKinds.map(kind => `WHEN '${kind}' THEN '${staffAlertKinds[kind]}'`).join(" ")} END`;
/** Owner, deadline, email and test facts for `source_rows(kind,id,name,status,received_at,request_id,contact_id)`. Shared by the per-kind queues and the one list. */
const TRIAGE_CTES = `triage AS (
  SELECT r.kind, r.id, r.name, r.status, r.received_at,contact.archived_at IS NOT NULL AS archived_contact,
    COALESCE(request.contact_id,r.contact_id) AS linked_contact_id,contact.record_class AS contact_class,
    request.source_class AS request_class,request.source_category AS request_category,request.lifecycle_state AS request_state,request.id AS inbound_id,
    CASE WHEN review.id IS NOT NULL THEN reviewer.email
         ELSE COALESCE(t.canonical_assignee, t.assigned_to, request.assigned_to,
           CASE WHEN request.source_class='sales_request' THEN nullif(btrim(contact.assigned_to),'') END) END AS owner,
    CASE WHEN review.id IS NOT NULL THEN review.metadata->>'reviewDueAt'
         ELSE COALESCE(request.sla_due_at, t.due_date AT TIME ZONE 'UTC')::text END AS due_at,
    CASE WHEN review.metadata->>'reviewDueAt' IS NOT NULL THEN
           r.status IN ('pending_review', 'needs_info', 'review_required', 'pending', 'processing')
         ELSE COALESCE(t.authority_state IN ('open', 'in_progress')
              AND t.status NOT IN ('completed', 'cancelled', 'canceled'), false) END AS deadline_open,
    (coalesce(lower(t.priority) IN ('high','urgent','critical'),false) OR coalesce(lower(request.attribution_refs->>'urgency')='urgent',false)) AS urgent,
    CASE WHEN r.kind='forms' AND request.caller_scope='provider:liberty-meta'
      AND acc.closed_at IS NULL AND acc.paused_at IS NULL AND contact.archived_at IS NULL
      AND request.lifecycle_state NOT IN ('cancelled','rejected')
      AND NOT EXISTS (SELECT 1 FROM deals linked WHERE linked.id=request.deal_id
        AND (linked.archived_at IS NOT NULL OR linked.closed_at IS NOT NULL)) THEN
      CASE WHEN request.deal_id IS NULL OR contact.id IS NULL OR request.lifecycle_state='failed' THEN 'intake'
           WHEN nullif(btrim(contact.ghl_contact_id),'') IS NULL THEN 'unlinked' END
    END AS meta_issue,
    ack.state AS receipt_state, a.state AS staff_alert_state,
    (a.state IN ('pending','attempting') AND a.created_at < now() - interval '${STAFF_ALERT_TARGET_SECONDS} seconds') AS staff_alert_waiting,t.id AS task_id,
    acc.response_due_at,acc.responded_at,acc.paused_at,acc.closed_at,acc.trashed_at,
    (COALESCE(contact.record_class IN ('test','demo','synthetic'),false)
      OR EXISTS(SELECT 1 FROM staff_test_records cm WHERE cm.source_kind='contacts' AND cm.source_id=contact.id::text)
      OR COALESCE(${staffTestSql("request.attribution_refs->>'businessName'")},false)
      OR EXISTS(SELECT 1 FROM tasks direct WHERE direct.id=op.task_id AND direct.source='staff_test')
      OR EXISTS(SELECT 1 FROM inbound_request_work_links x JOIN tasks linked ON linked.id=x.task_id
        WHERE x.request_id=request.id AND linked.source='staff_test')
      OR EXISTS(SELECT 1 FROM staff_test_records stm WHERE stm.source_kind=r.kind AND stm.source_id=r.id)) AS is_test
  FROM source_rows r
  LEFT JOIN intake_operations op ON op.source_kind=r.kind AND op.source_id=r.id
  LEFT JOIN crm_intake_accountability acc ON acc.source_kind=r.kind AND acc.source_id=r.id
  LEFT JOIN inbound_requests request ON request.id=COALESCE(r.request_id::uuid,op.request_id)
  LEFT JOIN contacts contact ON contact.id=COALESCE(request.contact_id,r.contact_id)
  LEFT JOIN inbound_request_work_links w ON w.request_id=request.id AND w.work_type='task'
  LEFT JOIN tasks t ON t.id=COALESCE(w.task_id,op.task_id) AND t.deleted_at IS NULL
  LEFT JOIN LATERAL (
   SELECT id, metadata FROM notifications
   WHERE inbound_request_id=request.id
     AND metadata->>'eventType' IN ('partner_application_received', 'privacy_request_received')
   ORDER BY id LIMIT 1
  ) review ON true
  LEFT JOIN users reviewer ON reviewer.id=review.metadata->>'reviewOwnerUserId'
  LEFT JOIN LATERAL (
   SELECT state FROM inbound_acknowledgements WHERE request_id=request.id
   ORDER BY updated_at DESC, id DESC LIMIT 1
  ) ack ON true
  LEFT JOIN team_intake_alerts a ON a.event_key=(CASE WHEN r.kind='forms' AND request.source_type='appointment_booked'
    THEN 'ghl_booking' ELSE ${alertKindSql} END) || ':' || r.id
  ), queue AS (
    SELECT *,
      (response_due_at < now() AND responded_at IS NULL AND paused_at IS NULL AND closed_at IS NULL AND trashed_at IS NULL) AS response_overdue,
      (owner IS NULL AND (deadline_open OR status IN ('review_required','pending_review','needs_info','submitted','pending'))) AS unassigned,
      (deadline_open AND due_at::timestamptz < now()) AS overdue,
      (deadline_open AND (due_at::timestamptz AT TIME ZONE 'America/New_York')::date=(now() AT TIME ZONE 'America/New_York')::date AND due_at::timestamptz>=now()) AS due_today,
      (receipt_state IN ('failed','uncertain') OR staff_alert_state IN ('failed','uncertain') OR coalesce(staff_alert_waiting,false)) AS delivery
    FROM triage
  )`;
export async function listRecentIntakeTriage(kind: IntakeKind, includePrivacy: boolean, view: IntakeTriageView = "recent",department?:Department,offset=0) {
 const filter = kind === "forms"
  ? "WHERE NOT EXISTS (SELECT 1 FROM crm_intake_accountability removed WHERE removed.source_kind='forms' AND removed.source_id=source.id AND removed.trashed_at IS NOT NULL) AND source_class <> 'partner_application_request' AND ($2::boolean OR source_class <> 'privacy_request')"
  : kind === "merchants" ? "WHERE submitted" : "";
 const viewParam = kind === "forms" ? "$3" : "$2";
 const departmentFilter=kind==="forms"&&department?` AND (${formDepartmentSql})=$4`:"";
 const offsetParam=kind==="forms"?department?"$5":"$4":"$3";
 const { rows } = await pool.query(`
  WITH source_rows AS (
   SELECT $1::text AS kind, id, name, status, received_at, request_id, contact_id FROM (${definitions[kind]}) source
   ${filter}${departmentFilter}
  ), ${TRIAGE_CTES}
  SELECT *,count(*) OVER()::int AS queue_total FROM queue WHERE (${viewParam}='tests' AND is_test) OR (NOT archived_contact AND NOT is_test AND CASE ${viewParam}
      WHEN 'recent' THEN true WHEN 'attention' THEN meta_issue IS NOT NULL OR unassigned OR overdue OR response_overdue OR due_today OR delivery OR (deadline_open AND urgent)
      WHEN 'unassigned' THEN unassigned WHEN 'overdue' THEN overdue WHEN 'response_overdue' THEN response_overdue WHEN 'due_today' THEN due_today
      WHEN 'delivery' THEN delivery ELSE false END)
  ORDER BY CASE WHEN ${viewParam}<>'recent' AND (overdue OR response_overdue) THEN 0 WHEN ${viewParam}<>'recent' AND delivery THEN 1 ELSE 2 END,
    received_at DESC NULLS LAST,id DESC LIMIT 24 OFFSET ${offsetParam}
 `, [kind, ...(kind === "forms" ? [includePrivacy] : []), view,...(departmentFilter?[department]:[]),offset]);
 return rows;
}

const SUBMISSION_PAGE = 25;
/** Still waiting on us. A website lead waits until its contact and deal are approved; other requests wait until their review is finished. */
const IS_NEW = `(closed_at IS NULL AND trashed_at IS NULL AND CASE kind
  WHEN 'forms' THEN request_state NOT IN ('cancelled','completed') AND (
    CASE WHEN request_class='sales_request' AND request_category IN ('website_form','partner_referral') AND inbound_id IS NOT NULL AND contact_class IN ('unknown','production')
      THEN contact_class='unknown' OR EXISTS (SELECT 1 FROM deals d WHERE d.inbound_request_id=inbound_id AND d.contact_id=linked_contact_id AND d.archived_at IS NULL AND d.record_class='unknown')
      ELSE deadline_open OR unassigned OR status IN ('review_required','failed') END)
  WHEN 'merchants' THEN status IN ('submitted','under_review')
  WHEN 'applications' THEN status IN ('pending_review','needs_info')
  WHEN 'introductions' THEN status IN ('pending_review','duplicate_review','competing_referrer')
  ELSE coalesce(status,'pending') IN ('pending','submitted') END)`;
const VIEW_SQL: Record<SubmissionView, string> = {
 new: "is_new", attention: "(meta_issue IS NOT NULL OR unassigned OR overdue OR response_overdue OR due_today OR delivery OR (deadline_open AND urgent))",
 overdue: "overdue", due_today: "due_today", response_overdue: "response_overdue", delivery: "delivery", recent: "true", tests: "true",
};
/** What the submission is about, when the name on it is the person who sent it rather than the business. */
const ABOUT: Partial<Record<IntakeKind, string>> = {
 introductions: "SELECT id::text,business_name AS about FROM partner_introductions WHERE id::text=ANY($1)",
 referrals: "SELECT id::text,coalesce(nullif(referred_company,''),referred_name) AS about FROM referrals WHERE id::text=ANY($1)",
 merchant_referrals: "SELECT id::text,coalesce(nullif(referred_company,''),referred_name) AS about FROM merchant_referrals WHERE id::text=ANY($1)",
};
/** Every kind of submission in one list. The same privacy, Trash, archive and staff-test rules as the per-kind queues. */
export async function listSubmissions(input: { type: SubmissionType; view: SubmissionView; owner?: string; q?: string; page: number; includePrivacy: boolean }): Promise<SubmissionPage> {
 const sources = intakeKinds.map(kind => `SELECT '${kind}'::text AS kind, id, name, status, received_at, request_id, contact_id FROM (${definitions[kind]}) source ${
  kind === "forms" ? "WHERE NOT EXISTS (SELECT 1 FROM crm_intake_accountability removed WHERE removed.source_kind='forms' AND removed.source_id=source.id AND removed.trashed_at IS NOT NULL) AND source_class <> 'partner_application_request' AND ($1::boolean OR source_class <> 'privacy_request')"
  : kind === "merchants" ? "WHERE submitted" : ""}`).join(" UNION ALL ");
 const { rows: [out] } = await pool.query(`
  WITH source_rows AS (${sources}), ${TRIAGE_CTES}, judged AS (SELECT *, ${IS_NEW} AS is_new FROM queue),
  seen AS (SELECT * FROM judged WHERE ${input.view === "tests" ? "is_test" : "NOT archived_contact AND NOT is_test"} AND ${VIEW_SQL[input.view]}
    AND ($2='' OR strpos(lower(coalesce(name,'')),lower($2))>0 OR replace(id,'-','') LIKE lower($2)||'%')),
  owned AS (SELECT * FROM seen WHERE $3='' OR ($3='unassigned' AND nullif(btrim(owner),'') IS NULL) OR lower(owner)=lower($3)),
  listed AS (SELECT * FROM owned WHERE kind=ANY($4))
  SELECT (SELECT count(*)::int FROM listed) AS total,
   (SELECT coalesce(json_object_agg(kind,n),'{}') FROM (SELECT kind,count(*)::int n FROM owned GROUP BY kind) c) AS counts,
   (SELECT coalesce(json_agg(owner ORDER BY owner),'[]') FROM (SELECT DISTINCT lower(btrim(owner)) AS owner FROM seen WHERE nullif(btrim(owner),'') IS NOT NULL) o) AS owners,
   (SELECT coalesce(json_agg(p),'[]') FROM (SELECT id,kind,name,status,received_at,owner,due_at,overdue,response_overdue,delivery AS email_problem,meta_issue,task_id,linked_contact_id AS contact_id,is_new
     FROM listed ORDER BY ${input.view === "recent" ? "" : "(overdue OR response_overdue) DESC,"} received_at DESC NULLS LAST, kind, id LIMIT ${SUBMISSION_PAGE} OFFSET $5) p) AS rows
 `, [input.includePrivacy, input.q ?? "", input.owner ?? "", kindsOfType(input.type), (input.page - 1) * SUBMISSION_PAGE]);
 const rows = out.rows as SubmissionRow[];
 const about = new Map<string, string>();
 for (const kind of Object.keys(ABOUT) as IntakeKind[]) {
  const ids = rows.filter(row => row.kind === kind).map(row => row.id);
  if (ids.length) for (const row of (await pool.query(ABOUT[kind]!, [ids])).rows) about.set(`${kind}:${row.id}`, row.about);
 }
 const forms = rows.filter(row => row.kind === "forms").map(row => row.id);
 /** What a sales lead told us, and whether only its deal still waits: the same facts as the approval list. */
 const leads = new Map<string, Pick<SubmissionRow, "stated_volume" | "deal_waiting">>();
 if (forms.length) for (const row of (await pool.query(`SELECT r.id::text,r.source_type,r.source_class,r.attribution_refs,r.submitted_email,c.monthly_volume,
   c.record_class='production' AND EXISTS(SELECT 1 FROM deals d WHERE d.inbound_request_id=r.id AND d.contact_id=c.id AND d.archived_at IS NULL AND d.record_class='unknown') AS deal_waiting
   FROM inbound_requests r LEFT JOIN contacts c ON c.id=r.contact_id WHERE r.id::text=ANY($1)`, [forms])).rows) {
  about.set(`forms:${row.id}`, requestSourceLabel(row.source_type, row.attribution_refs?.attribution?.utmSource));
  if (row.source_class === "sales_request") leads.set(row.id, { deal_waiting: row.deal_waiting === true,
   stated_volume: submittedRequestIdentity({ attributionRefs: row.attribution_refs, submittedEmail: row.submitted_email, contact: { monthlyVolume: row.monthly_volume } }).statedVolume });
 }
 const people = new Map<string, string>((await pool.query("SELECT lower(email) AS email,nullif(btrim(concat_ws(' ',first_name,last_name)),'') AS name FROM users WHERE lower(email)=ANY($1)",
  [[...new Set([...out.owners, ...rows.map(row => row.owner?.trim().toLowerCase()).filter(Boolean)])]])).rows.map(row => [row.email, row.name ?? row.email]));
 const nameOf = (email: string) => people.get(email.trim().toLowerCase()) ?? email;
 const count = (type: SubmissionType) => kindsOfType(type).reduce((sum, kind) => sum + Number(out.counts[kind] ?? 0), 0);
 return { rows: rows.map(row => ({ ...row, owner_name: row.owner ? nameOf(row.owner) : null, about: about.get(`${row.kind}:${row.id}`) ?? null,
   stated_volume: null, deal_waiting: false, ...(row.kind === "forms" ? leads.get(row.id) : undefined) })), total: out.total, page: input.page, pageSize: SUBMISSION_PAGE,
  owners: out.owners.map((email: string) => ({ email, name: nameOf(email) })), counts: Object.fromEntries(submissionTypes.map(type => [type, count(type)])) as SubmissionPage["counts"] };
}

export function intakeRecordHref(kind:IntakeKind,id:string) {
 if(kind==='forms')return `/dashboard/intake?tab=forms&ref=${id.replaceAll('-','').slice(0,8)}`;
 return `/dashboard/intake?tab=${kind==='merchant_referrals'?'referrals':kind}${kind==='applications'?'&application='+id:kind==='introductions'?'&introduction='+id:''}`;
}
/** What a review task is about, for a list that would otherwise show only "Review website submission". */
export type TaskSubmission = {href:string;business:string|null;person:string|null;phone:string|null;source:string;detail:string|null};
const KIND_LABELS: Record<Exclude<IntakeKind,"forms">,string> = {
 merchants:"Merchant application", applications:"Agent / partner application", introductions:"Partner introduction",
 referrals:"Partner referral", merchant_referrals:"Merchant referral",
};
/** The submission behind each task, by task id. A task that came from no submission, or one in the Trash, has no entry. */
export async function readTaskSubmissions(taskIds:readonly number[],includePrivacy:boolean):Promise<Map<number,TaskSubmission>> {
 const out=new Map<number,TaskSubmission>();
 if(!taskIds.length)return out;
 const {rows:links}=await pool.query<{task_id:number;kind:IntakeKind;id:string}>(`
  SELECT t.id AS task_id,coalesce(op.source_kind,'forms') AS kind,coalesce(op.source_id,work.request_id::text) AS id
  FROM unnest($1::int[]) t(id)
  LEFT JOIN LATERAL (SELECT source_kind,source_id FROM intake_operations WHERE task_id=t.id ORDER BY created_at,source_kind,source_id LIMIT 1) op ON true
  LEFT JOIN LATERAL (SELECT request_id FROM inbound_request_work_links WHERE task_id=t.id AND work_type='task' ORDER BY created_at,id LIMIT 1) work ON true
  WHERE op.source_id IS NOT NULL OR work.request_id IS NOT NULL`,[taskIds]);
 const forms=links.filter(link=>link.kind==='forms');
 if(forms.length){
  const {rows}=await pool.query(`SELECT r.id::text,r.source_type,r.attribution_refs,r.submitted_email,
    c.first_name,c.last_name,c.company_name,c.phone,c.email,c.monthly_volume
   FROM inbound_requests r LEFT JOIN contacts c ON c.id=r.contact_id
   WHERE r.id::text=ANY($1) AND ($2::boolean OR r.source_class<>'privacy_request') AND c.archived_at IS NULL
    AND NOT EXISTS (SELECT 1 FROM crm_intake_accountability removed WHERE removed.source_kind='forms' AND removed.source_id=r.id::text AND removed.trashed_at IS NOT NULL)`,
   [forms.map(link=>link.id),includePrivacy]);
  const byId=new Map(rows.map(row=>[row.id as string,row]));
  for(const link of forms){
   const row=byId.get(link.id);
   if(!row)continue;
   const who=submittedRequestIdentity({attributionRefs:row.attribution_refs,submittedEmail:row.submitted_email,
    contact:{firstName:row.first_name,lastName:row.last_name,companyName:row.company_name,phone:row.phone,email:row.email,monthlyVolume:row.monthly_volume}});
   const answers=new Map(submittedIntakeAnswers(row.attribution_refs).map(answer=>[answer.label,answer.value]));
   const volume=who.statedVolume&&(/^\$[\d,.]+$/.test(who.statedVolume)?`${who.statedVolume} a month`:who.statedVolume);
   out.set(link.task_id,{href:intakeRecordHref('forms',link.id),business:who.businessName,person:who.contactName??who.email,phone:who.phone,
    source:requestSourceLabel(row.source_type,row.attribution_refs?.attribution?.utmSource),
    detail:[answers.get('Topic'),answers.get('Equipment'),volume].filter(Boolean).join(' · ')||null});
  }
 }
 for(const link of links){
  if(link.kind==='forms')continue;
  const source=await readIntakeSource(link.kind,link.id);
  if(!source)continue;
  const about=ABOUT[link.kind]?(await pool.query(ABOUT[link.kind]!,[[link.id]])).rows[0]?.about??null:null;
  const merchant=link.kind==='merchants';
  out.set(link.task_id,{href:intakeRecordHref(link.kind,link.id),business:merchant?source.name:about,person:merchant?source.recipient_name??source.email:source.name,
   phone:null,source:KIND_LABELS[link.kind],detail:null});
 }
 return out;
}
const stableUuid=(key:string)=>{const h=createHash('sha256').update(key).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
export async function intakeAutomationStatus() {
 return {backgroundProfile:(await import('./background-profile')).getBackgroundProfile(),enabledAt:await storage.getSystemSetting(INTAKE_ACTIVATION_KEY),capability:await getAckCapability(),heartbeat:await storage.getSystemSetting('intake_center_heartbeat')};
}
export async function enableIntakeAutomation(actor:string) {
 // Preserve the original cutoff on repeat saves. Activation never scans older sources.
 const prior=await storage.getSystemSetting(INTAKE_ACTIVATION_KEY);
 if(!prior)await storage.setSystemSetting(INTAKE_ACTIVATION_KEY,new Date().toISOString());
 const current=await getAckCapability();
 await setAckCapability({enabled:true,sourceClasses:[...new Set([...current.sourceClasses,'sales_request','support_request','fulfillment_request','partner_application_request','privacy_request','intake_submission_request'])],actor});
 await storage.createAuditLog({action:'intake_automation_enabled',entityType:'system_setting',entityId:0,details:{actor,noHistoricalBackfill:true}} as any);
 return intakeAutomationStatus();
}
async function reviewNotification(requestId:string, title:string, link:string) {
 return db.transaction(async tx=>{
  const result:any=await tx.execute(sql`INSERT INTO notifications(channel,title,message,type,inbound_request_id,command_key,metadata)
    VALUES('internal',${title},'Review the submission and record the next step.','alert',${requestId}::uuid,${`inbound:${requestId}:review-notification`},${JSON.stringify({link,audienceRoles:['admin','manager'],eventType:'intake_received'})}::jsonb)
    ON CONFLICT(command_key) WHERE command_key IS NOT NULL DO UPDATE SET command_key=EXCLUDED.command_key RETURNING id`);
  return Number(result.rows[0].id);
 });
}
async function inboundReviewTaskId(requestId: string): Promise<number | null> {
 const result = await pool.query<{task_id: number | null}>(`SELECT task_id FROM inbound_request_work_links
   WHERE request_id=$1 AND work_type='task'`, [requestId]);
 return result.rows[0]?.task_id ?? null;
}

async function ensureOperations(kind:IntakeKind,source:IntakeSource) {
 await db.execute(sql`INSERT INTO intake_operations(source_kind,source_id) VALUES(${kind},${source.id}) ON CONFLICT DO NOTHING`);
 const link=intakeRecordHref(kind,source.id);
 const alertKind = staffAlertKind(kind, source);
 const title=alertKind === "ghl_booking" ? "Review sales meeting booking" : `Review ${kind==='forms'?'website submission':kind==='merchants'?'merchant application':kind==='applications'?'agent / partner application':'merchant referral'}`;
 let requestId=source.request_id;
 // Each source has exactly one automatic receipt occurrence. Existing forms/applications keep their original owner.
 if(!requestId){
  const claimed=await claimInboundRequest({idempotencyKey:stableUuid(`intake:${kind}:${source.id}`),sourceCategory:'manual_crm',sourceType:kind==='merchants'?'merchant_application':'referral_submission',callerScope:`intake:${kind}:${source.id}`,actorType:'system',payload:{kind,id:source.id},sourceReceivedAt:new Date(source.received_at)});
  if(claimed.outcome!=='claimed'&&claimed.outcome!=='replay')throw Error('INTAKE_OCCURRENCE_CONFLICT');
  requestId=claimed.request.id;
  await linkInboundRequest(requestId,{submittedEmail:source.email});
 }
 // Public sales forms own their review task. Reconciliation only projects the link.
 let taskId = await inboundReviewTaskId(requestId);
 if (taskId === null && !usesInboundSalesTask(kind, source)) {
  const owner=(await pool.query(`SELECT email FROM users WHERE lower(email)='scott@libertybancard.com' AND account_state='active' AND role IN ('admin','manager')`)).rows;
  const assignedTo = await resolveDefaultOwnerEmail() ?? (owner.length === 1 ? owner[0].email : undefined);
  const dueDate = reviewBusinessDayDeadline(new Date(source.received_at), 2);
  // A labelled staff test keeps its review task (history stays reachable) but outside production queues.
  const staffTest = await markIfStaffTest(kind, source.id, {texts:[source.name]}) || await isStaffTestRecord(kind, source.id);
  const task = await storage.createAuthorityTask({title,description:`${link}\nRecord reference: ${source.id}`,assignedTo,dueDate,status:'pending',priority:'normal',source:staffTest?STAFF_TEST_TASK_SOURCE:'intake_center',automationKey:`intake:${kind}:${source.id}`},{producer:'intake_center',commandKey:`intake:${kind}:${source.id}:task`,issueKey:`intake:${kind}:${source.id}`,context:{kind,sourceId:source.id,requestId}});
  taskId = task.id;
  // The request carries the owner and deadline too, so it never reads "waiting for an owner" beside an assigned task.
  if (assignedTo && (kind === 'merchants' || kind === 'applications')) await stampInboundReviewOwner(requestId, {ownerEmail:assignedTo,dueAt:dueDate}, `intake_review_task:${kind}`);
 }
 let notificationId:number;
 const prior=(await pool.query(`SELECT id FROM notifications WHERE inbound_request_id=$1 ORDER BY id LIMIT 1`,[requestId])).rows[0];
 notificationId=prior?.id ?? await reviewNotification(requestId,title,link);
 if(!source.request_id)await orchestrateInboundRequest({requestId,submittedEmail:source.email,notificationId});
 await db.transaction(async tx=>{
  // Existing application/introduction/referral alerts already have a unique owner; enqueue again safely, never duplicate.
  if (alertKind !== "ghl_booking") await enqueueTeamIntakeAlert(tx,alertKind,source.id);
  await tx.execute(sql`UPDATE intake_operations SET request_id=${requestId}::uuid,task_id=${taskId},notification_id=${notificationId},ready=true,updated_at=now() WHERE source_kind=${kind} AND source_id=${source.id}`);
 });
}
async function repairOpenBookingDeadlines(from: Date) {
 const { rows } = await pool.query<{ id: number; received_at: Date }>(`
  SELECT t.id, r.source_received_at AS received_at
  FROM intake_operations o JOIN inbound_requests r ON r.id=o.request_id
  JOIN tasks t ON t.id=o.task_id
  JOIN team_intake_alerts a ON a.event_key='ghl_booking:' || r.id::text
  WHERE o.source_kind='forms' AND r.source_type='appointment_booked' AND r.source_received_at >= $1
   AND t.producer='intake_center' AND t.authority_state IN ('open','in_progress')
   AND t.deleted_at IS NULL AND t.due_date IS NULL
  ORDER BY r.source_received_at, t.id LIMIT 25
 `, [from]);
 for (const task of rows) {
  const due = reviewBusinessDayDeadline(task.received_at, 2);
  await pool.query(`UPDATE tasks SET due_date=$2::timestamptz AT TIME ZONE 'UTC'
   WHERE id=$1 AND producer='intake_center' AND authority_state IN ('open','in_progress')
    AND deleted_at IS NULL AND due_date IS NULL`, [task.id, due.toISOString()]);
 }
}

/** Bounded idempotent reconciliation: read-only GETs never manufacture work or send mail. */
export async function reconcileIntakeOperations() {
 const raw=await storage.getSystemSetting(INTAKE_ACTIVATION_KEY);
 const from=typeof raw==='string'?new Date(raw):null;
 if(!from||Number.isNaN(from.getTime()))return {enabled:false,processed:0,failed:0};
 let processed=0,failed=0;
 for(const kind of intakeKinds){
  const scope = kind === "merchants" ? "AND s.submitted" : kind === "forms" ? `AND s.source_class <> 'partner_application_request'
   AND (s.source_type <> ALL($3::text[]) OR s.status IN ('review_required','accepted','completed'))
   AND (s.source_type <> 'appointment_booked' OR EXISTS (
    SELECT 1 FROM team_intake_alerts a WHERE a.event_key='ghl_booking:' || s.id
   ))` : "";
  const records=(await pool.query(`SELECT s.* FROM (${definitions[kind]}) s
   LEFT JOIN intake_operations o ON o.source_kind=$1 AND o.source_id=s.id
   WHERE s.received_at >= $2 ${scope} AND coalesce(o.ready,false)=false
   ORDER BY o.updated_at NULLS FIRST,s.received_at,s.id LIMIT 25`,[kind,from,...(kind === "forms" ? [canonicalSalesFormTypes] : [])])).rows;
  for(const source of records)try{await ensureOperations(kind,source);processed++;}catch{failed++;await pool.query(`UPDATE intake_operations SET updated_at=now() WHERE source_kind=$1 AND source_id=$2`,[kind,source.id]);}
 }
 await repairOpenBookingDeadlines(from);
 await storage.setSystemSetting('intake_center_heartbeat',{at:new Date().toISOString(),processed,failed});
 return {enabled:true,processed,failed};
}
export async function readIntakeRecord(kind:IntakeKind,id:string) {
 const source=await readIntakeSource(kind,id);if(!source)return null;
 const operation=(await pool.query(`SELECT source_kind,source_id,request_id,task_id,notification_id,ready,created_at,updated_at FROM intake_operations WHERE source_kind=$1 AND source_id=$2`,[kind,id])).rows[0]??null;
 const requestId=source.request_id??operation?.request_id;
 const taskId = (requestId ? await inboundReviewTaskId(requestId) : null) ?? operation?.task_id;
 const tasks = taskId ? (await pool.query(`SELECT id,title,status,due_date,assigned_to,contact_id FROM tasks
   WHERE id=$1 AND deleted_at IS NULL`, [taskId])).rows : [];
 const receipts=requestId?(await pool.query(`SELECT state,blocked_reason,attempt_count,updated_at,subject,html_body,text_body FROM inbound_acknowledgements WHERE request_id=$1`,[requestId])).rows:[];
 const notifications=requestId?(await pool.query(`SELECT id,title,created_at FROM notifications WHERE inbound_request_id=$1 ORDER BY id DESC LIMIT 20`,[requestId])).rows:operation?.notification_id?(await pool.query(`SELECT id,title,created_at FROM notifications WHERE id=$1`,[operation.notification_id])).rows:[];
 const alerts=(await pool.query(`SELECT state,attempt_count,last_error,created_at,updated_at FROM team_intake_alerts WHERE source_kind=$1 AND source_id=$2`,[staffAlertKind(kind,source),id])).rows;
 const correspondence=(await pool.query(`SELECT r.id,a.state,a.blocked_reason,a.subject,a.html_body,a.text_body,a.updated_at FROM inbound_requests r JOIN inbound_acknowledgements a ON a.request_id=r.id WHERE r.caller_scope=$1 AND r.source_type='intake_followup' ORDER BY r.created_at DESC LIMIT 20`,[`intake:${kind}:${id}`])).rows;
 const frozen=requestId?(await pool.query(`SELECT attribution_refs FROM inbound_requests WHERE id=$1`,[requestId])).rows[0]?.attribution_refs:null;
 const submittedAnswers=submittedIntakeAnswers(frozen);
 let taskEvidence=tasks[0]?await (await import('./task-evidence')).readTaskEvidence({taskId:tasks[0].id,taskContactId:tasks[0].contact_id,role:'manager'}):null;
 if(taskEvidence?.request&&taskEvidence.request.requestReceipt!==requestId)taskEvidence={taskId:tasks[0].id,state:'mismatch',request:null,file:null,reason:'source_differs'};
 return {source,submittedAnswers,taskEvidence,operation,tasks,notifications,receipts,alerts,correspondence,href:intakeRecordHref(kind,id),recipientMeaning:['introductions','referrals','merchant_referrals'].includes(kind)?'Referred by':'Sent by',nextSteps:kind==='merchants'?['Review the application and supporting documents.','Ask for more information or record an underwriting decision.']:kind==='applications'?['Review the application, its owner and the consent given.','Ask for more information or record a decision.']:kind==='introductions'?['Check whether someone else already referred this business.','Record a decision before contacting the business.']:['Assign or complete the follow-up task.','Read what they sent and reply if they need an answer.']};
}
export async function previewIntakeCorrespondence(kind:IntakeKind,id:string,subject:string,body:string) {
 const source=await readIntakeSource(kind,id);if(!source||!source.email)return null;
 const sig=await getStoredSignature('support');
 const recipientName=source.recipient_name??(['forms','merchants'].includes(kind)?null:source.name);
 const booking=source.source_class!=='privacy_request';
 const html=brandedIntakeEmail(recipientName?`Hello ${recipientName},`:'Hello,',body,getEmailSignatureHtml('support',sig),booking);
 const text=`${body}${booking?'\n\nSchedule a call: https://libertybancard.com/book':''}\n\n${getEmailSignaturePlainText('support',sig)}`;
 return {to:source.email.trim().toLowerCase(),subject,html,text,hash:ackContentHash({to:source.email,subject,html,text})};
}
export async function queueIntakeCorrespondence(input:{kind:IntakeKind;id:string;subject:string;body:string;previewHash:string;commandKey:string;actor:string}) {
 const cap=await getAckCapability();if(!cap.enabled||!cap.sourceClasses.includes('intake_submission_request'))throw Error('Enable intake receipt delivery before sending correspondence.');
 const preview=await previewIntakeCorrespondence(input.kind,input.id,input.subject,input.body);
 if(!preview||preview.hash!==input.previewHash)throw Error('Recipient or content changed. Preview this email again.');
 const claim=await claimInboundRequest({idempotencyKey:input.commandKey,sourceCategory:'manual_crm',sourceType:'intake_followup',callerScope:`intake:${input.kind}:${input.id}`,actorType:'user',actorId:input.actor,payload:{kind:input.kind,id:input.id,hash:preview.hash,actor:input.actor}});
 if(claim.outcome!=='claimed'&&claim.outcome!=='replay')throw Error('This send command already belongs to different content or another record.');
 const requestId=claim.request.id;
 await linkInboundRequest(requestId,{submittedEmail:preview.to});
 const notificationId=await reviewNotification(requestId,'Intake correspondence queued',intakeRecordHref(input.kind,input.id));
 // Prepare the exact preview before making the effect ready. Replays retain the original prepared content.
 await db.execute(sql`INSERT INTO inbound_acknowledgements(effect_id,request_id,source_class,recipient_email,template_key,presentation_version,subject,html_body,text_body,content_hash,state)
 SELECT e.id,e.request_id,'intake_submission_request',${preview.to},'intake.staff_followup',${ACK_PRESENTATION_VERSION},${preview.subject},${preview.html},${preview.text},${preview.hash},'prepared' FROM inbound_request_effects e WHERE e.request_id=${requestId}::uuid AND e.effect_key='transactional_ack' ON CONFLICT(effect_id) DO NOTHING`);
 await orchestrateInboundRequest({requestId,submittedEmail:preview.to,notificationId});
 await storage.createAuditLog({action:'intake_correspondence_queued',entityType:'inbound_request',entityId:0,details:{requestId,kind:input.kind,sourceId:input.id,actor:input.actor,contentHash:preview.hash}} as any);
 return {requestId,state:'queued',meaning:'Queued for the receipt worker; not proof of delivery.'};
}

/** Explicit staff action for an older record; creates work only, never sends a historical receipt or alert email. */
export async function createIntakeFollowupTask(kind:IntakeKind,id:string) {
 const source=await readIntakeSource(kind,id);if(!source)return null;
 if (usesInboundSalesTask(kind, source)) {
  const originalTaskId = await inboundReviewTaskId(source.id);
  const existing = originalTaskId === null
   ? (await pool.query<{task_id: number | null}>("SELECT task_id FROM intake_operations WHERE source_kind=$1 AND source_id=$2", [kind,id])).rows[0]
   : undefined;
  const taskId = originalTaskId ?? existing?.task_id;
  const task = taskId == null ? null : await storage.getTaskById(taskId);
  return task?.deletedAt ? null : task;
 }
 // An explicit staff action on an older record: assigned and dated like every other review task, never left unowned.
 const ownerRow=(await pool.query(`SELECT email FROM users WHERE lower(email)='scott@libertybancard.com' AND account_state='active' AND role IN ('admin','manager')`)).rows;
 const assignedTo=await resolveDefaultOwnerEmail() ?? (ownerRow.length===1?ownerRow[0].email:undefined);
 const dueDate=reviewBusinessDayDeadline(new Date(source.received_at),2);
 const staffTest=isStaffTestSubmission({texts:[source.name]}) || await isStaffTestRecord(kind,id);
 const task=await storage.createAuthorityTask({title:'Review intake submission',description:intakeRecordHref(kind,id),assignedTo,dueDate,status:'pending',priority:'normal',source:staffTest?STAFF_TEST_TASK_SOURCE:'intake_center',automationKey:`intake:${kind}:${id}`},{producer:'intake_center',commandKey:`intake:${kind}:${id}:task`,issueKey:`intake:${kind}:${id}`,context:{kind,sourceId:id}});
 await db.execute(sql`INSERT INTO intake_operations(source_kind,source_id,task_id) VALUES(${kind},${id},${task.id}) ON CONFLICT(source_kind,source_id) DO UPDATE SET task_id=EXCLUDED.task_id,updated_at=now()`);
 return task;
}

/** A referral projected by an introduction keeps that introduction's receipt/task owner. No second email or task. */
export async function canonicalIntakeIdentity(input:{kind:IntakeKind;id:string}) {
 if(input.kind!=='referrals'||!/^[1-9]\d{0,9}$/.test(input.id)||Number(input.id)>2147483647)return input;
 const linked=(await pool.query(`SELECT i.id::text FROM referrals r JOIN partner_introductions i ON r.notes='Partner introduction '||i.id::text AND i.partner_id=r.partner_id AND i.contact_id=r.contact_id WHERE r.id=$1`,[Number(input.id)])).rows[0];
 return linked?{kind:'introductions' as const,id:linked.id}:input;
}
