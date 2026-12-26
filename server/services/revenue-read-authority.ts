import { industryName, industrySpellings } from "@shared/industries";
import { authorizeCommercialUseBatch } from "./commercial-resolution";
import {pipelineProcessingCtes} from "./pipeline-processing-population";
import { pool } from "../db";
import { projectResidualObservations } from "./residual-observation-projection";
import {createHash} from "node:crypto";
import { OPEN_SALES_LEAD_STAGES } from "@shared/schema";
import { computeRate, type RateMetric } from "@shared/metric-contract";
import { contactTargetVerticalSql, resolveContactTargetVertical } from "@shared/contact-vertical-taxonomy";
import { CLASSIFIER_VERSION } from "./cro03/sfp-vertical-classifier";
import { effectiveContactVerticalSql,effectiveContactVerticalStatusSql } from "@shared/effective-vertical";
import { syntheticQaIdentitySql } from "@shared/synthetic-qa-identity";
import { crmFactRevision } from "./crm-fact-freshness";
import { sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { taskReadPredicate } from "./task-read-authority";
import type { LastContactChoice, NextStepChoice } from "@shared/crm-list-filters";

export type RevenueUser = { role?: string; email?: string | null };
export type RevenueFilters = {
  limit: number; offset: number; search?: string; status?: string; emailHealth?: string;
  assignedTo?: string; archived?: boolean; recordClass?: string; sort?: string;
  churnRisk?: string; noOutreach?: string; blocked?: boolean; vertical?: string; tag?: string;
  contactedToday?: boolean; hasAssignee?: boolean; leadSource?: string; lifecycle?: string;
  stale?: boolean; recentlyUpdated?: boolean; neverContacted?: boolean; notContactedIn30?: boolean;
  noDeal?: boolean; createdThisWeek?: boolean; pipeline?: string;
  processingSignal?:"trending_down"|"no_activity";
  includeArchived?: boolean; groupContactId?: number; offerPath?: string;
  noFollowUp?:boolean; unassigned?:boolean; pastGoLive?:boolean; createdLast7Days?:boolean; wonLast30Days?:boolean;
  /** Follow-up window [from, to): ISO instants; the upper bound is exclusive. */
  followUpFrom?:string; followUpTo?:string;
  isParentAccount?:boolean;
  /** Contacts and Leads column filters: a staff user id or "none", and the choices in shared/crm-list-filters.ts. */
  owner?:string; nextStep?:NextStepChoice; lastContact?:LastContactChoice; leadStage?:string;
};

const privileged = (user: RevenueUser) => user.role === "admin" || user.role === "manager";

/** Complete, exact residual relationship projection. Reuses the contact/deal
 * population owners and the MID registry, not capped browser list samples.
 * Returns row identities for filtering without introducing a full-MID read. */
export async function readResidualGroupScope(user:RevenueUser,parentId?:number,filter:{search?:string;period?:string}={}) {
  const client=await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const parentValues:unknown[]=[];
    const parentPredicate=contactReadPredicate(user,{limit:100,offset:0,recordClass:"production",isParentAccount:true},parentValues,"c");
    const parents=await client.query(`SELECT c.id,c.company_name AS "companyName",c.first_name AS "firstName",
      c.last_name AS "lastName" FROM contacts c WHERE ${parentPredicate} ORDER BY c.id`,parentValues);
    if(parentId && !parents.rows.some(row=>row.id===parentId))
      throw new Error("RESIDUAL_GROUP_TARGET_UNAVAILABLE");
    let memberIds:number[]=[];
    let residualIds:number[]=[];
    if(parentId) {
      const values:unknown[]=[parentId];
      const contactPredicate=contactReadPredicate(user,{limit:100,offset:0,recordClass:"production"},values,"c");
      const members=await client.query(`SELECT c.id FROM contacts c WHERE
        (c.id=$1 OR c.parent_contact_id=$1) AND ${contactPredicate} ORDER BY c.id`,values.slice(0,values.length));
      memberIds=members.rows.map(row=>row.id);
      const dealPredicate=dealReadPredicate(user,{},values,"d");
      // Member MID registration is authoritative even when an old deal.mid is
      // absent. A deal-linked MID must retain the deal's independent scope.
      const residuals=await client.query(`SELECT DISTINCT r.id FROM merchant_residuals r
        JOIN merchant_mids mm ON mm.mid=r.merchant_mid JOIN contacts c ON c.id=mm.contact_id
        LEFT JOIN deals d ON d.id=mm.deal_id
        LEFT JOIN residual_imports ri ON ri.id=r.import_id
        WHERE (c.id=$1 OR c.parent_contact_id=$1) AND ${contactPredicate} AND ri.status IS DISTINCT FROM 'replaced'
          AND (mm.deal_id IS NULL OR (${dealPredicate})) ORDER BY r.id`,values);
      residualIds=residuals.rows.map(row=>row.id);
    }
    const observationValues:unknown[]=parentId?[parentId]:[];
    const observationContactPredicate=contactReadPredicate(user,{limit:100,offset:0,recordClass:"production"},observationValues,"c");
    const observationDealPredicate=dealReadPredicate(user,{},observationValues,"d");
    const capturedDealPredicate=dealReadPredicate(user,{},observationValues,"od");
    const observations=await client.query(`SELECT r.*,mm.id AS registered_mid_id,
      mm.deal_id AS registered_mid_deal_id,c.id AS member_contact_id,
      COALESCE(c.company_name,concat_ws(' ',c.first_name,c.last_name)) AS member_label,
      concat_ws(' ',a.first_name,a.last_name) AS agent_label,
      ri.status AS confirmed_import_status,ri.currency AS import_currency,od.id AS authorized_observation_deal_id,
      od.partner_org_id AS observation_partner_org_id,
      po.id AS partner_org_id,po.name AS partner_org_name,po.slug AS partner_org_slug
      FROM merchant_residuals r JOIN merchant_mids mm ON mm.mid=r.merchant_mid
      JOIN contacts c ON c.id=mm.contact_id LEFT JOIN deals d ON d.id=mm.deal_id
      LEFT JOIN agents a ON a.id=r.agent_id
      LEFT JOIN residual_imports ri ON ri.id=r.import_id
      LEFT JOIN deals od ON od.id=r.deal_id AND (${capturedDealPredicate})
      LEFT JOIN partner_organizations po ON po.id=od.partner_org_id
      WHERE ${parentId?"(c.id=$1 OR c.parent_contact_id=$1) AND ":""} ${observationContactPredicate}
        AND ri.status IS DISTINCT FROM 'replaced'
        AND (mm.deal_id IS NULL OR (${observationDealPredicate}))
      ORDER BY r.month DESC,r.id DESC`,observationValues);
    const projection=projectResidualObservations(observations.rows,filter);
    const timestamp=await client.query("SELECT CURRENT_TIMESTAMP::text AS as_of");
    await client.query("COMMIT");
    const snapshotIdentity=createHash("sha256").update(JSON.stringify({
      asOf:timestamp.rows[0].as_of,parentId:parentId??null,filter,observations:projection.rows,payees:projection.payees,partners:projection.partners,
    })).digest("hex");
    return {snapshotIdentity,parents:parents.rows,memberIds,residualIds,parentId:parentId??null,observations:projection.rows,
      observationSummary:projection.summary,observationSeries:projection.series,observationPayees:projection.payees,
      observationPartners:projection.partners,
      completeness:"complete_exact_relationship" as const,source:"contacts/merchant_mids/merchant_residuals",
      asOf:timestamp.rows[0].as_of,scope:privileged(user) ? "all" : "owned"};
  } catch(error) {await client.query("ROLLBACK");throw error;}
  finally {client.release();}
}
/** Drizzle consumer adapter for the existing parameterized reader predicate.
 * No second scope SQL. Each parameter is rebound, never interpolated as text. */
