import {sql} from "drizzle-orm";
import {db} from "../db";
import {revenuePredicateSql,type RevenueUser} from "./revenue-read-authority";
import {taskReadPredicate} from "./task-read-authority";

/** The same two facts the contact header reads: the earliest open follow-up on a deal, else the first open task. */
export type ContactNextStep={followUpAt:string|null;dealId:number|null;task:{id:number;title:string;dueAt:string|null}|null};

/** One read for a whole page of contacts. Deals and tasks keep their own scope; the caller has already authorized the contacts. */
export async function readContactNextSteps(user:RevenueUser,contactIds:readonly number[]):Promise<Map<number,ContactNextStep>>{
  if(!contactIds.length)return new Map();
  const ids=sql.join(contactIds.map(id=>sql`${id}`),sql`,`);
  const [followUps,openTasks]=await Promise.all([
    db.execute(sql`SELECT DISTINCT ON (deals.contact_id) deals.contact_id AS "contactId",deals.id,deals.next_follow_up AT TIME ZONE 'UTC' AS "followUpAt"
      FROM deals WHERE deals.contact_id IN (${ids}) AND deals.next_follow_up IS NOT NULL AND deals.stage NOT IN ('Closed Won','Closed Lost')
      AND ${revenuePredicateSql(user,"deal")} ORDER BY deals.contact_id,deals.updated_at DESC NULLS LAST,deals.id DESC`),
    db.execute(sql`SELECT DISTINCT ON (tasks.contact_id) tasks.contact_id AS "contactId",tasks.id,tasks.title,tasks.due_date AT TIME ZONE 'UTC' AS "dueAt"
      FROM tasks WHERE tasks.contact_id IN (${ids}) AND ${taskReadPredicate({actor:user,asOf:new Date(),timezone:"UTC",states:["open","in_progress"]})}
      ORDER BY tasks.contact_id,tasks.due_date ASC NULLS LAST,tasks.id`),
  ]);
  const iso=(value:unknown)=>value?new Date(value as string).toISOString():null;
  const steps=new Map<number,ContactNextStep>(contactIds.map(id=>[id,{followUpAt:null,dealId:null,task:null}]));
  for(const row of followUps.rows as any[])Object.assign(steps.get(row.contactId)!,{followUpAt:iso(row.followUpAt),dealId:row.id});
  for(const row of openTasks.rows as any[])steps.get(row.contactId)!.task={id:row.id,title:row.title,dueAt:iso(row.dueAt)};
  return steps;
}
