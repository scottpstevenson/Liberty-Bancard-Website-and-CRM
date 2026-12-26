import {and,desc,eq,getTableColumns,sql,type SQL} from "drizzle-orm";
import {alias} from "drizzle-orm/pg-core";
import {db} from "../db";
import {users,notifications,notificationPreferences,notificationActorStates,tasks,tickets,rfis,contacts,deals} from "@shared/schema";
import {taskReadPredicate} from "./task-read-authority";
import { ownerEmailSql } from "./owner-email";
const categories:Record<string,string[]>={
  leads:["contact_created","hot_lead","sequence_completed"],
  deals:["deal_created","deal_stage_changed","deal_closed_won"],
  sla:["sla_breach","task_due_soon","ticket_created","ticket_updated"],
  system:["daily_digest","weekly_digest","mention","comment_reply","task_assigned"],
};
async function currentActor(id?:string) {
  if(!id) throw new Error("Notification actor is required");
  const [actor]=await db.select({id:users.id,email:users.email,role:users.role,accountVersion:users.accountVersion})
    .from(users).where(and(eq(users.id,id),eq(users.accountState,"active")));
  if(!actor) throw new Error("Current notification authority unavailable");
  return actor;
}
type Actor=Awaited<ReturnType<typeof currentActor>>;
const value=(key:string)=>sql`(${notifications.metadata}->>${key})`;
function positive(expression:SQL) {
  return sql`CASE WHEN ${expression} ~ '^[1-9][0-9]{0,9}$' AND length(${expression})<=10
    THEN CASE WHEN ${expression}::bigint<=2147483647 THEN ${expression}::integer ELSE NULL END ELSE NULL END`;
}
function resourceAllowed(actor:Actor,kind:string,id:SQL):SQL {
  const dashboard=["admin","manager","agent"].includes(actor.role ?? "");
  if(!dashboard) return sql`FALSE`;
  const privileged=actor.role!=="agent";
  const contact=(key:SQL)=>sql`EXISTS(SELECT 1 FROM contacts c WHERE c.id=${key} AND c.archived_at IS NULL
    AND c.record_class='production' AND (${privileged} OR ${ownerEmailSql(sql`c.assigned_to`,actor.email)}))`;
  const deal=(key:SQL)=>sql`EXISTS(SELECT 1 FROM deals d WHERE d.id=${key} AND d.archived_at IS NULL
    AND d.record_class='production' AND (${privileged} OR ${ownerEmailSql(sql`d.owner`,actor.email)})
    AND (d.contact_id IS NULL OR ${contact(sql`d.contact_id`)}))`;
  if(kind==="contact") return contact(id);
  if(kind==="deal") return deal(id);
  if(kind==="task") return sql`EXISTS(SELECT 1 FROM ${tasks} WHERE ${tasks.id}=${id} AND
    ${taskReadPredicate({actor:{...actor,role:actor.role ?? undefined},asOf:new Date(),timezone:"UTC"})})`;
  if(kind==="ticket") return sql`EXISTS(SELECT 1 FROM ${tickets} WHERE ${tickets.id}=${id} AND crm_work_is_active('ticket',${tickets.id})
    AND (${tickets.contactId} IS NOT NULL AND ${contact(sql`${tickets.contactId}`)}
      OR ${tickets.contactId} IS NULL AND ${privileged}))`;
  if(kind==="rfi") return sql`EXISTS(SELECT 1 FROM ${rfis} WHERE ${rfis.id}=${id} AND crm_work_is_active('rfi',${rfis.id})
    AND (${rfis.contactId} IS NOT NULL AND ${contact(sql`${rfis.contactId}`)}
      OR ${rfis.contactId} IS NULL AND ${privileged})
    AND (${rfis.dealId} IS NULL OR ${deal(sql`${rfis.dealId}`)}))`;
  return sql`FALSE`;
}
const targetKinds=["contact","deal","task","ticket","rfi"];
const legacyPatterns:Record<string,string>={
  contact:"^/dashboard/contacts/([1-9][0-9]*)$",
  deal:"^/dashboard/pipeline\\?id=([1-9][0-9]*)$",
  ticket:"^/dashboard/tickets\\?id=([1-9][0-9]*)$",
  task:"^/dashboard/tasks\\?id=([1-9][0-9]*)$",
  rfi:"^/dashboard/rfis\\?id=([1-9][0-9]*)$",
};
/**
 * Admin-only review queues. A notification may link to one of these pages only when its event type is the one that
 * owns the page AND the reader is an active admin (the queue routes themselves are admin-only). Any other link that is
 * not a recognized resource detail URL stays hidden.
 */