export function revenuePredicateSql(user:RevenueUser, domain:"contact"|"deal", filters:Partial<RevenueFilters>={}):SQL {
  const values:unknown[]=[];
  const text=domain==="contact"
    ? contactReadPredicate(user,{limit:50,offset:0,...filters},values,"contacts")
    : dealReadPredicate(user,filters,values,"deals");
  const chunks:SQL[]=[];
  let position=0;
  for(const match of text.matchAll(/\$(\d+)/g)) {
    chunks.push(sql.raw(text.slice(position,match.index)));
    chunks.push(sql`${values[Number(match[1])-1]}`);
    position=match.index!+match[0].length;
  }
  chunks.push(sql.raw(text.slice(position)));
  return sql.join(chunks,sql``);
}
export type UncountedLineReason = "not_registered" | "no_account" | "no_contact" | "no_deal" | "hidden_record";
/** Confirmed statement lines that Revenue (readResidualGroupScope, for a manager) leaves out, and why. */
export async function readUncountedLines(executor: { execute(query: SQL): Promise<{ rows: any[] }> }, importId?: number): Promise<Array<{
  id: number; month: string; mid: string | null; merchantName: string | null; revenue: string | null; currency: string | null; reason: UncountedLineReason }>> {
  const manager: RevenueUser = { role: "manager" };
  const { rows } = await executor.execute(sql`
    SELECT r.id, r.month, r.merchant_mid AS mid, r.merchant_name AS "merchantName", r.revenue::text AS revenue,
      (SELECT ri.currency FROM residual_imports ri WHERE ri.id = r.import_id) AS currency,
      CASE WHEN nullif(trim(r.merchant_mid), '') IS NULL THEN 'no_account'
        WHEN EXISTS (SELECT 1 FROM merchant_mids m WHERE m.mid = r.merchant_mid) THEN 'hidden_record'
        WHEN r.deal_id IS NULL THEN 'no_deal'
        WHEN (SELECT d.contact_id FROM deals d WHERE d.id = r.deal_id) IS NULL THEN 'no_contact'
        ELSE 'not_registered' END AS reason
    FROM merchant_residuals r
    WHERE ${importId === undefined ? sql`true` : sql`r.import_id = ${importId}`}
      AND NOT EXISTS (SELECT 1 FROM residual_imports ri WHERE ri.id = r.import_id AND ri.status = 'replaced') AND NOT EXISTS (
      SELECT 1 FROM merchant_mids m JOIN contacts ON contacts.id = m.contact_id LEFT JOIN deals ON deals.id = m.deal_id
      WHERE m.mid = r.merchant_mid AND ${revenuePredicateSql(manager, "contact", { recordClass: "production" })}
        AND (m.deal_id IS NULL OR (${revenuePredicateSql(manager, "deal")})))
    ORDER BY r.month DESC, r.id`);
  return rows as any;
}

let observing = false;
/**
 * Records the shadow reporting decision for records a list showed. It never changes what the list returns, so
 * nobody waits for it, and one run at a time is enough: the CRO02_OBSERVATION job covers every record every 2 hours.
 */
