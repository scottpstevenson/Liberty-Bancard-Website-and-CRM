import {createHash} from 'node:crypto';
import {sql} from 'drizzle-orm';
import {hashEmailToken} from '../provider-readiness-decision';
import {CommunicationError} from './recovery-store';
const rows=(r:any):any[]=>r.rows??[];
/** Freeze exact identities and their current restrictive consent state. This is
 * content-review evidence; it never claims recipients or authorizes delivery. */
export async function readExactAudienceReview(tx:{execute:(query:any)=>Promise<any>},preview:{id:number;eligible_count:number|null}){
 const members=rows(await tx.execute(sql`SELECT contact_id,subject_generation,to_char(subject_mutation_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS subject_mutation_at,normalized_email_token_hash,
  eligibility_decision,cr04_decision_id,readiness_model_version FROM campaign_preview_members
  WHERE preview_id=${preview.id} ORDER BY contact_id LIMIT 5001 FOR SHARE`));
 if(members.length>5000)throw new CommunicationError(409,'AUDIENCE_REVIEW_TOO_LARGE');
 if(preview.eligible_count!==members.length||members.some(m=>m.eligibility_decision!=='eligible'))throw new CommunicationError(409,'EXACT_AUDIENCE_INCOMPLETE');
 if(new Set(members.map(m=>m.contact_id)).size!==members.length)throw new CommunicationError(409,'EXACT_AUDIENCE_AMBIGUOUS');
 const bindings=[];
 for(const member of members){
  const contact=rows(await tx.execute(sql`SELECT id,email,email_mutation_generation,do_not_contact,do_not_auto_contact,
    email_status,consent_tier,archived_at,record_class,suppression_reason FROM contacts WHERE id=${member.contact_id} FOR SHARE`))[0];
  if(!contact||contact.archived_at||contact.record_class!=='production'||contact.do_not_contact||contact.do_not_auto_contact||contact.suppression_reason||
    ['opted_out','do_not_contact'].includes(contact.consent_tier)||['opted_out','unsubscribed','blocked','bounced','invalid','unsafe','do_not_mail','spam_trap','abuse'].includes(contact.email_status))
   throw new CommunicationError(409,'AUDIENCE_RECIPIENT_RESTRICTED');
  if(contact.email_mutation_generation!==member.subject_generation||hashEmailToken(contact.email)!==member.normalized_email_token_hash)
   throw new CommunicationError(409,'AUDIENCE_RECIPIENT_CHANGED');
  const subjects=rows(await tx.execute(sql`SELECT id,status FROM consent_subjects WHERE subject_type='contact' AND subject_record_id=${contact.id} FOR SHARE`));
  const policies=[];
  for(const subject of subjects){
   if(subject.status!=='active')throw new CommunicationError(409,'AUDIENCE_RECIPIENT_RESTRICTED');
   const states=rows(await tx.execute(sql`SELECT id,permission_state,source_event_id,to_char(updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS updated_at FROM consent_subject_channel_states
     WHERE subject_id=${subject.id} AND channel='email' AND purpose='outreach' ORDER BY id FOR SHARE`));
   const global=rows(await tx.execute(sql`SELECT is_suppressed,restriction_reason FROM consent_subject_global_suppressions WHERE subject_id=${subject.id} FOR SHARE`));
   if(states.some(s=>['withdrawn','suppressed'].includes(s.permission_state))||global.some(g=>g.is_suppressed))throw new CommunicationError(409,'AUDIENCE_RECIPIENT_RESTRICTED');
   policies.push({subjectId:subject.id,states,global});
  }
  bindings.push({contactId:member.contact_id,generation:member.subject_generation,emailTokenHash:member.normalized_email_token_hash,
   mutationAt:member.subject_mutation_at,decisionId:member.cr04_decision_id,readinessModelVersion:member.readiness_model_version,
   emailStatus:contact.email_status,consentTier:contact.consent_tier,policies});
 }
 return {hash:createHash('sha256').update(JSON.stringify(bindings)).digest('hex'),size:bindings.length,bindings};
}