const adminQueueLinks:Record<string,string>={
  partner_application_received:"/dashboard/referral-program",
  privacy_request_received:"/dashboard/data-requests",
};
/**
 * Statement-upload review notifications point at the existing Inbound Operations review surface by short reference.
 * The surface and its routes are admin/manager only, so the link is allowed only for the event type that owns it and
 * only for those roles. It deliberately carries no contact/deal typed target: an unclassified or unlinked contact must
 * not make the review notification disappear.
 */
const STATEMENT_REVIEW_EVENT="statement_uploaded";
/**
 * Every public occurrence whose review lives on that same surface. A public inquiry or a support request can arrive from a
 * contact that is not yet classified as production, so a typed contact/deal/ticket target would silently hide the
 * notification from everyone; these events link to the request's review page by short reference instead.
 */
const INBOUND_REVIEW_EVENTS=[STATEMENT_REVIEW_EVENT,"public_inquiry_received","support_request_received",
  "estimate_request_received","quiz_lead_received","callback_request_received"];
const STATEMENT_REVIEW_LINK_PATTERN="^/dashboard/lead-ops\\?tab=pipeline&ref=[0-9A-F]{8}$";
const INTAKE_LINK_PATTERN="^/dashboard/intake\\?tab=(forms&ref=[0-9a-fA-F]{8}|merchants|applications(&application=[0-9a-f-]{36})?|introductions(&introduction=[0-9a-f-]{36})?|referrals)$";
function readExpression(actor:Actor) {
  return sql<boolean>`COALESCE((SELECT s.read_at IS NOT NULL FROM notification_actor_states s
    WHERE s.actor_id=${actor.id} AND s.notification_id=${notifications.id}),FALSE)
    OR (COALESCE(${notifications.recipientId}=${actor.id},FALSE) AND COALESCE(${notifications.read},FALSE))`;
}
function scope(actor:Actor,category="all") {
  const m=sql`COALESCE(${notifications.metadata},'{}'::jsonb)`;
  const dashboard=["admin","manager","agent"].includes(actor.role ?? "");
  const privileged=["admin","manager"].includes(actor.role ?? "");
  const validTargets=targetKinds.map(kind=>{
    const v=value(`${kind}Id`);
    return sql`(${v} IS NULL OR (${positive(v)} IS NOT NULL AND ${resourceAllowed(actor,kind,positive(v))}))`;
  });
  const typed=value("entityType"),entity=positive(value("entityId"));
  const typedAccess=sql`(${typed} IS NULL OR ${value("entityId")} IS NULL OR
    (${sql.join(targetKinds.map(kind=>sql`(${typed}=${kind} AND ${entity} IS NOT NULL AND ${resourceAllowed(actor,kind,entity)})`),sql` OR `)}))`;
  const hasTarget=sql`(${sql.join(targetKinds.map(kind=>sql`${value(`${kind}Id`)} IS NOT NULL`),sql` OR `)}
    OR (${typed} IS NOT NULL AND ${value("entityId")} IS NOT NULL))`;
  const broadcast=sql`(${dashboard} AND (${privileged} OR ${hasTarget} OR
    (${m}->>'broadcast'='true' AND ${value("eventType")} IN ('system_announcement','maintenance_notice'))))`;
  const parts=[
    sql`EXISTS(SELECT 1 FROM users u WHERE u.id=${actor.id} AND u.account_state='active'
      AND u.account_version=${actor.accountVersion} AND u.role IS NOT DISTINCT FROM ${actor.role})`,
    sql`(${notifications.recipientId}=${actor.id} OR (${notifications.recipientId} IS NULL AND ${broadcast}))`,
    sql`(${m}->'audienceRoles' IS NULL OR
      (jsonb_typeof(${m}->'audienceRoles')='array' AND ${m}->'audienceRoles' ? ${actor.role ?? ""}))`,
    ...validTargets,typedAccess,
    ...targetKinds.map(kind=>sql`(${typed} IS DISTINCT FROM ${kind} OR ${value("entityId")} IS NULL
      OR ${value(`${kind}Id`)} IS NULL OR ${positive(value(`${kind}Id`))}=${entity})`),
    sql`(${value("link")} IS NULL OR ${value("link")}='/dashboard' OR
      (${actor.role==="admin"} AND (${sql.join(Object.entries(adminQueueLinks).map(([event,link])=>
        sql`(${value("eventType")}=${event} AND ${value("link")}=${link})`),sql` OR `)})) OR
      (${privileged} AND ${value("eventType")} = 'intake_received' AND ${value("link")} ~ ${INTAKE_LINK_PATTERN}) OR
      (${privileged} AND ${value("eventType")} IN (${sql.join(INBOUND_REVIEW_EVENTS.map(event=>sql`${event}`),sql`,`)}) AND ${value("link")} ~ ${STATEMENT_REVIEW_LINK_PATTERN}) OR
      (${sql.join(targetKinds.map(kind=>{
        const linkedId=positive(sql`substring(${value("link")} from ${legacyPatterns[kind]})`);
        return sql`(${linkedId} IS NOT NULL AND ${resourceAllowed(actor,kind,linkedId)})`;
      }),sql` OR `)}))`,
    sql`NOT EXISTS(SELECT 1 FROM notification_actor_states s WHERE s.actor_id=${actor.id}
      AND s.notification_id=${notifications.id} AND s.dismissed_at IS NOT NULL)`,
    sql`NOT EXISTS(SELECT 1 FROM ${notificationPreferences} WHERE ${notificationPreferences.userId}=${actor.id}
      AND ${notificationPreferences.enabled}=FALSE AND ${notificationPreferences.eventType}=${value("eventType")})`,
  ];
  if(category!=="all") {
    if(!categories[category]) throw new Error("Unsupported notification category");
    parts.push(sql`${value("eventType")} IN (${sql.join(categories[category].map(event=>sql`${event}`),sql`,`)})`);
  }
  return sql`${sql.join(parts.map(part=>sql`(${part})`),sql` AND `)}`;
}
/**
 * Notices that only report something that already happened. They never ask anyone to act, so they are not in the badge.
 * An event that is not listed here counts as needing action: a new producer is shown too much, never silently hidden.
 */