function observeRevenueSubjects(user: RevenueUser, subjects: Array<{ subjectType: "contact" | "deal"; subjectId: number }>): void {
  if (observing || !subjects.length) return;
  observing = true;
  void authorizeCommercialUseBatch({
    subjects, effect: "commercial_reporting",
    observationScope: privileged(user) ? "all" : "owned",
    maxSubjects: subjects.length, concurrency: 2,
  }).catch((error) => {
    console.error("[CRO02_REVENUE_OBSERVATION_FAILED]", {
      count: subjects.length,
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
  }).finally(() => { observing = false; });
}

/** SQL ownership is deliberately expressed at every canonical read boundary. */
export function contactScope(user: RevenueUser, alias = "c", values: unknown[] = []): string {
  if (privileged(user)) return "TRUE";
  if (user.role !== "agent" || !user.email?.trim()) return "FALSE";
  values.push(user.email);
  return `LOWER(BTRIM(${alias}.assigned_to)) = LOWER(BTRIM($${values.length}::text))`;
}

function addContactFilters(filters: RevenueFilters, values: unknown[], alias = "c"): string[] {
  const where = [`${alias}.archived_at IS ${filters.archived ? "NOT " : ""}NULL`];
  if (filters.search) {
    values.push(`%${filters.search.trim()}%`);
    const p = `$${values.length}`;
    // Retain the existing CSV's digits-only phone search in the shared boundary,
    // so rows, facets and exports describe the same selected population.
    const digits = filters.search.replace(/\D/g, "");
    let phone = "";
    if (digits.length >= 7) {
      values.push(`%${digits}%`);
      phone = ` OR regexp_replace(COALESCE(${alias}.phone,''),'[^0-9]','','g') LIKE $${values.length}`;
    }
    where.push(`(coalesce(${alias}.first_name,'') || ' ' || coalesce(${alias}.last_name,'') ILIKE ${p}
      OR coalesce(${alias}.email,'') ILIKE ${p} OR coalesce(${alias}.company_name,'') ILIKE ${p}${phone})`);
  }
  if (filters.status) { values.push(filters.status); where.push(`${alias}.status = $${values.length}`); }
  if (filters.emailHealth) { values.push(filters.emailHealth); where.push(`${alias}.email_status = $${values.length}`); }
  if (filters.assignedTo) { values.push(filters.assignedTo); where.push(`LOWER(BTRIM(${alias}.assigned_to)) = LOWER(BTRIM($${values.length}::text))`); }
  if (filters.recordClass) { values.push(filters.recordClass); where.push(`${alias}.record_class = $${values.length}`); }
  if (filters.recordClass === "production") where.push(`NOT ${syntheticQaIdentitySql(alias)}`);
  if (filters.churnRisk === "high") where.push(`${alias}.churn_risk_tier IN ('High', 'Critical')`);
  if (filters.noOutreach === "24h") where.push(`${alias}.created_at >= CURRENT_TIMESTAMP - INTERVAL '24 hours' AND ${alias}.last_contacted_at IS NULL`);
  if (filters.blocked) where.push(`(${alias}.do_not_contact = TRUE OR ${alias}.email_status IN ('bounced','invalid','opted_out','unsafe'))`);
  if (filters.vertical) {
    const target = resolveContactTargetVertical(filters.vertical);
    const saved = `LOWER(BTRIM(COALESCE(${alias}.vertical,'')))`;
    values.push(target ?? industrySpellings(filters.vertical));
    where.push(target ? `${effectiveContactVerticalSql(alias)} = $${values.length}` : `${saved} = ANY($${values.length}::text[])`);
    // Cleaning and construction share one outreach group, so the saved label tells them apart.
    const industry = industryName(filters.vertical);
    if (industry === "Cleaning Services" || industry === "Construction") {
      values.push(industrySpellings("Cleaning Services"));
      where.push(`${industry === "Construction" ? "NOT " : ""}(${saved} = ANY($${values.length}::text[]))`);
    }
  }
  if (filters.tag) { values.push(filters.tag); where.push(`$${values.length} = ANY(COALESCE(${alias}.tags, ARRAY[]::text[]))`); }
  if (filters.contactedToday) where.push(`${alias}.last_contacted_at >= CURRENT_DATE AND ${alias}.last_contacted_at < CURRENT_DATE + INTERVAL '1 day'`);
  if (filters.hasAssignee) where.push(`${alias}.assigned_to IS NOT NULL`);
  if(filters.isParentAccount)where.push(`${alias}.is_parent_account=TRUE`);
  if (filters.leadSource) { values.push(filters.leadSource); where.push(`${alias}.lead_source = $${values.length}`); }
  if (filters.lifecycle) { values.push(filters.lifecycle); where.push(`${alias}.lifecycle_state = $${values.length}`); }
  if (filters.stale) where.push(`COALESCE(${alias}.last_contacted_at, ${alias}.updated_at, ${alias}.created_at, to_timestamp(0)) < CURRENT_TIMESTAMP - INTERVAL '30 days'`);
  if (filters.recentlyUpdated) where.push(`${alias}.updated_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'`);
  if (filters.neverContacted) where.push(`${alias}.last_contacted_at IS NULL`);
  if (filters.notContactedIn30) where.push(`(${alias}.last_contacted_at IS NULL OR ${alias}.last_contacted_at < CURRENT_TIMESTAMP - INTERVAL '30 days')`);
  if (filters.noDeal) where.push(`NOT EXISTS (SELECT 1 FROM deals no_deal WHERE no_deal.contact_id = ${alias}.id AND no_deal.archived_at IS NULL)`);
  if (filters.createdThisWeek) where.push(`${alias}.created_at >= CURRENT_TIMESTAMP - INTERVAL '7 days'`);
  if (filters.lastContact) where.push(lastContactWhere[filters.lastContact](`${alias}.last_contacted_at`));
  return where;
}

const dialect = new PgDialect();
/** Adds a Drizzle fragment to a text query, moving its parameters after the ones already there. */
function rebind(fragment: SQL, values: unknown[]): string {
  const query = dialect.sqlToQuery(fragment), start = values.length;
  values.push(...query.params);
  return query.sql.replace(/\$(\d+)/g, (_match, index: string) => `$${start + Number(index)}`);
}

/** One row per contact with a next step, chosen as the list shows it: the earliest dated follow-up on an open
 * deal, else the first open task. One set for the whole list, never one read per contact. */
function nextStepRows(user: RevenueUser, values: unknown[]): string {
  const deals = rebind(sql`SELECT DISTINCT ON (deals.contact_id) deals.contact_id,deals.next_follow_up AS due FROM deals
    WHERE deals.contact_id IS NOT NULL AND deals.next_follow_up IS NOT NULL AND deals.stage NOT IN ('Closed Won','Closed Lost') AND ${revenuePredicateSql(user, "deal")}
    ORDER BY deals.contact_id,deals.next_follow_up,deals.id`, values);
  const tasks = rebind(sql`SELECT DISTINCT ON (tasks.contact_id) tasks.contact_id,tasks.due_date AS due FROM tasks
    WHERE tasks.contact_id IS NOT NULL AND ${taskReadPredicate({ actor: user, asOf: new Date(), timezone: "UTC", states: ["open", "in_progress"] })}
    ORDER BY tasks.contact_id,tasks.due_date ASC NULLS LAST,tasks.id`, values);
  return `SELECT coalesce(f.contact_id,t.contact_id) AS contact_id,CASE WHEN f.contact_id IS NULL THEN t.due ELSE f.due END AS due FROM (${deals}) f FULL JOIN (${tasks}) t ON t.contact_id=f.contact_id`;
}
const utcNow = "(CURRENT_TIMESTAMP AT TIME ZONE 'UTC')";
function nextStepWhere(user: RevenueUser, choice: NextStepChoice | undefined, values: unknown[], alias: string): string[] {
  if (!choice) return [];
  const steps = `(SELECT step.contact_id FROM (${nextStepRows(user, values)}) step`;
  if (choice === "none") return [`${alias}.id NOT IN ${steps})`];
  const due = { any: "", overdue: ` WHERE step.due < ${utcNow}`, week: ` WHERE step.due >= ${utcNow} AND step.due < ${utcNow} + INTERVAL '7 days'` }[choice];
  return [`${alias}.id IN ${steps}${due})`];
}
const lastContactWhere: Record<LastContactChoice, (column: string) => string> = {
  d7: (column) => `${column} >= CURRENT_TIMESTAMP - INTERVAL '7 days'`, d30: (column) => `${column} >= CURRENT_TIMESTAMP - INTERVAL '30 days'`,
  not30: (column) => `(${column} IS NULL OR ${column} < CURRENT_TIMESTAMP - INTERVAL '30 days')`, not90: (column) => `(${column} IS NULL OR ${column} < CURRENT_TIMESTAMP - INTERVAL '90 days')`,
  never: (column) => `${column} IS NULL`,
};
/** An owner is named by staff id, so no email travels in an address. It only narrows: the caller's own scope is always added too. */
function ownerWhere(owner: string | undefined, values: unknown[], column: string): string[] {
  if (!owner) return [];
  if (owner === "none") return [`NULLIF(BTRIM(${column}),'') IS NULL`];
  values.push(owner);
  return [`LOWER(BTRIM(${column})) = (SELECT LOWER(BTRIM(u.email)) FROM users u WHERE u.id = $${values.length})`];
}

/** Shared parameterized population boundary for list/facet/scalar readers.
 * Caller-owned parameter arrays let aggregates pin their date windows too.
 */
export function contactReadPredicate(user: RevenueUser, filters: RevenueFilters, values: unknown[], alias = "c"): string {
  return [...addContactFilters(filters, values, alias), ...ownerWhere(filters.owner, values, `${alias}.assigned_to`), ...nextStepWhere(user, filters.nextStep, values, alias), contactScope(user, alias, values)].join(" AND ");
}

/** Same production/nonarchived/owned-or-unassigned population as the deal list. */
export function dealReadPredicate(user: RevenueUser, filters: Pick<RevenueFilters, "pipeline"|"includeArchived"|"assignedTo"|"vertical"|"groupContactId"|"offerPath"|"noFollowUp"|"unassigned"|"pastGoLive"|"createdLast7Days"|"wonLast30Days"|"followUpFrom"|"followUpTo">, values: unknown[], alias = "d"): string {
  const where = [`${alias}.record_class='production'`];
  // The same narrow legacy QA signature the People list applies, so a deal and its contact are never counted
  // under different class rules. It is not a name heuristic: three independent fixture markers are required.
  where.push(`NOT EXISTS (SELECT 1 FROM contacts ${alias}_qa WHERE ${alias}_qa.id=${alias}.contact_id AND (${alias}_qa.record_class<>'production' OR ${alias}_qa.archived_at IS NOT NULL OR ${syntheticQaIdentitySql(`${alias}_qa`)}))`);
  if(!filters.includeArchived)where.push(`${alias}.archived_at IS NULL`);
  if (filters.pipeline) {
    values.push(filters.pipeline);
    where.push(`${alias}.pipeline=$${values.length}`);
  }
  if (!privileged(user)) {
    values.push(user.email ?? "");
    where.push(user.role==="agent" && user.email?.trim() ? `LOWER(BTRIM(${alias}.owner))=LOWER(BTRIM($${values.length}::text))` : `FALSE AND $${values.length}::text IS NULL`);
  }
  if(filters.assignedTo) {
    values.push(filters.assignedTo);
    where.push(`LOWER(trim(${alias}.owner))=LOWER(trim($${values.length}))`);
  }
  if(filters.offerPath) {
    values.push(filters.offerPath);
    where.push(`${alias}.offer_path=$${values.length}`);
  }
  if(filters.noFollowUp)where.push(`${alias}.next_follow_up IS NULL`);
  if(filters.followUpFrom) { values.push(filters.followUpFrom); where.push(`${alias}.next_follow_up >= $${values.length}::timestamptz`); }
  if(filters.followUpTo) { values.push(filters.followUpTo); where.push(`${alias}.next_follow_up < $${values.length}::timestamptz`); }
  if(filters.unassigned)where.push(`nullif(trim(${alias}.owner),'') IS NULL`);
  // Same population as the Today "New leads in the last 7 days" figure (/api/kpi/summary newLeads7d).
  if(filters.wonLast30Days)where.push(`${alias}.stage='Closed Won' AND ${alias}.closed_at >= NOW() - INTERVAL '30 days'`);
  if(filters.createdLast7Days)where.push(`${alias}.created_at >= NOW() - INTERVAL '7 days'`);
  if(filters.pastGoLive)where.push(`${alias}.expected_go_live_date < CURRENT_TIMESTAMP AND LOWER(COALESCE(${alias}.boarding_status,'')) NOT IN ('live','approved')`);
  if(filters.vertical) {
    values.push(filters.vertical);
    const parameter=`$${values.length}`;
    where.push(`(${alias}.vertical=${parameter} OR EXISTS(
      SELECT 1 FROM contacts vertical_contact WHERE vertical_contact.id=${alias}.contact_id AND vertical_contact.vertical=${parameter}))`);
  }
  if(filters.groupContactId) {
    values.push(filters.groupContactId);
    const parameter=`$${values.length}`;
    // Reuse the contact authority; group membership does not grant access to
    // a foreign contact or widen the deal-owner predicate above.
    const contactPredicate=contactReadPredicate(user,{limit:50,offset:0},values,"group_contact");
    where.push(`EXISTS(SELECT 1 FROM contacts group_contact WHERE group_contact.id=${alias}.contact_id
      AND (group_contact.id=${parameter} OR group_contact.parent_contact_id=${parameter}) AND ${contactPredicate})`);
  }
  return where.join(" AND ");
}

// Saved sort keys cross a trust boundary. Only fixed SQL expressions enter ORDER BY.
export function savedPeopleOrder(sort: string): string | undefined {
  if (sort.length > 100) return;
  const fields: Record<string,string> = {
    // The words in the Name column: the person, else the company, else the email.
    name: "lower(coalesce(NULLIF(trim(concat_ws(' ', c.first_name, c.last_name)), ''), NULLIF(trim(c.company_name), ''), c.email))",
    company: "NULLIF(lower(c.company_name), '')", email: "NULLIF(lower(c.email), '')",
    phone: "NULLIF(c.phone, '')", vertical: effectiveContactVerticalSql("c"),
    status: "c.status", lastActivity: "c.updated_at", lastContacted: "c.last_contacted_at",
    owner: "lower(owner_name.name)", nextStep: "next_step.due", created: "c.created_at",
    lifecycle: "c.lifecycle_state", score: "c.lead_score", source: "NULLIF(lower(c.lead_source), '')",
  };
  return orderedPage(sort.startsWith("saved:") ? sort.slice(6) : sort,fields,"c.id");
}
const staffNames = `SELECT lower(trim(u.email)) AS email,CASE WHEN count(*)=1 THEN max(coalesce(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),''),u.email)) END AS name FROM users u WHERE u.email IS NOT NULL GROUP BY 1`;
/** Only the joins an order names; a list in its usual order reads neither. */
function orderJoins(user: RevenueUser, order: string, values: unknown[], owner: string): string {
  return (order.includes("owner_name.") ? ` LEFT JOIN (${staffNames}) owner_name ON owner_name.email=lower(trim(${owner}))` : "")
    + (order.includes("next_step.") ? ` LEFT JOIN (${nextStepRows(user, values)}) next_step ON next_step.contact_id=c.id` : "");
}

/** Column sorts for Leads. The stage follows the pipeline, not the alphabet. */
export function leadOrder(sort: string): string | undefined {
  return orderedPage(sort, {
    name: "lower(coalesce(NULLIF(trim(concat_ws(' ', c.first_name, c.last_name)), ''), NULLIF(trim(c.company_name), ''), c.email))",
    phone: "NULLIF(c.phone, '')", email: "NULLIF(lower(c.email), '')", stage: "array_position($1::text[], primary_deal.stage)",
    owner: "lower(owner_name.name)", nextStep: "next_step.due", lastContacted: "c.last_contacted_at", updated: "primary_deal.updated_at",
  }, "c.id");
}

export function savedPipelineOrder(specification:string):string|undefined {
  // d.total_volume is text. Treat malformed or empty amounts as missing.
  return orderedPage(specification,{
    name:"lower(coalesce(nullif(trim(c.company_name),''),nullif(trim(concat_ws(' ',c.first_name,c.last_name)),''),nullif(trim(c.email),''),nullif(trim(c.phone),''),nullif(trim(d.name),''),'Unnamed contact'))",
    stage:"lower(d.stage)",owner:"nullif(lower(trim(d.owner)),'')",
    volume:"CASE WHEN trim(d.total_volume) ~ '^[+-]?[0-9]{1,30}([.][0-9]{1,16})?$' THEN trim(d.total_volume)::numeric END",
    nextFollowUp:"d.next_follow_up",updatedAt:"d.updated_at",
  },"d.id");
}

function orderedPage(order:string,fields:Record<string,string>,tieBreaker:string):string|undefined {
  if(order.length>100)return;
  const specs=order.split(",");
  if (specs.length > 3) return;
  const parts: string[] = [];
  for (const spec of specs) {
    const match = /^([a-zA-Z]+)\.(asc|desc)$/.exec(spec);
    if (!match || !Object.hasOwn(fields,match[1])) return;
    parts.push(fields[match[1]] + (match[2] === "desc" ? " DESC" : " ASC") + " NULLS LAST");
  }
  return [...parts,tieBreaker+" ASC"].join(", ");
}

function orderForPeople(sort?: string): string {
  const saved = sort && savedPeopleOrder(sort);
  if (saved) return saved;
  switch (sort) {
    case "name":
    case "alpha": return "last_name ASC NULLS LAST, first_name ASC NULLS LAST, id ASC";
    case "createdAtAsc": return "created_at ASC NULLS LAST, id ASC";
    case "updatedAt": return "updated_at DESC NULLS LAST, id DESC";
    case "leadScore":
    case "score_desc": return "lead_score DESC NULLS LAST, id DESC";
    case "activity_desc": return "last_contacted_at DESC NULLS LAST, id DESC";
    case "activity_asc": return "last_contacted_at ASC NULLS LAST, id ASC";
    default: return "created_at DESC NULLS LAST, id DESC";
  }
}

function camelize(value: unknown): any {
  if (Array.isArray(value)) return value.map(camelize);
  if (!value || typeof value !== "object" || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [
    key.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase()),
    camelize(item),
  ]));
}

