import { sql } from "drizzle-orm";
import { contactSuppressedSql } from "./canonical-contact-suppression";

const states = "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|DC District of Columbia|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming";
export const usStates = Object.fromEntries(states.split("|").flatMap(entry => [
  [entry.slice(0,2),entry.slice(0,2)], [entry.slice(3).toUpperCase(),entry.slice(0,2)]
]));
const stateMap = sql.raw(`'${JSON.stringify(usStates)}'::jsonb`);
export const region = sql`(${stateMap}->>upper(trim(b.state)))`;
export const domestic = sql`${region} IS NOT NULL AND upper(trim(b.country)) IN ('US','USA','UNITED STATES','UNITED STATES OF AMERICA')
  AND b.record_class='canonical' AND lower(b.status) NOT IN ('customer','closed','inactive','merged')
  AND EXISTS (SELECT 1 FROM sfp_programs WHERE is_active AND taxonomy_version=2)`;
export const prior = sql`(c.id IN (SELECT l.contact_id FROM outbound_send_log l JOIN follow_up_sequences q ON q.id=l.sequence_id
  WHERE q.sequence_family LIKE 'sfp-v2-cold-%' AND l.sent_at IS NOT NULL AND l.contact_id IS NOT NULL)
  OR lower(trim(c.email)) IN (SELECT lower(trim(l.to_address)) FROM outbound_send_log l JOIN follow_up_sequences q ON q.id=l.sequence_id
  WHERE q.sequence_family LIKE 'sfp-v2-cold-%' AND l.sent_at IS NOT NULL AND l.to_address IS NOT NULL))`;
export const candidate = sql`${domestic}
  AND (nullif(trim(c.state),'') IS NULL OR (${stateMap}->>upper(trim(c.state)))=${region})
  AND c.archived_at IS NULL AND c.bounced_at IS NULL AND c.bounce_date IS NULL AND c.contact_bounced_at IS NULL
  AND c.email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
  AND lower(trim(c.email)) !~ '^(no-?reply|donotreply|abuse|postmaster|mailer-daemon|privacy|support|webmaster)@'
  AND NOT ${sql.raw(contactSuppressedSql("c"))}
  AND c.opt_out_status IS DISTINCT FROM 'opted_out' AND c.unsubscribe_status IS DISTINCT FROM 'unsubscribed'
  AND c.complaint_status IS DISTINCT FROM 'reported' AND coalesce(c.bounce_status,'none')='none'
  AND lower(coalesce(c.status,'')) NOT IN ('customer','client','won','inactive','merged')
  AND EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.business_id=b.id
    AND d.decision='verified' AND d.superseded_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM contact_business_link_decisions d WHERE d.contact_id=c.id AND d.business_id<>b.id
    AND d.decision='verified' AND d.superseded_at IS NULL)
  AND lower(trim(c.email)) NOT IN (SELECT lower(trim(email)) FROM contacts WHERE email IS NOT NULL GROUP BY 1 HAVING count(*)>1)
  AND b.id NOT IN (SELECT owner.business_id FROM deals deal JOIN contacts owner ON owner.id=deal.contact_id
    WHERE owner.business_id IS NOT NULL AND lower(deal.stage) NOT IN ('lost','closed lost','disqualified'))
  AND NOT ${prior}`;

// A staged value must match a verified CRM address on the same business.
// Bytea concatenation mirrors seal("email", value), including the NUL separator.
export function stagedScope(alias: "f"|"free_discovery_candidates") {
  const f=sql.raw(alias);
  return sql`${f}.id IN (WITH eligible AS MATERIALIZED (
    SELECT c.id,b.id bid,encode(sha256(convert_to('email','UTF8')||decode('00','hex')||convert_to(lower(trim(c.email)),'UTF8')),'hex') token
    FROM contacts c JOIN businesses b ON b.id=c.business_id WHERE ${candidate})
    SELECT staged.id FROM free_discovery_candidates staged JOIN eligible e ON staged.business_id=e.bid
      AND staged.normalized_value_hash=e.token AND (staged.contact_id IS NULL OR staged.contact_id=e.id)
      WHERE staged.field='email')`;
}
export const floridaFirst = sql`(row_number() OVER (PARTITION BY (region='FL') ORDER BY id)-1)
  / CASE WHEN region='FL' THEN 4 ELSE 1 END, (region='FL') DESC,id`;
export const proofPurpose="sfp_national_proof_v1";
export const safeToValidate = sql`(SELECT count(*)>0 AND bool_and(status IS NOT DISTINCT FROM 'paused')
  FROM follow_up_sequences WHERE sequence_family LIKE 'sfp-v2-cold-%')
  AND NOT EXISTS (SELECT 1 FROM sequence_enrollments e JOIN follow_up_sequences q ON q.id=e.sequence_id
    WHERE q.sequence_family LIKE 'sfp-v2-cold-%' AND e.status='active')
  AND (SELECT value #>> '{}' FROM system_settings WHERE key='outboundDailyEmailCap')='200'
  AND (SELECT daily_limit FROM sending_identities WHERE email_address='sales@meetlibertybancard.com')=30
  AND EXISTS (SELECT 1 FROM provider_controls WHERE provider='zerobounce' AND enabled AND circuit_state='closed')`;

// Same legacy bootstrap as canonical preparation, fenced to the selected address.
export function initializeNationalAddress(id:number,business:number,token:string){
  return sql`UPDATE contacts SET email_mutation_generation=1,email_token_hash=${token}
    WHERE id=${id} AND business_id=${business} AND email_mutation_generation=0
      AND (email_token_hash IS NULL OR email_token_hash=${token})
      AND encode(sha256(convert_to(lower(trim(email)),'UTF8')),'hex')=${token}
    RETURNING email_mutation_generation`;
}