export const ROUTINE_NOTIFICATION_EVENTS=["daily_digest","weekly_digest","task_due_soon","contact_created","deal_created",
  "deal_stage_changed","deal_closed_won","closed_won_agent_alert","sequence_completed","ticket_updated","channel_approved"];
/** After this many days a routine or finished notice is history. It is worked out when read: no row is changed or removed. */
export const NOTIFICATION_ROUTINE_DAYS=14;
export type NotificationView="current"|"history";
const recordId=(kind:string)=>sql`COALESCE(${positive(value(`${kind}Id`))},
  CASE WHEN ${value("entityType")}=${kind} THEN ${positive(value("entityId"))} END)`;
/** The task or ticket the notice is about has been finished, so there is nothing left to do from it. */
const finishedWork=sql`(EXISTS(SELECT 1 FROM tasks t WHERE t.id=${recordId("task")} AND lower(t.status) IN ('completed','cancelled'))
  OR EXISTS(SELECT 1 FROM tickets t WHERE t.id=${recordId("ticket")} AND lower(t.status) IN ('resolved','closed')))`;
const routine=sql`(COALESCE(${value("eventType")} IN (${sql.join(ROUTINE_NOTIFICATION_EVENTS.map(event=>sql`${event}`),sql`,`)}),FALSE)
  OR COALESCE(${value("digestType")} IN ('daily','weekly'),FALSE))`;
/** Older team notices recorded no event. Those marked info or success are routine once they are old. A notice addressed to one
 *  person stays until that person deals with it. */
