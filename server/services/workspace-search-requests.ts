import { sql } from "drizzle-orm";
import { taskRequestHref, type TaskEvidenceRequest } from "@shared/task-evidence";
import { STAFF_TEST_TASK_SOURCE, staffTestSql } from "@shared/staff-test-label";
import { db } from "../db";
import { matchRank, matchesPhone, matchesWords } from "./search-match";

export interface RequestMatch { kind: string; id: string; reference: string; name: string | null; person: string | null; sourceType: string | null; status: string | null; receivedAt: Date | string | null; owner: string | null; href: string }

/**
 * Website and partner requests by name, email, phone or the short reference a sender was given.
 * Same boundary as the Requests workspace: admins and managers only, privacy requests for admins only, and no
 * trashed, test or archived-contact records.
 */
export async function searchRequests(user: { role: string }, q: string, limit: number): Promise<RequestMatch[]> {
  if (user.role !== "admin" && user.role !== "manager") return [];
  const query = q.trim().replace(/^#/, "");
  if (!query) return [];
  const text = sql`concat_ws(' ',r.id,r.reference,r.name,r.person,r.email,r.phone)`;
  const phone = matchesPhone(query, sql`r.phone`);
  const { rows } = await db.execute(sql`
    WITH source_rows AS (
      SELECT 'forms' AS kind,i.id::text AS id,upper(left(replace(i.id::text,'-',''),8)) AS reference,
        coalesce(nullif(i.attribution_refs->>'businessName',''),nullif(c.company_name,'')) AS name,
        coalesce(nullif(i.attribution_refs->>'submittedName',''),nullif(concat_ws(' ',c.first_name,c.last_name),'')) AS person,
        i.submitted_email AS email,c.phone AS phone,i.source_type,i.lifecycle_state AS status,i.source_received_at AS received_at,i.assigned_to AS owner,i.contact_id
      FROM inbound_requests i LEFT JOIN contacts c ON c.id=i.contact_id
      WHERE i.source_class NOT IN ('intake_submission_request','partner_application_request') AND (${user.role === "admin"}::boolean OR i.source_class<>'privacy_request')
        AND NOT coalesce(${sql.raw(staffTestSql("i.attribution_refs->>'businessName'"))},false)
      UNION ALL
      SELECT 'merchants',m.id::text,m.id::text,coalesce(nullif(m.legal_business_name,''),m.dba),nullif(concat_ws(' ',m.owner_first_name,m.owner_last_name),''),
        coalesce(nullif(m.owner_email,''),m.business_email),coalesce(nullif(m.business_phone,''),m.owner_phone),'merchant_application',m.status,m.submitted_at,NULL,m.contact_id
      FROM merchant_applications m WHERE m.submitted_at IS NOT NULL
      UNION ALL
      SELECT 'applications',a.id::text,upper(left(replace(coalesce(a.inbound_request_id,a.id)::text,'-',''),8)),p.company_name,p.contact_name,p.email,p.phone,'partner_application',a.review_status,a.created_at,NULL,NULL
      FROM partner_applications a JOIN partners p ON p.id=a.partner_id
      UNION ALL
      SELECT 'introductions',n.id::text,upper(left(replace(n.id::text,'-',''),8)),n.business_name,n.contact_name,n.contact_email,n.contact_phone,'partner_introduction',n.review_state,n.created_at,NULL,n.contact_id
      FROM partner_introductions n
      UNION ALL
      SELECT 'referrals',f.id::text,f.id::text,f.referred_company,f.referred_name,f.referred_email,f.referred_phone,'referral_submission',f.status,f.created_at,NULL,f.contact_id
      FROM referrals f WHERE NOT EXISTS(SELECT 1 FROM partner_introductions i WHERE f.notes='Partner introduction '||i.id::text AND i.partner_id=f.partner_id AND i.contact_id=f.contact_id)
      UNION ALL
      SELECT 'merchant_referrals',g.id::text,g.id::text,g.referred_company,g.referred_name,g.referred_email,NULL,'referral_submission',g.status,g.created_at,NULL,g.referred_contact_id
      FROM merchant_referrals g
    )
    SELECT r.*,${matchRank(query, [sql`r.reference`, sql`r.id`, sql`r.name`, sql`r.person`, sql`r.email`], sql`concat_ws(' ',coalesce(r.name,r.person))`, sql`r.phone`)} AS rank
    FROM source_rows r
    WHERE (${matchesWords(query, text)}${phone ? sql` OR ${phone}` : sql``})
      AND NOT EXISTS(SELECT 1 FROM contacts c WHERE c.id=r.contact_id AND (c.archived_at IS NOT NULL OR c.record_class IN ('test','demo','synthetic')))
      AND NOT EXISTS(SELECT 1 FROM staff_test_records t WHERE (t.source_kind=r.kind AND t.source_id=r.id) OR (t.source_kind='contacts' AND t.source_id=r.contact_id::text))
      AND NOT EXISTS(SELECT 1 FROM crm_intake_accountability a WHERE a.source_kind=r.kind AND a.source_id=r.id AND a.trashed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM intake_operations o JOIN tasks k ON k.id=o.task_id WHERE o.source_kind=r.kind AND o.source_id=r.id AND k.source=${STAFF_TEST_TASK_SOURCE})
    ORDER BY rank,r.received_at DESC NULLS LAST,r.kind,r.id LIMIT ${limit}`);
  return (rows as any[]).map((row) => ({
    kind: row.kind, id: row.id, reference: row.reference, name: row.name, person: row.person, sourceType: row.source_type, status: row.status,
    receivedAt: row.received_at, owner: row.owner,
    href: taskRequestHref((row.kind === "forms" ? { shortRef: row.reference.toLowerCase(), requestReceipt: row.id } : { sourceKind: row.kind, sourceId: row.id }) as TaskEvidenceRequest),
  }));
}
