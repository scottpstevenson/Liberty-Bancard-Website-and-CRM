import type {Pool} from 'pg';
import {ownerEmailText} from '../owner-email';
/** The CRM record beside an open message: contact, company, deal, owner and next step. Read only. The caller has already
 * checked access to the contact; a deal owned by someone else stays hidden from an agent. */
export async function readInboxRecord(pool:Pick<Pool,'query'>,contactId:number,actor:{role:string;email:string}){
 const {rows:[c]}=await pool.query(`SELECT c.id,c.first_name,c.last_name,c.email,c.phone,c.title,c.company_name,c.assigned_to,c.lifecycle_stage,c.do_not_contact,
   nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'') AS owner_name,co.id AS company_id,coalesce(co.dba,co.legal_name) AS company
  FROM contacts c LEFT JOIN users u ON ${ownerEmailText("u.email","c.assigned_to")}
  LEFT JOIN LATERAL(SELECT k.id,k.dba,k.legal_name FROM contact_companies cc JOIN companies k ON k.id=cc.company_id WHERE cc.contact_id=c.id ORDER BY cc.is_primary DESC NULLS LAST,cc.id LIMIT 1) co ON true
  WHERE c.id=$1 AND c.archived_at IS NULL`,[contactId]);
 if(!c)return null;
 const {rows:[d]}=await pool.query(`SELECT d.id,d.name,d.stage,d.pipeline,d.owner,d.next_action,d.next_follow_up AT TIME ZONE 'UTC' AS next_follow_up,nullif(trim(concat_ws(' ',u.first_name,u.last_name)),'') AS owner_name
  FROM deals d LEFT JOIN users u ON ${ownerEmailText("u.email","d.owner")}
  WHERE d.contact_id=$1 AND d.archived_at IS NULL AND d.record_class='production' AND ($2 OR ${ownerEmailText("d.owner","$3")})
  ORDER BY (d.closed_at IS NOT NULL),d.updated_at DESC NULLS LAST,d.id DESC LIMIT 1`,[contactId,actor.role!=='agent',actor.email]);
 const {rows:[t]}=await pool.query(`SELECT id,title,due_date AT TIME ZONE 'UTC' AS due FROM tasks WHERE (contact_id=$1 OR deal_id=$2) AND deleted_at IS NULL AND completed_at IS NULL
   AND lower(coalesce(status,'')) NOT IN ('completed','complete','done','cancelled','canceled') AND ($3 OR ${ownerEmailText("assigned_to","$4")}) ORDER BY due_date NULLS LAST,id LIMIT 1`,
  [contactId,d?.id??null,actor.role!=='agent',actor.email]);
 const iso=(value:unknown)=>value?new Date(value as string).toISOString():null;
 return {contact:{id:c.id as number,name:[c.first_name,c.last_name].filter(Boolean).join(' ')||c.company_name||c.email||c.phone||null,title:c.title as string|null,email:c.email as string|null,phone:c.phone as string|null,
   stage:c.lifecycle_stage as string|null,doNotContact:c.do_not_contact===true},
  company:c.company_id||c.company_name?{id:(c.company_id??null) as number|null,name:(c.company??c.company_name) as string}:null,
  owner:c.assigned_to?{name:(c.owner_name??c.assigned_to) as string}:null,
  deal:d?{id:d.id as number,name:(d.name??null) as string|null,stage:d.stage as string|null,owner:(d.owner_name??d.owner??null) as string|null}:null,
  nextStep:t?{kind:'task' as const,id:t.id as number,title:t.title as string,dueAt:iso(t.due)}:d&&(d.next_action||d.next_follow_up)?{kind:'deal' as const,id:d.id as number,title:(d.next_action??'Follow up') as string,dueAt:iso(d.next_follow_up)}:null};
}