const unlabelled=sql`(${value("eventType")} IS NULL AND ${notifications.inboundRequestId} IS NULL AND ${notifications.recipientId} IS NULL
  AND COALESCE(${notifications.type},'info') IN ('info','success'))`;
const expired=sql`(${notifications.createdAt}<NOW()-make_interval(days=>${NOTIFICATION_ROUTINE_DAYS}::integer)
  AND (${routine} OR ${unlabelled} OR ${finishedWork}))`;
const needsAction=sql<boolean>`(NOT ${routine} AND NOT ${finishedWork} AND NOT ${expired})`;
function typedTarget(metadata:any):{kind:string;id:number}|null {
  const parse=(v:any)=>typeof v==="number" && Number.isSafeInteger(v) && v>0 && v<=2147483647?v:
    typeof v==="string" && /^[1-9]\d*$/.test(v) && Number(v)<=2147483647?Number(v):null;
  if(targetKinds.includes(metadata?.entityType)) {
    const id=parse(metadata.entityId);
    const legacy=metadata[`${metadata.entityType}Id`];
    if(legacy!==undefined && parse(legacy)!==id) return null;
    if(typeof metadata.link==="string" && metadata.link!=="/dashboard") {
      const matched=new RegExp(legacyPatterns[metadata.entityType]).exec(metadata.link);
      if(parse(matched?.[1])!==id) return null;
    }
    return id?{kind:metadata.entityType,id}:null;
  }
  for(const kind of ["ticket","rfi","task","deal","contact"]) {
    const id=parse(metadata?.[`${kind}Id`]);if(id) return {kind,id};
  }
  if(typeof metadata?.link==="string") for(const kind of targetKinds) {
    const matched=new RegExp(legacyPatterns[kind]).exec(metadata.link);
    const id=parse(matched?.[1]);if(id) return {kind,id};
  }
  return null; // Never infer an entity from a title, name or arbitrary URL.
}
/** Operator-facing button text, named for what opens. Computed here so the page never guesses from a title or event name. */
const ACTION_LABELS:Record<string,string>={contact:"Open contact",deal:"Open deal",task:"Open task",ticket:"Open ticket",rfi:"Open request"};
const REQUEST_ACTION_LABEL="Open request";
/** Same reference and link the producers write (`inboundShortRef`/`inboundReviewLink`); a test pins the parity. This module
 *  cannot import them (storage imports this file), so the two one-line rules are repeated, never varied. */