// ---------------------------------------------------------------------------
// Facet cache — correct key + single-flight deduplication.
//
// Cache key: derived from the FULL normalized filter object + user scope, so
// boolean predicates that appear as hardcoded SQL (stale, neverContacted,
// blocked, noDeal, etc.) cannot collide with each other.
//
// Single-flight: if an identical facet request is already in-flight we attach
// to its Promise rather than launching a second DB query. Only successful
// completed results are stored; in-flight entries are removed on settle.
//
// Size is bounded at 200 completed entries (evict all expired, then oldest
// half if still over limit).  TTL: 30 seconds.
// ---------------------------------------------------------------------------
interface FacetCacheEntry { value: FacetResult; expiresAt: number }
type FacetResult = { total: number; byRecordClass: Record<string, number>; byEmailHealth: Record<string, number>; asOf: string;
  stageDistribution?:Record<string,number> };

const _facetCache  = new Map<string, FacetCacheEntry>();
const _facetFlight = new Map<string, Promise<FacetResult>>();   // in-flight single-flight
const FACET_CACHE_TTL_MS  = 30_000;
const FACET_CACHE_MAX     = 200;

function _facetCacheKey(user: RevenueUser, filters: RevenueFilters, factRevision:string): string {
  // Include every field that influences the WHERE predicate, plus role scope.
  const scope = privileged(user) ? "all" : (user.email ?? "anon");
  const key = {
    factRevision,
    scope,
    search: filters.search ?? null,
    status: filters.status ?? null,
    emailHealth: filters.emailHealth ?? null,
    assignedTo: filters.assignedTo ?? null,
    recordClass: filters.recordClass ?? null,
    archived: filters.archived ?? false,
    churnRisk: filters.churnRisk ?? null,
    noOutreach: filters.noOutreach ?? null,
    blocked: filters.blocked ?? false,
    vertical: filters.vertical ?? null,
    tag: filters.tag ?? null,
    contactedToday: filters.contactedToday ?? false,
    hasAssignee: filters.hasAssignee ?? false,
    isParentAccount:filters.isParentAccount??false,
    leadSource: filters.leadSource ?? null,
    lifecycle: filters.lifecycle ?? null,
    stale: filters.stale ?? false,
    recentlyUpdated: filters.recentlyUpdated ?? false,
    neverContacted: filters.neverContacted ?? false,
    notContactedIn30: filters.notContactedIn30 ?? false,
    noDeal: filters.noDeal ?? false,
    createdThisWeek: filters.createdThisWeek ?? false,
    pipeline: filters.pipeline ?? null,
    owner: filters.owner ?? null, nextStep: filters.nextStep ?? null, lastContact: filters.lastContact ?? null, leadStage: filters.leadStage ?? null,
  };
  return `facets:v2:${JSON.stringify(key)}`;
}

