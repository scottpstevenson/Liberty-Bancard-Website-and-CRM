import { sql } from "drizzle-orm";
import { db } from "../db";
import { effectiveBusinessVerticalSql } from "@shared/effective-vertical";
import { relationshipReasonsSql } from "@shared/relationship-evidence-sql";
import { initializeNationalAddress, candidate, domestic, floridaFirst, prior, proofPurpose, region, safeToValidate } from "./sfp-national-scope";
import { businessLacksDbprLineageSql } from "./dbpr";
import { evaluateContactDecisions } from "./contactability";
import { isCanonicallySuppressed } from "./cro03/sfp-outreach-policy";
import { lockCommercialGraph } from "./commercial-graph-locks";
import { assertCanonicalPreparationDatabaseGuard } from "./canonical-recipient-preparation";
import { getSfpProviderReadiness,lockCurrentSfpRuntimeOwner } from "./cro03/sfp-provider-operations";

const rows=async (tx:any,query:ReturnType<typeof sql>)=>(await tx.execute(query)).rows;
const hash=sql`encode(sha256(convert_to(lower(trim(c.email)),'UTF8')),'hex')`;
const vertical=sql.raw(effectiveBusinessVerticalSql("b"));
// Use current policy-accepted classification first. New categories remain
// review-only until content exists. Never synthesize a campaign binding.
const inventory=sql`WITH matched AS MATERIALIZED (
 SELECT c.id,b.id business_id,${region} region,c.email_mutation_generation generation,${hash} token,
   ${prior} contacted, (${candidate} AND ${businessLacksDbprLineageSql(sql`b.id`)}) allowed,
   ${vertical} industry,
   concat_ws(' ',b.vertical,b.sub_vertical,b.canonical_name) ~*
    '\\m(restaurant|pizzeria|cafe|bistro|retail|boutique|liquor|convenience store|pet grooming|pet care|pet boarding|independent hotel|bed and breakfast|motor inn)\\M' expanded
 FROM contacts c JOIN businesses b ON b.id=c.business_id WHERE ${domestic} AND nullif(trim(c.email),'') IS NOT NULL
 AND EXISTS(SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.business_id=b.id
 AND d.decision='verified' AND d.superseded_at IS NULL)
), classified AS (
 SELECT *,EXISTS(SELECT 1 FROM sfp_programs p WHERE p.is_active AND industry=ANY(p.vertical_ids)) supported
 FROM matched
)`;
export async function nationalReport(){
 const [stats]=await rows(db,sql`${inventory}
 SELECT count(*)::int matched,count(*) FILTER(WHERE contacted)::int contacted,
 count(*) FILTER(WHERE allowed AND supported)::int screened,
 count(*) FILTER(WHERE allowed AND supported AND region='FL')::int florida,
 count(*) FILTER(WHERE allowed AND NOT supported AND expanded)::int review,
 count(*) FILTER(WHERE NOT contacted AND (allowed AND supported) IS NOT TRUE)::int held
 FROM classified`);
 const [proof]=await rows(db,sql`SELECT count(*)::int slots,
 count(*) FILTER(WHERE a.dispatch_marked_at IS NOT NULL AND i.terminal_code IS DISTINCT FROM 'fresh_address_receipt_reused' AND i.terminal_code IS DISTINCT FROM 'fresh_address_rejected')::int attempted,
 count(*) FILTER(WHERE i.state='completed' AND c.email_status='valid' AND c.email_token_hash=i.normalized_email_token_hash)::int valid,
 count(*) FILTER(WHERE i.state='completed' AND c.email_status='invalid')::int invalid,
 count(*) FILTER(WHERE i.state IS DISTINCT FROM 'completed')::int unresolved,
 count(*) FILTER(WHERE i.state='pending' AND i.attempt_count=0)::int remaining
 FROM system_settings s LEFT JOIN validation_intents i ON i.id=(s.value->>'intent')::uuid
 LEFT JOIN contacts c ON c.id=i.contact_id LEFT JOIN provider_attempts a ON a.operation_id=i.operation_id AND a.attempt_number=1
 WHERE s.key LIKE 'sfp-national-v1:%'`);
 return {...stats,...proof};
}