export function inboundReviewLinkFor(requestId:string) {
  return `/dashboard/lead-ops?tab=pipeline&ref=${requestId.replace(/-/g,"").slice(0,8).toUpperCase()}`;
}
const requestReview=(url:string)=>({state:"available",url,context:"inbound_review",label:"Open Inbound Operations review",actionLabel:REQUEST_ACTION_LABEL});
function destination(metadata:any,context:{inboundRequestId?:string|null;privileged?:boolean}={}) {
  if(INBOUND_REVIEW_EVENTS.includes(metadata?.eventType) && typeof metadata.link==="string"
    && new RegExp(STATEMENT_REVIEW_LINK_PATTERN).test(metadata.link))
    return requestReview(metadata.link);
  if(context.privileged && metadata?.eventType === "intake_received" && typeof metadata.link === "string" && new RegExp(INTAKE_LINK_PATTERN).test(metadata.link))
    return {state:"available",url:metadata.link,actionLabel:"Open Intake Center"};
  const target=typedTarget(metadata);
  if(!target && metadata?.eventType && adminQueueLinks[metadata.eventType]===metadata?.link)
    return {state:"available",url:metadata.link,
      actionLabel:metadata.eventType==="partner_application_received"?"Open application":"Open data request"};
  if(!target && (metadata?.link==="/dashboard" || ["daily","weekly"].includes(metadata?.digestType)))
    return {state:"available",url:"/dashboard",actionLabel:"Open dashboard"};
  // A request notification written before its producer recorded a link still carries the immutable request it was created
  // for (`inbound_request_id`). That recorded relationship, never a name, email or title, resolves it to the same review
  // surface the request's own review link names; the surface re-authorizes by role. Rows with no recorded relationship stay
  // explicitly unresolved.
  if(!target && context.inboundRequestId && context.privileged)
    return requestReview(inboundReviewLinkFor(context.inboundRequestId));
  if(!target) return {state:"unavailable",url:null};
  // A task opens the exact selected task in Work (`taskId`), authorized by the
  // actor-scoped single-task read; an unreadable task shows an honest empty state there.
  const paths:Record<string,string>={contact:`/dashboard/contacts/${target.id}`,
    deal:`/dashboard/pipeline?id=${target.id}`,ticket:`/dashboard/tickets?id=${target.id}`,
    task:`/dashboard/tasks-appointments?tab=tasks&taskId=${target.id}`,rfi:`/dashboard/rfis?id=${target.id}`};
  return {state:"available",url:paths[target.kind],actionLabel:ACTION_LABELS[target.kind],...target};
}
const reviewerRole=(role:string|null|undefined)=>role==="admin" || role==="manager";
export async function listActorNotifications(params:{userId?:string;limit:number;offset:number;category?:string;view?:NotificationView}) {
  const actor=await currentActor(params.userId);
  const where=sql`${scope(actor,params.category)} AND ${params.view==="history"?expired:sql`NOT ${expired}`}`;
  const data=await db.select({...getTableColumns(notifications),read:readExpression(actor),needsAction}).from(notifications)
    .where(where).orderBy(desc(notifications.createdAt),desc(notifications.id)).limit(params.limit).offset(params.offset);
  const [total]=await db.select({n:sql<number>`count(*)::integer`}).from(notifications).where(where);
  return {data:data.map(row=>({...row,target:destination(row.metadata,{inboundRequestId:row.inboundRequestId,privileged:reviewerRole(actor.role)})})),total:total.n};
}
/** `unread` is what the badge shows: unread notices that need someone to act. `unreadTotal` adds the routine ones. */
export async function countActorNotifications(userId?:string) {
  const actor=await currentActor(userId);
  const [row]=await db.select({unread:sql<number>`(count(*) FILTER (WHERE ${needsAction}))::integer`,
    unreadTotal:sql<number>`count(*)::integer`}).from(notifications)
    .where(sql`${scope(actor)} AND NOT ${expired} AND NOT (${readExpression(actor)})`);
  return row;
}
export async function acknowledgeActorNotifications(userId:string|undefined,action:"read"|"dismiss",id?:number,oldOnly=false) {
  const actor=await currentActor(userId);
  const where=sql`${scope(actor)} ${id===undefined?sql``:sql`AND ${notifications.id}=${id}`}
    ${oldOnly?sql`AND (${readExpression(actor)}) AND ${notifications.createdAt}<NOW()-interval '7 days'`:sql``}`;
  const result=await db.execute(sql`INSERT INTO notification_actor_states(actor_id,notification_id,read_at,dismissed_at)
    SELECT ${actor.id},${notifications.id},NOW(),${action==="dismiss"?sql`NOW()`:sql`NULL`} FROM ${notifications} WHERE ${where}
    ON CONFLICT(actor_id,notification_id) DO UPDATE SET
      read_at=COALESCE(notification_actor_states.read_at,EXCLUDED.read_at),
      dismissed_at=COALESCE(notification_actor_states.dismissed_at,EXCLUDED.dismissed_at)
    WHERE notification_actor_states.read_at IS NULL OR
      (EXCLUDED.dismissed_at IS NOT NULL AND notification_actor_states.dismissed_at IS NULL)
    RETURNING notification_id`);
  return result.rows.length;
}
export async function hasActorNotification(userId:string,id:number) {
  const actor=await currentActor(userId);
  const [row]=await db.select({id:notifications.id}).from(notifications).where(sql`${scope(actor)} AND ${notifications.id}=${id}`);
  return !!row;
}
/** Trusted producers supply explicit IDs/canonical assignment, never names. */
export async function bindNotificationAudience(input:typeof notifications.$inferInsert) {
  if(input.recipientId) {
    const matches=await db.select({id:users.id}).from(users).where(sql`${users.accountState}='active'
      AND (${users.id}=${input.recipientId} OR lower(${users.email})=lower(${input.recipientId}))`).limit(2);
    // Unknown personal recipients stay inaccessible; never convert their body
    // to a management/global broadcast or infer identity from a display name.
    return matches.length===1?{...input,recipientId:matches[0].id}:input;
  }
  const metadata=(input.metadata ?? {}) as Record<string,any>;
  const target=typedTarget(metadata);
  let identity:string|null=null;
  if(target?.kind==="task") {
    const [row]=await db.select({assignee:tasks.canonicalAssignee}).from(tasks).where(eq(tasks.id,target.id));
    identity=row?.assignee ?? null;
  } else if(target?.kind==="contact") {
    const [row]=await db.select({assignee:contacts.assignedTo}).from(contacts).where(eq(contacts.id,target.id));
    identity=row?.assignee ?? null;
  } else if(target?.kind==="deal") {
    const [row]=await db.select({assignee:deals.owner}).from(deals).where(eq(deals.id,target.id));
    identity=row?.assignee ?? null;
  } else if(target?.kind==="ticket") {
    const [row]=await db.select({assignee:tickets.assignedTo}).from(tickets).where(eq(tickets.id,target.id));
    identity=row?.assignee ?? null;
  } else if(target?.kind==="rfi") {
    const [row]=await db.select({assignee:rfis.assignedTo}).from(rfis).where(eq(rfis.id,target.id));
    identity=row?.assignee ?? null;
  }
  if(identity) {
    const matches=await db.select({id:users.id}).from(users).where(sql`${users.accountState}='active'
      AND ${users.role} IN ('admin','manager','agent')
      AND (${users.id}=${identity} OR lower(${users.email})=lower(${identity}))`).limit(2);
    if(matches.length===1) return {...input,recipientId:matches[0].id};
  }
  const genuineBroadcast=metadata.broadcast===true && ["system_announcement","maintenance_notice"].includes(metadata.eventType);
  return {...input,metadata:{...metadata,audienceRoles:metadata.audienceRoles ??
    (genuineBroadcast?["admin","manager","agent"]:["admin","manager"])}};
}
export async function resolveActorNotification(userId:string,id:number) {
  const actor=await currentActor(userId);
  const [row]=await db.select({metadata:notifications.metadata,inboundRequestId:notifications.inboundRequestId}).from(notifications)
    .where(sql`${scope(actor)} AND ${notifications.id}=${id}`);
  return row?destination(row.metadata,{inboundRequestId:row.inboundRequestId,privileged:reviewerRole(actor.role)}):{state:"unavailable",url:null};
}
export async function readActorRfi(userId:string,id:number) {
  const actor=await currentActor(userId);
  const [row]=await db.select().from(rfis).where(sql`${rfis.id}=${id} AND ${resourceAllowed(actor,"rfi",sql`${id}`)}
    AND EXISTS(SELECT 1 FROM users u WHERE u.id=${actor.id} AND u.account_state='active'
      AND u.account_version=${actor.accountVersion} AND u.role IS NOT DISTINCT FROM ${actor.role})`);
  return row;
}
/** Complete retained collection using the same resource authority as exact
 * RFI/notification reads. Aliased outer IDs must remain correlated. */
export async function readActorRfis(userId:string,contactId?:number){
  const actor=await currentActor(userId);
  if(!["admin","manager","agent"].includes(actor.role??""))throw new Error("RFI collection authority unavailable");
  const visible=alias(rfis,"visible_rfi");
  const principal=alias(users,"rfi_reader");
  const rows=await db.select({actorId:principal.id,record:getTableColumns(visible)})
    .from(principal).leftJoin(visible,and(
      resourceAllowed(actor,"rfi",sql`${visible.id}`),
      contactId===undefined?undefined:eq(visible.contactId,contactId)))
    .where(sql`${principal.id}=${actor.id} AND ${principal.accountState}='active'
      AND ${principal.accountVersion}=${actor.accountVersion}
      AND ${principal.role} IS NOT DISTINCT FROM ${actor.role}`)
    .orderBy(desc(visible.createdAt),desc(visible.id));
  if(!rows.length)throw new Error("Current RFI read authority changed; reload required");
  return rows.flatMap(row=>row.record?.id?[row.record]:[]);
}