function _getCachedFacet(key: string): FacetResult | null {
  const entry = _facetCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) { _facetCache.delete(key); return null; }
  return entry.value;
}

function _setCachedFacet(key: string, value: FacetResult): void {
  if (_facetCache.size >= FACET_CACHE_MAX) {
    const now = Date.now();
    for (const [k, v] of _facetCache) { if (now > v.expiresAt) _facetCache.delete(k); }
    if (_facetCache.size >= FACET_CACHE_MAX) {
      // Evict oldest half by insertion order.
      const deleteCount = Math.ceil(_facetCache.size / 2);
      let n = 0;
      for (const k of _facetCache.keys()) { _facetCache.delete(k); if (++n >= deleteCount) break; }
    }
  }
  _facetCache.set(key, { value, expiresAt: Date.now() + FACET_CACHE_TTL_MS });
}

/**
 * Rows-first contact list reader.
 *
 * Returns the paginated contact rows immediately WITHOUT waiting for
 * totals or facets.  Facets are available via readPeopleFacets() which
 * has its own cache + single-flight deduplication so a cold stampede of
 * 20 concurrent requests executes exactly one DB query.
 *
 * The data query uses SELECT c.* with ORDER BY + LIMIT/OFFSET applied
 * directly (no MATERIALIZED CTE, no window function over the full result
 * set).
 */
/** Exact count of the same population readPeople lists (same filters and ownership predicate, including the owned-deal branch). */
export async function readContactPopulationCount(user: RevenueUser, filters: Partial<RevenueFilters> = {}): Promise<number> {
  const values: unknown[] = [];
  const predicate = contactReadPredicate(user, { limit: 1, offset: 0, ...filters }, values);
  const result = await pool.query(`SELECT COUNT(*)::int AS n FROM contacts c WHERE ${predicate}`, values);
  return Number(result.rows[0]?.n ?? 0);
}

export type LifecycleDistributionRead = {
  distribution: Record<string, number>;
  total: number;
  /** Fixed population definition so the UI and audits can state what was counted. */
  population: "production_non_archived_people_scope";
  sampledAt: string;
};

/**
 * Contacts per lifecycle state over exactly the population readPeople lists and
 * readContactPopulationCount counts for the same actor (production, non-archived,
 * synthetic-QA excluded, role/ownership predicate). Null lifecycle is reported as "unknown".
 * Runs in one READ ONLY transaction so the distribution and total share a snapshot.
 * Throws on any failure; callers must surface unavailable, never zero.
 */
