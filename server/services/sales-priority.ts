// Only the private inventory clone and minimal certification fixtures lack the work tables.
export const noWork = `select null::integer contact_id,null::text work_kind,null::text owner,null::timestamptz due_at,null::text work_source where false`;
export const openWork = `
 select distinct on (contact_id) contact_id,work_kind,owner,due_at,work_source from (
 select r.contact_id,'respond' work_kind,coalesce(a.owner_id::text,r.assigned_to) owner,
 a.response_due_at::timestamptz due_at,r.source_type work_source,1 precedence,r.id::text tie
 from crm_intake_accountability a
 left join intake_operations o using(source_kind,source_id)
 join inbound_requests r on r.id=o.request_id or (a.source_kind='forms' and r.id::text=a.source_id and o.request_id is null)
 where r.lifecycle_state not in ('cancelled','failed') and a.responded_at is null and a.closed_at is null and a.paused_at is null and a.trashed_at is null
 and r.contact_id is not null and not exists(select 1 from staff_test_records s where s.source_kind=a.source_kind and s.source_id=a.source_id)
 union all
 select r.contact_id,'respond',coalesce(t.canonical_assignee,t.assigned_to,r.assigned_to),coalesce(r.sla_due_at,t.due_date at time zone 'UTC'),r.source_type,1,r.id::text
 from inbound_requests r join inbound_request_work_links link on link.request_id=r.id and link.work_type='task'
 join tasks t on t.id=link.task_id
 where r.contact_id is not null and r.source_type in ('statement_upload','general_inquiry','equipment_inquiry','meta_lead')
 and r.lifecycle_state in ('accepted','completed') and t.authority_state in ('open','in_progress')
 and t.status in ('open','pending','in_progress') and t.deleted_at is null and t.completed_at is null and t.source is distinct from 'staff_test'
 and not exists(select 1 from crm_intake_accountability a where a.source_kind='forms' and a.source_id=r.id::text)
 and not exists(select 1 from staff_test_records s where s.source_kind='forms' and s.source_id=r.id::text)
 union all
 select e.contact_id,'respond',null,null,'Sales inbox reply',1,e.id::text
 from communication_events e
 where e.direction='inbound' and e.automation_stop_reason='sfp_sales_reply'
 and e.contact_id is not null and e.metadata->'sfp'->>'salesMessageId' is not null
 and not exists(select 1 from audit_logs l where l.action='sales_inbox_reply_sent'
 and l.details->>'sourceMessage'=e.metadata->'sfp'->>'salesMessageId')
 and not exists(select 1 from communication_events sent where sent.contact_id=e.contact_id
 and sent.direction='outbound' and sent.sent_by<>'automation' and sent.status in ('sent','delivered') and sent.created_at>e.created_at)
 union all
 select contact_id,'task',coalesce(canonical_assignee,assigned_to),due_date at time zone 'UTC','Open task',2,id::text from tasks
 where contact_id is not null and completed_at is null and deleted_at is null
 and authority_state in ('open','in_progress') and status in ('pending','open','in_progress')
 and source is distinct from 'staff_test'
 and not exists(select 1 from inbound_request_work_links wl join crm_intake_accountability a on a.source_kind='forms' and a.source_id=wl.request_id::text where wl.task_id=tasks.id and (a.responded_at is not null or a.closed_at is not null or a.paused_at is not null or a.trashed_at is not null))
 and not exists(select 1 from intake_operations op join crm_intake_accountability acc using(source_kind,source_id)
 where op.task_id=tasks.id and (acc.responded_at is not null or acc.closed_at is not null or acc.paused_at is not null or acc.trashed_at is not null)) and (due_date is not null or title ~* 'follow[ -]?up|call[ -]?back')
 ) w order by contact_id,precedence,due_at nulls last,tie`;
export const priorityCase = `case
 when not included or unsafe or decision in ('ambiguous','conflict') or reason in ('shared address','suppressed or bounced') then 'hold'
 when work_kind='respond' then 'respond'
 when work_kind='task' and due_at>now() then 'scheduled'
 when work_kind='task' then 'follow_up'
 when reason='customer or deal' then 'hold'
 when verified and (email_points>0 or phone_points>0) then 'ready'
 when verified and checkable then 'check_email'
 else 'research' end`;

export async function readPriority(id:number){
 const {pool}=await import("../db");
 const unknown={action:"pending",action_reason:"Awaiting directory refresh",action_owner:null,due_at:null,saved_at:null};
 try{
  const {rows}=await pool.query("select action,action_reason,action_owner,due_at,saved_at from public.merchant_opportunities_v2 where kind='contact' and source_id=$1",[id]);
  return rows[0]??unknown;
 }catch(e:any){
  if(e.code==="42P01" || e.code==="42703")return unknown;
  throw e;
 }
}
