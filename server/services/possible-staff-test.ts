/**
 * Requests whose name reads like a staff test ("QA", "test", "demo") but that nobody has confirmed. A name is a hint, not
 * evidence: it moves a request behind the real leads and offers the choice to a person. It never hides, excludes or
 * reclassifies anything.
 */
import { sql, type SQL } from "drizzle-orm";

const MARKER = "(^|[^a-z])(qa|qatest|test|demo|synthetic|fixture)([^a-z]|$)";

export const possibleTestNameSql = (...names: SQL[]) =>
  sql<boolean>`coalesce(lower(concat_ws(' ', ${sql.join(names, sql`, `)})) ~ ${MARKER}, false)`;

/** The same hint for a stored request, dropped once a reviewer has approved it as a real lead. */
export function possibleTestRequest(id: SQL, contactId: SQL, attributionRefs: SQL) {
  return sql<boolean>`(${possibleTestNameSql(sql`${attributionRefs}->>'businessName'`, sql`${attributionRefs}->>'submittedName'`,
    sql`(SELECT concat_ws(' ', named.first_name, named.last_name, named.company_name) FROM contacts named WHERE named.id=${contactId})`)}
    AND NOT EXISTS (SELECT 1 FROM inbound_assignment_decisions reviewed WHERE reviewed.request_id=${id} AND reviewed.reason_code='REVIEW_APPROVED_ASSIGNMENT'))`;
}