export async function readLifecycleDistribution(
  user: RevenueUser,
  options: { statementTimeoutMs?: number; filters?: Partial<RevenueFilters> } = {},
): Promise<LifecycleDistributionRead> {
  const values: unknown[] = [];
  const predicate = contactReadPredicate(
    user,
    { limit: 1, offset: 0, ...(options.filters ?? {}), recordClass: "production" },
    values,
  );
  const timeout = Math.max(100, Math.min(Math.trunc(options.statementTimeoutMs ?? 2500), 30_000));
  const client = await pool.connect();
  try {
    await client.query("BEGIN READ ONLY");
    await client.query(`SET LOCAL statement_timeout = '${timeout}ms'`);
    const result = await client.query<{ lifecycle_state: string | null; cnt: string }>(
      `SELECT c.lifecycle_state, COUNT(*)::text AS cnt
         FROM contacts c
        WHERE ${predicate}
        GROUP BY c.lifecycle_state
        ORDER BY COUNT(*) DESC, c.lifecycle_state NULLS LAST`,
      values,
    );
    const distribution: Record<string, number> = {};
    let total = 0;
    for (const row of result.rows) {
      const key = row.lifecycle_state ?? "unknown";
      const count = Number(row.cnt);
      if (!Number.isSafeInteger(count) || count < 0) throw new Error("lifecycle_count_out_of_range");
      distribution[key] = (distribution[key] ?? 0) + count;
      total += count;
    }
    await client.query("COMMIT");
    return {
      distribution,
      total,
      population: "production_non_archived_people_scope",
      sampledAt: new Date().toISOString(),
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function readPeople(user: RevenueUser, filters: RevenueFilters) {
  const values: unknown[] = [];
  const predicate = contactReadPredicate(user, filters, values);
  const order = orderForPeople(filters.sort), joins = orderJoins(user, order, values, "c.assigned_to");

  const limitIdx  = values.length + 1;
  const offsetIdx = values.length + 2;
  const dataValues = [...values, filters.limit, filters.offset];

  // Fast index scan — connection auto-released after this single query.
  const dataResult = await pool.query(
    `SELECT c.*,(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'')) END FROM users u WHERE lower(trim(u.email))=lower(trim(c.assigned_to))) AS assigned_to_name,
      (SELECT max(e.created_at) AT TIME ZONE 'UTC' FROM communication_events e WHERE e.contact_id=c.id AND (e.direction='inbound' OR (e.direction='outbound' AND e.status IN ('sent','delivered','opened','clicked','replied','answered','completed')))) AS last_communication_at,c.vertical AS raw_vertical,${effectiveContactVerticalSql("c")} AS vertical,
      ${effectiveContactVerticalSql("c")} AS effective_vertical_id,
      ${effectiveContactVerticalStatusSql("c")} AS effective_vertical_status FROM contacts c${joins} WHERE ${predicate}
     ORDER BY ${order}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    dataValues,
  );
  const data = dataResult.rows.map(camelize);

  // CRO02 observation is handled by the scheduled BullMQ CRO02_OBSERVATION job (every 2h).
  // Never observe inline in a list read: it runs one set of queries per record,
  // saturating the pool on every contacts page load.

  return {
    data,
    limit:   filters.limit,
    offset:  filters.offset,
    filters: { ...filters, recordClass: filters.recordClass ?? "all" },
    scope:   privileged(user) ? "all" : "owned",
  };
}

/**
 * Facet/count reader — runs separately from the rows query.
 *
 * Guarantees:
 *  • Cache key covers EVERY filter boolean so different predicates cannot
 *    share a cached result.
 *  • Single-flight: concurrent cold requests for the same key attach to
 *    the same in-flight Promise; exactly one DB query runs.
 *  • Only successfully completed results are cached.
 *  • Cache is bounded (FACET_CACHE_MAX entries, 30-second TTL).
 *  • A DB failure rejects the caller's promise cleanly; it is never
 *    reported as an authoritative zero.
 */
export async function readPeopleFacets(user: RevenueUser, filters: RevenueFilters): Promise<FacetResult> {
  const cacheKey = _facetCacheKey(user, filters, await crmFactRevision());

  // 1. Warm cache hit — no DB call.
  const cached = _getCachedFacet(cacheKey);
  if (cached) return cached;

  // 2. In-flight single-flight — attach to an existing Promise.
  const existing = _facetFlight.get(cacheKey);
  if (existing) return existing;

  // 3. Cold — build predicate, launch exactly one DB query.
  const values: unknown[] = [];
  const predicate = contactReadPredicate(user, filters, values);

  const promise: Promise<FacetResult> = pool.query(
    `SELECT
       COALESCE(jsonb_object_agg(record_class, cnt) FILTER (WHERE grouping_id = 1), '{}'::jsonb) AS by_record_class,
       COALESCE(jsonb_object_agg(email_status,  cnt) FILTER (WHERE grouping_id = 2), '{}'::jsonb) AS by_email_health,
       COALESCE(SUM(cnt) FILTER (WHERE grouping_id = 3), 0)::int AS total,
       CURRENT_TIMESTAMP AS as_of
     FROM (
       SELECT record_class, email_status, COUNT(*) AS cnt,
              GROUPING(record_class, email_status) AS grouping_id
       FROM contacts c WHERE ${predicate}
       GROUP BY GROUPING SETS ((record_class),(email_status),())
     ) sub`,
    values,
  ).then((result) => {
    const row = result.rows[0] ?? {};
    const facetResult: FacetResult = {
      total:         Number(row.total  ?? 0),
      byRecordClass: (row.by_record_class  as Record<string, number>) ?? {},
      byEmailHealth: (row.by_email_health  as Record<string, number>) ?? {},
      asOf:          row.as_of ? new Date(row.as_of as string | Date).toISOString() : new Date().toISOString(),
    };
    _setCachedFacet(cacheKey, facetResult);
    return facetResult;
  }).finally(() => {
    _facetFlight.delete(cacheKey);
  });

  _facetFlight.set(cacheKey, promise);
  return promise;
}

/** The owner a lead shows: the deal's, else the contact's. */
const LEAD_OWNER = "coalesce(nullif(trim(primary_deal.owner), ''), c.assigned_to)";
/**
 * Revenue Leads reader (contacts with an open sales deal).
 *
 * Single connection, READ ONLY REPEATABLE READ. Data query uses a LATERAL join
 * with ORDER BY + LIMIT applied directly (no MATERIALIZED CTE). Count query
 * runs the same predicate without fetching full row data.
 */
export async function readRevenueLeads(user: RevenueUser, filters: RevenueFilters) {
  const values: unknown[] = [OPEN_SALES_LEAD_STAGES];
  const stages = `$1::text[]`;
  const where = addContactFilters({ ...filters, archived: false, recordClass: "production" }, values);
  where.push(contactScope(user, "c", values));
  where.push(`EXISTS (SELECT 1 FROM deals qualifying_deal WHERE qualifying_deal.contact_id = c.id
    AND qualifying_deal.archived_at IS NULL AND qualifying_deal.record_class = 'production'
    AND qualifying_deal.pipeline = 'sales' AND qualifying_deal.stage = ANY(${stages}))`);
  where.push(...nextStepWhere(user, filters.nextStep, values, "c"));
  // These two read the deal the row shows, so the count joins that same deal.
  const dealWhere = ownerWhere(filters.owner, values, LEAD_OWNER);
  if (filters.leadStage) { values.push(filters.leadStage); dealWhere.push(`primary_deal.stage = $${values.length}`); }
  const predicate = [...where, ...dealWhere].join(" AND ");
  const primaryDeal = `JOIN LATERAL (
       SELECT d.* FROM deals d
       WHERE d.contact_id = c.id AND d.archived_at IS NULL
         AND d.record_class = 'production' AND d.pipeline = 'sales'
         AND d.stage = ANY(${stages})
       ORDER BY d.updated_at DESC NULLS LAST, d.id DESC LIMIT 1
     ) primary_deal ON TRUE`;

  // Count query uses parameters $1..$k.
  const countValues = [...values];
  const chosen = filters.sort && leadOrder(filters.sort);
  const order = chosen ? `ORDER BY ${chosen}` : "ORDER BY primary_deal.updated_at DESC NULLS LAST, primary_deal.id DESC, c.id DESC";
  const joins = orderJoins(user, order, values, LEAD_OWNER);
  // Data query appends LIMIT and OFFSET as $(k+1) and $(k+2).
  const limitIdx = values.length + 1;
  const offsetIdx = values.length + 2;
  const dataValues = [...values, filters.limit, filters.offset];

  // 1. Paginated data — connection auto-released after query.
  const dataResult = await pool.query(
    `SELECT to_jsonb(c) || jsonb_build_object('primaryDeal', to_jsonb(primary_deal),
       'ownerName', (SELECT coalesce(nullif(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.email) FROM users u
         WHERE lower(trim(u.email)) = lower(trim(coalesce(nullif(trim(primary_deal.owner), ''), c.assigned_to))) LIMIT 1)) AS item
     FROM contacts c
     ${primaryDeal}${joins}
     WHERE ${predicate}
     ${order}
     LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
    dataValues,
  );
  const dataRows: { item: unknown }[] = dataResult.rows;

  // 2. Total count — cached 30 s.
  // Key includes scope + all filter fields that affect the predicate.
  // Revenue leads have an additional open-sales-deal predicate. Never reuse
  // the People facet total for this narrower population (or vice versa).
  const cacheKey = `revenue-leads:v1:${JSON.stringify(OPEN_SALES_LEAD_STAGES)}:${_facetCacheKey(user, { ...filters, archived: false, recordClass: "production" }, await crmFactRevision())}`;
  const _cachedLeads = _getCachedFacet(cacheKey);
  let countRow: { total: number; as_of: string | Date } = _cachedLeads
    ? { total: _cachedLeads.total, as_of: _cachedLeads.asOf }
    : { total: 0, as_of: new Date() };
  if (!_cachedLeads) {
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total, CURRENT_TIMESTAMP AS as_of
       FROM contacts c ${dealWhere.length ? primaryDeal : ""} WHERE ${predicate}`,
      countValues,
    );
    const countResultRow = countResult.rows[0] ?? { total: 0, as_of: new Date() };
    countRow = countResultRow;
    _setCachedFacet(cacheKey, {
      total: Number(countResultRow.total ?? 0),
      byRecordClass: {},
      byEmailHealth: {},
      asOf: new Date(countResultRow.as_of as string | Date).toISOString(),
    });
  }

  const data = dataRows.map((row) => camelize(row.item));
  observeRevenueSubjects(user, data.flatMap((item: any) => [
    { subjectType: "contact" as const, subjectId: Number(item.id) },
    ...(item.primaryDeal?.id ? [{ subjectType: "deal" as const, subjectId: Number(item.primaryDeal.id) }] : []),
  ]));
  return {
    data,
    total: countRow.total ?? 0,
    limit: filters.limit,
    offset: filters.offset,
    filters: { ...filters, archived: false, recordClass: "production", pipeline: "sales" },
    scope: privileged(user) ? "all" : "owned",
    asOf: new Date(countRow.as_of).toISOString(),
  };
}

/** Counts/cohort membership have a short, revision-keyed observation window.
 * Page rows and rich 30-day processing facts always recheck current authority. */
export async function readRevenueDeals(user: RevenueUser, filters: RevenueFilters) {
 const {readSnapshot}=await import('./read-snapshot');
 const values:unknown[]=[],predicate=dealReadPredicate(user,filters,values),startedAt=new Date().toISOString();
 const {limit:ignoredLimit,offset:ignoredOffset,sort:ignoredSort,...population}=filters;
 const principal=user as RevenueUser&{id?:string;accountVersion?:number};
 // Background reassignment may bypass the HTTP revision middleware. Recheck
 // private counts and membership on every read, just like the page rows.
 const key=privileged(user)?JSON.stringify({kind:'pipeline-count:v3',user:{role:principal.role,email:principal.email,id:principal.id,accountVersion:principal.accountVersion},population,revision:await crmFactRevision(),utcDay:startedAt.slice(0,10)}):null;
 const loadCohort=async()=>{
  const signal=filters.processingSignal==='trending_down'?"p.known AND p.total_volume>0 AND p.trend_pct<0":"p.known AND p.total_volume=0";
  const query=filters.processingSignal?`WITH scoped AS MATERIALIZED(SELECT d.id,d.mid,d.stage FROM deals d WHERE ${predicate}),${pipelineProcessingCtes},matched AS(SELECT p.deal_id AS id,p.stage,p.trend_pct FROM processing_facts p WHERE ${signal})
   SELECT count(*)::int total,(SELECT coalesce(jsonb_object_agg(stage,n),'{}'::jsonb) FROM(SELECT stage,count(*)::int n FROM matched GROUP BY stage)s) stages,coalesce(jsonb_agg(jsonb_build_object('id',id,'trend',trend_pct)),'[]'::jsonb) members,CURRENT_TIMESTAMP observed_at FROM matched`:
   `WITH matched AS MATERIALIZED(SELECT d.stage FROM deals d WHERE ${predicate}) SELECT count(*)::int total,(SELECT coalesce(jsonb_object_agg(stage,n),'{}'::jsonb) FROM(SELECT stage,count(*)::int n FROM matched GROUP BY stage)s) stages,NULL::jsonb members,CURRENT_TIMESTAMP observed_at FROM matched`;
  return (await pool.query(query,values)).rows[0] as {total:number;stages:Record<string,number>;members:Array<{id:number;trend:number|null}>|null;observed_at:Date};
 };
 const cohort=key?await readSnapshot(key,10000,loadCohort):await loadCohort();
 const pageValues=[...values],value=(v:unknown)=>'$'+pageValues.push(v);
 const members=filters.processingSignal?`JOIN jsonb_to_recordset(${value(JSON.stringify(cohort.members))}::jsonb) membership(id int,trend numeric) ON membership.id=d.id`:'';
 const cohortTrend=filters.processingSignal?'membership.trend':'NULL::numeric';
 const order=(filters.sort&&savedPipelineOrder(filters.sort))||(filters.processingSignal==='trending_down'?"d.processing_trend_pct ASC,d.id DESC":"d.updated_at DESC NULLS LAST,d.id DESC");
 const limit=value(filters.limit??100),offset=value(filters.offset??0);
 const assignee=privileged(user)?'':`AND lower(btrim(c.assigned_to))=lower(btrim(${value(user.email??'')}::text))`;
 const result=await pool.query(`WITH candidates AS(SELECT d.*,${cohortTrend} AS processing_trend_pct FROM deals d ${members} WHERE ${predicate}),
 scoped AS MATERIALIZED(SELECT d.* FROM candidates d LEFT JOIN contacts c ON c.id=d.contact_id AND c.archived_at IS NULL AND c.record_class='production' ${assignee} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}),${pipelineProcessingCtes}
 SELECT d.*,(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'')) END FROM users u WHERE lower(trim(u.email))=lower(trim(d.owner))) owner_name,CASE WHEN p.known THEN jsonb_build_object('dealId',d.id,'midMasked','••••'||right(d.mid,4),'known',true,'observedDays',p.observed_days,'totalVolume',p.total_volume,'txCount',p.tx_count,'chargebackCount',p.chargeback_count,'trendPct',p.trend_pct,'sparkline',p.sparkline,'latestDate',p.latest_date,'fetchedAt',p.fetched_at AT TIME ZONE 'UTC') END AS processing_summary,
 CONCAT_WS(' ',c.first_name,c.last_name) contact_name,c.company_name,c.email contact_email,c.phone contact_phone,CASE WHEN c.id IS NOT NULL THEN jsonb_build_object('doNotContact',c.do_not_contact,'optOutStatus',c.opt_out_status,'optOutChannel',c.opt_out_channel,'optedOutEmail',c.opted_out_email,'unsubscribeStatus',c.unsubscribe_status,'emailStatus',c.email_status,'complaintStatus',c.complaint_status,'bounceStatus',c.bounce_status) END contact_reach,c.employee_count contact_employee_count,c.lead_source contact_lead_source,c.vertical contact_vertical,
 CURRENT_TIMESTAMP page_as_of FROM scoped d LEFT JOIN processing_facts p ON p.deal_id=d.id
 LEFT JOIN contacts c ON c.id=d.contact_id AND c.archived_at IS NULL AND c.record_class='production' ${assignee} ORDER BY ${order}`,pageValues);
 const data=result.rows.map(({page_as_of,...row})=>camelize(row));
 observeRevenueSubjects(user,data.map((item:any)=>({subjectType:'deal',subjectId:Number(item.id)})));
 const asOf=new Date(cohort.observed_at).toISOString();
 return {data,total:cohort.total,stageDistribution:cohort.stages,limit:filters.limit??100,offset:filters.offset??0,filters:{...filters,recordClass:'production'},scope:privileged(user)?'all':'owned',asOf,
  countSnapshot:{asOf,maxAgeMs:key?10000:0,revisionBound:Boolean(key)},pageAsOf:result.rows[0]?.page_as_of??new Date().toISOString(),dataReadWindow:{startedAt,completedAt:new Date().toISOString()},snapshotConsistency:'count_snapshot_and_current_page',
  processingContract:{source:'mid_daily_stats',window:'last 30 completed UTC days',timezone:'UTC',requiredObservedDays:30,unknown:'excluded from signal cohorts',cohortAsOf:asOf,pageFacts:'visible page only'}};
}

export async function readRevenueReconciliation(user: RevenueUser) {
  if (!privileged(user)) throw new Error("REVENUE_RECONCILIATION_FORBIDDEN");
  const result = await pool.query(`
    WITH contact_buckets AS (
      SELECT
      COUNT(*) FILTER (WHERE c.archived_at IS NOT NULL)::int AS archived,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL)::int AS non_archived_contacts,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND c.record_class = 'production')::int AS production_contacts,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND c.record_class <> 'production')::int AS non_production,
      COALESCE(jsonb_object_agg(c.record_class, class_count) FILTER (WHERE c.record_class <> 'production'), '{}'::jsonb) AS non_production_by_class,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND c.record_class='production' AND EXISTS (
        SELECT 1 FROM deals d WHERE d.contact_id=c.id AND d.archived_at IS NULL AND d.record_class='production'
          AND d.pipeline='sales' AND d.stage = ANY($1::text[])))::int AS canonical_lead_contacts,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND (
        SELECT COUNT(*) FROM deals d WHERE d.contact_id=c.id AND d.archived_at IS NULL
          AND d.record_class='production' AND d.pipeline='sales' AND d.stage = ANY($1::text[])
      ) > 1)::int AS multiple_qualifying_deals,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND EXISTS (
        SELECT 1 FROM deals d WHERE d.contact_id=c.id AND d.archived_at IS NULL AND d.record_class='production'
          AND d.pipeline='sales' AND (d.stage IS NULL OR NOT (d.stage = ANY($1::text[])))))::int AS invalid_unknown_sales_stage,
      COUNT(*) FILTER (WHERE c.archived_at IS NULL AND EXISTS (
        SELECT 1 FROM merchant_mids mm WHERE mm.contact_id=c.id AND mm.status='active' AND mm.activated_at IS NOT NULL))::int AS activated_mid_contacts
      FROM (
        SELECT contacts.*, COUNT(*) OVER (PARTITION BY record_class) AS class_count FROM contacts
      ) c
    ), orphan_buckets AS (
      SELECT
        (SELECT COUNT(*)::int FROM deals d LEFT JOIN contacts c ON c.id=d.contact_id WHERE d.contact_id IS NOT NULL AND c.id IS NULL) AS missing_contact,
        (SELECT COUNT(*)::int FROM merchant_mids mm LEFT JOIN contacts c ON c.id=mm.contact_id
          WHERE mm.status='active' AND mm.activated_at IS NOT NULL
            AND (c.id IS NULL OR c.archived_at IS NOT NULL OR c.record_class <> 'production')) AS active_mid_without_eligible_contact,
        (SELECT COUNT(DISTINCT c.id)::int FROM contacts c
          WHERE c.archived_at IS NULL AND c.record_class='production'
            AND NOT EXISTS (SELECT 1 FROM merchant_mids mm WHERE mm.contact_id=c.id AND mm.status='active' AND mm.activated_at IS NOT NULL)
            AND (c.assigned_to IS NOT NULL OR EXISTS (SELECT 1 FROM deals d WHERE d.contact_id=c.id AND d.archived_at IS NULL))) AS legacy_portfolio_membership
    )
    SELECT contact_buckets.*, orphan_buckets.*, CURRENT_TIMESTAMP AS as_of
    FROM contact_buckets CROSS JOIN orphan_buckets`, [OPEN_SALES_LEAD_STAGES]);
  const { as_of, non_production_by_class, non_archived_contacts, production_contacts, ...buckets } = result.rows[0] ?? {};
  return {
    bucketSemantics: "overlapping",
    warning: "Diagnostic buckets overlap and must not be summed.",
    baseTotals: { nonArchivedContacts: non_archived_contacts ?? 0, productionContacts: production_contacts ?? 0 },
    buckets: camelize({ ...buckets, nonProductionByClass: non_production_by_class ?? {} }),
    filters: { scope: "all" },
    scope: "all",
    asOf: new Date(as_of).toISOString(),
  };
}

export type PipelineAnalytics = {
  sales: {
    total: number;
    /** Open pipeline: stage in OPEN_SALES_LEAD_STAGES, the same definition every other pipeline surface uses. */
    active: number;
    closedWon: number; closedLost: number;
    /** Stage "Nurture / Not Now": neither open pipeline nor a decided outcome. */
    nurture: number;
    /** Sales stage outside the open set, closed outcomes and nurture (legacy or unknown). Not hidden in any other count. */
    unclassifiedStage: number;
    /** Whole percent, or null when no deal has been decided. Read winRateBasis for the exact fraction. */
    winRate: number | null;
    winRateBasis: RateMetric;
    stageDistribution: Record<string, number>; newLast30Days: number; wonLast30Days: number; stallingDeals: number;
  };
  onboarding: { total: number; active: number; completed: number };
};

/**
 * Canonical, uncapped pipeline report. The single statement gives every metric
 * (and its database-sourced as-of value) one PostgreSQL statement snapshot.
 */
export async function readPipelineAnalytics(user: RevenueUser): Promise<{
  data: PipelineAnalytics;
  metadata: { scope: "all" | "owned"; asOf: string };
}> {
  const values: unknown[] = [];
  const ownership = privileged(user)
    ? "TRUE"
    : (() => {
      values.push(user.email ?? "");
      return user.role==="agent" && user.email?.trim() ? `LOWER(BTRIM(d.owner))=LOWER(BTRIM($${values.length}::text))` : `FALSE AND $${values.length}::text IS NULL`;
    })();
  values.push(OPEN_SALES_LEAD_STAGES as unknown as string[]);
  const openParam = `$${values.length}`;
  const result = await pool.query<{
    sales_total: string; sales_active: string; sales_nurture: string; sales_unclassified: string; sales_closed_won: string; sales_closed_lost: string;
    sales_stages: Record<string, number> | null; sales_new_last_30: string; sales_won_last_30: string;
    sales_stalling: string; onboarding_total: string; onboarding_active: string; onboarding_completed: string;
    as_of: Date;
  }>(`
    WITH scoped_deals AS (
      SELECT d.* FROM deals d
      WHERE d.archived_at IS NULL AND d.record_class = 'production' AND ${ownership}
        -- Same population as the Pipeline list (dealReadPredicate): a deal whose contact carries the legacy QA fixture
        -- signature is out of both, so the Active Pipeline count and the list it opens cannot differ on it.
        AND NOT EXISTS (SELECT 1 FROM contacts d_qa WHERE d_qa.id = d.contact_id AND (d_qa.record_class<>'production' OR d_qa.archived_at IS NOT NULL OR ${syntheticQaIdentitySql("d_qa")}))
    ), metrics AS (
      SELECT
        COUNT(*) FILTER (WHERE pipeline = 'sales')::int::text AS sales_total,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = ANY($OPEN$::text[]))::int::text AS sales_active,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = 'Nurture / Not Now')::int::text AS sales_nurture,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND NOT (stage = ANY($OPEN$::text[])) AND stage NOT IN ('Closed Won', 'Closed Lost', 'Nurture / Not Now'))::int::text AS sales_unclassified,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = 'Closed Won')::int::text AS sales_closed_won,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = 'Closed Lost')::int::text AS sales_closed_lost,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND created_at > CURRENT_TIMESTAMP - INTERVAL '30 days')::int::text AS sales_new_last_30,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = 'Closed Won' AND closed_at > CURRENT_TIMESTAMP - INTERVAL '30 days')::int::text AS sales_won_last_30,
        COUNT(*) FILTER (WHERE pipeline = 'sales' AND stage = ANY($OPEN$::text[]) AND updated_at < CURRENT_TIMESTAMP - INTERVAL '7 days')::int::text AS sales_stalling,
        COUNT(*) FILTER (WHERE pipeline = 'onboarding')::int::text AS onboarding_total,
        COUNT(*) FILTER (WHERE pipeline = 'onboarding' AND stage NOT IN ('Live (First Batch)', 'Active (7 Days)', 'Active (30 Days)', 'Cancelled'))::int::text AS onboarding_active,
        COUNT(*) FILTER (WHERE pipeline = 'onboarding' AND stage IN ('Live (First Batch)', 'Active (7 Days)', 'Active (30 Days)'))::int::text AS onboarding_completed,
        CURRENT_TIMESTAMP AS as_of
      FROM scoped_deals
    ), stages AS (
      SELECT COALESCE(jsonb_object_agg(stage, stage_count), '{}'::jsonb) AS sales_stages
      FROM (SELECT stage, COUNT(*)::int AS stage_count FROM scoped_deals WHERE pipeline = 'sales' GROUP BY stage) grouped
    )
    SELECT metrics.*, stages.sales_stages FROM metrics CROSS JOIN stages
  `.replaceAll("$OPEN$", openParam), values);
  const authoritative = result.rows[0];
  if (!authoritative) throw new Error("PIPELINE_ANALYTICS_EMPTY_AGGREGATE");
  const num = (value: string | undefined) => Number.parseInt(value ?? "0", 10);
  const closedWon = num(authoritative.sales_closed_won);
  const closedLost = num(authoritative.sales_closed_lost);
  return {
    data: {
      sales: {
        total: num(authoritative.sales_total), active: num(authoritative.sales_active), closedWon, closedLost,
        nurture: num(authoritative.sales_nurture), unclassifiedStage: num(authoritative.sales_unclassified),
        winRate: computeRate(closedWon, closedWon + closedLost).percent, winRateBasis: computeRate(closedWon, closedWon + closedLost),
        stageDistribution: authoritative.sales_stages ?? {},
        newLast30Days: num(authoritative.sales_new_last_30), wonLast30Days: num(authoritative.sales_won_last_30),
        stallingDeals: num(authoritative.sales_stalling),
      },
      onboarding: {
        total: num(authoritative.onboarding_total), active: num(authoritative.onboarding_active),
        completed: num(authoritative.onboarding_completed),
      },
    },
    metadata: { scope: privileged(user) ? "all" : "owned", asOf: new Date(authoritative.as_of).toISOString() },
  };
}