export async function nationalSelection(intent:string,id:number,token:string,tx:any=db){
 await assertCanonicalPreparationDatabaseGuard(tx);
 if(!await (await import("./cro03/south-florida-prospecting")).isSfpValidationPromotionEnabled()) return null;
 const [slot]=await rows(tx,sql`SELECT (value->>'business')::int bid FROM system_settings
 WHERE key='sfp-national-v1:'||${token} AND value->>'intent'=${intent}`);
 if(!slot) return null;
 if(tx!==db){
   await lockCommercialGraph(tx,[{type:"business",id:slot.bid},{type:"contact",id}],["contact_business","relationship"]);
   await tx.execute(sql`SELECT id FROM contacts WHERE id=${id} FOR UPDATE`);
   await tx.execute(sql`SELECT id FROM businesses WHERE id=${slot.bid} FOR UPDATE`);
 }
 const [current]=await rows(tx,sql`SELECT c.email FROM contacts c JOIN businesses b ON b.id=c.business_id
 JOIN validation_intents i ON i.contact_id=c.id AND i.id=${intent}::uuid
 JOIN contact_business_link_decisions d ON d.contact_id=c.id AND d.business_id=b.id AND d.decision='verified' AND d.superseded_at IS NULL
 LEFT JOIN contact_business_system_link_evidence proof ON proof.id=d.system_evidence_id
 WHERE c.id=${id} AND b.id=${slot.bid} AND ${hash}=${token} AND i.subject_generation=c.email_mutation_generation
 AND i.purpose=${proofPurpose} AND i.attempt_count=1 AND i.state='processing'
 AND (d.system_evidence_id IS NULL OR (proof.id IS NOT NULL AND
 ${sql.raw(relationshipReasonsSql("c.id","b.id","proof.source_link_id","proof.source_entity_id"))} <@ ARRAY['current_link_decision_exists']::text[]))
 AND ${candidate} AND ${safeToValidate}
 AND EXISTS(SELECT 1 FROM sfp_programs p WHERE p.is_active AND ${vertical}=ANY(p.vertical_ids))`);
 if(!current) return null;
 const decisions=await evaluateContactDecisions({contactId:id,businessId:slot.bid},tx);
 if(decisions.dataHygiene.status!=="eligible" || decisions.promotion.status!=="eligible") return null;
 return await isCanonicallySuppressed([token],tx,[current.email]) ? null : current;
}

// One admin action, one bounded manifest. Slots survive deletions and redeploys.
// Only the initiating request can execute these intents. No background retries.
export async function runNationalProof(){
 const {processValidationIntent,EMAIL_VALIDATION_POLICY_VERSION}=await import("./provider-readiness-control");
 if(!(await getSfpProviderReadiness("zerobounce")).ready) throw Error("PROVIDER_HELD");
 if(!await (await import("./cro03/south-florida-prospecting")).isSfpValidationPromotionEnabled()) throw Error("PROMOTION_HELD");
 const response=await fetch("https://api.zerobounce.net/v2/getcredits",{method:"POST",
   body:new URLSearchParams({api_key:process.env.ZEROBOUNCE_API_KEY!}),signal:AbortSignal.timeout(8000)});
 const balance=await response.json();
 if(!response.ok || !(Number(balance.Credits??balance.credits)>=25)) throw Error("CREDITS_HELD");
 const ids=await db.transaction(async tx=>{
   await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${proofPurpose}))`);
   await lockCurrentSfpRuntimeOwner(tx);
   if(!(await rows(tx,sql`SELECT 1 WHERE ${safeToValidate}`)).length) throw Error("PAUSE_OR_CAP_HELD");
   if((await rows(tx,sql`SELECT 1 FROM system_settings WHERE key LIKE 'sfp-national-v1:%' LIMIT 1`)).length) {
     const pending=await rows(tx,sql`SELECT i.id FROM system_settings s JOIN validation_intents i
       ON i.id::text=s.value->>'intent' WHERE s.key LIKE 'sfp-national-v1:%' AND i.purpose=${proofPurpose}
       AND i.state='pending' AND i.attempt_count=0 ORDER BY s.id LIMIT 25`);
     return pending.map((v:{id:string})=>v.id);
   }
   const targets=await rows(tx,sql`${inventory} SELECT * FROM classified x WHERE allowed AND supported
    AND NOT EXISTS(SELECT 1 FROM contact_email_prefilter pf WHERE pf.contact_id=x.id AND pf.email_token_hash=x.token AND pf.status IN ('dead_domain','bad_syntax','disposable'))
    AND NOT EXISTS(SELECT 1 FROM cr04_enrollment_intents old WHERE old.contact_id=x.id AND old.preparation_state IN ('pending_validation','ready_held'))
    AND NOT EXISTS(SELECT 1 FROM validation_intents v WHERE v.normalized_email_token_hash=x.token AND v.state IN ('pending','processing'))
    ORDER BY ${floridaFirst} LIMIT 25`);
   const result:string[]=[];
   for(const t of targets){
     if(Number(t.generation)===0){
       const [initialized]=await rows(tx,initializeNationalAddress(t.id,t.business_id,t.token));
       if(!initialized) continue;
       t.generation=initialized.email_mutation_generation;
     }
     if(!(Number(t.generation)>0)) continue;
     const [v]=await rows(tx,sql`INSERT INTO validation_intents(contact_id,normalized_email_token_hash,subject_generation,policy_version,purpose)
       VALUES(${t.id},${t.token},${t.generation},${EMAIL_VALIDATION_POLICY_VERSION},${proofPurpose}) ON CONFLICT DO NOTHING RETURNING id`);
     if(!v) continue;
     await tx.execute(sql`INSERT INTO system_settings(key,value) VALUES(${'sfp-national-v1:'+t.token},
       ${JSON.stringify({business:t.business_id,region:t.region,intent:v.id})}::jsonb)`);
     result.push(v.id);
   }
   return result;
 });
 for(const id of ids){
   await processValidationIntent(id,{nationalProof:true});
   const [row]=await rows(db,sql`SELECT state,terminal_code FROM validation_intents WHERE id=${id}::uuid`);
   if(!row || ['ambiguous_billing','provider_control_unavailable','canonical_target_selection_required','canonical_target_selection_stale'].includes(row.terminal_code)) break;
 }
 return nationalReport();
}
