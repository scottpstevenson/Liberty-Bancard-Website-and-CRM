import {sql,type SQL} from "drizzle-orm";
import {tasks} from "@shared/schema";
import {taskStateSql} from "../../services/task-read-authority";
import type {recordKinds} from "./scope";

type Kind=typeof recordKinds[number];
type Row=Record<string,unknown>;
type Reader={execute:(query:SQL)=>Promise<{rows:unknown[]}>};

/** Extra facts for a record the caller has already been allowed to read, and only under a grant with `summary`.
 *  Names of people, never their email or phone. Nested records use the caller's own read rules (`visibleTask`), so a
 *  summary cannot reveal a task the caller could not open. */
const person=(email:SQL)=>sql`(SELECT coalesce(nullif(btrim(concat_ws(' ',u.first_name,u.last_name)),''),'Name not recorded') FROM users u WHERE lower(btrim(u.email))=lower(nullif(btrim(${email}),'')) OR u.id=${email} LIMIT 1)`;
const time=(column:SQL)=>sql`to_char(${column},'YYYY-MM-DD"T"HH24:MI:SS"Z"')`; // Stored in UTC without a zone.

export async function readRecordSummary(tx:Reader,kind:Kind,id:number,visibleTask:SQL):Promise<Row>{
 const query={
  contact:sql`SELECT company_name AS company,lifecycle_stage AS stage,status,assigned_to IS NOT NULL AND btrim(assigned_to)<>'' AS owned,${person(sql`assigned_to`)} AS owner,
   (SELECT title FROM tasks WHERE ${tasks.contactId}=contacts.id AND ${visibleTask} AND ${taskStateSql} IN ('open','in_progress') AND NOT EXISTS(SELECT 1 FROM crm_work_trash wt WHERE wt.object_kind='task' AND wt.object_id=${tasks.id} AND wt.restored_at IS NULL) ORDER BY ${tasks.dueDate} ASC NULLS LAST,${tasks.id} LIMIT 1) AS "nextStep" FROM contacts WHERE id=${id}`,
  deal:sql`SELECT pipeline,stage,owner IS NOT NULL AND btrim(owner)<>'' AS owned,${person(sql`deals.owner`)} AS owner,next_action AS "nextStep",${time(sql`next_follow_up`)} AS "nextStepDue" FROM deals WHERE id=${id}`,
  task:sql`SELECT ${taskStateSql} AS state,priority,${time(sql`due_date`)} AS due,btrim(coalesce(canonical_assignee,assigned_to,''))<>'' AS owned,${person(sql`coalesce(tasks.canonical_assignee,tasks.assigned_to)`)} AS owner FROM tasks WHERE id=${id}`,
  ticket:sql`SELECT status,priority,${time(sql`sla_deadline`)} AS due,btrim(coalesce(canonical_assignee,assigned_to,''))<>'' AS owned,${person(sql`coalesce(tickets.canonical_assignee,tickets.assigned_to)`)} AS owner,
   (SELECT next_action FROM crm_service_actions sa WHERE sa.ticket_id=tickets.id) AS "nextStep" FROM tickets WHERE id=${id}`,
 }[kind];
 const {owned,...facts}=(await tx.execute(query)).rows[0] as Row;
 return {...facts,owner:facts.owner??(owned?"Former owner":"Unassigned")};
}
