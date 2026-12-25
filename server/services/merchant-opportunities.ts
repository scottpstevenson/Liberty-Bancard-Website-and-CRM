import {coverageCase} from "./merchant-coverage";
import {noWork,priorityCase} from "./sales-priority";
import { syntheticQaIdentitySql } from "../../shared/synthetic-qa-identity";

// Only closed, versioned rules are interpolated. Never pass request data into the view definition.
import {states,usableEmail,usablePhone} from "./directory-evidence";
export const createMerchants = String.raw`
create materialized view public.merchant_opportunities_v2 as
with states(input,abbr) as (values ${states}),
work as materialized (${noWork}),
raw as (
 select w.work_kind,w.work_source,w.due_at,coalesce(w.owner,/*owner*/null::text) action_owner,
   (d.kind='contact' and (lower(coalesce(c.status,'')) in ('inactive','merged') or d.source_id<>d.representative_id or a.evidence in ('excluded','competing business','prior decision','location or review hold')
     or (a.branch_business_id is not null and d.company_id is not null and a.branch_business_id<>d.company_id))) unsafe,
   coalesce(d.location_verified or a.scope in ('branch','parent'),false) verified,
   d.kind,d.source_id,coalesce(d.company_id,a.branch_business_id) company_id,d.domain_match,d.decision,d.reason,d.score identity_score,d.leadership,d.name_match,
   d.live and not coalesce(b.do_not_visit,false) and not (d.kind='contact' and ${syntheticQaIdentitySql("c")}) as included,
   coalesce(nullif(trim(c.company_name),''),b.canonical_name) company,
   v.label vertical,v.source industry_source,
   upper(coalesce(nullif(trim(b.state),''),trim(c.state))) state_key,
   nullif(regexp_replace(regexp_replace(lower(trim(coalesce(nullif(trim(c.website),''),b.website_domain))),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') host,
   case when c.is_decision_maker or d.leadership then 20 else 0 end role_points,
   case when lower(c.management_type)='independent' then 10 else 0 end ownership_points,
   case when b.free_enrichment_completed_at between now()-interval '90 days' and now()
     and (b.free_enrichment_evidence->>'contactPageEmailCount' ~ '^[1-9]' or b.free_enrichment_evidence->>'jsonldEmailCount' ~ '^[1-9]'
       or b.free_enrichment_evidence->>'processorSignalCount' ~ '^[1-9]') then 10 else 0 end site_points,
   coalesce(${usableEmail('c.email')},false) checkable,
   case when c.email_status='valid' and ${usableEmail('c.email')} and c.email_validation_updated_at between now()-interval '90 days' and now() then 10 else 0 end email_points,
   case when coalesce(nullif(trim(b.street_address),''),c.address) ~ '[0-9]' and coalesce(nullif(trim(b.city),''),nullif(trim(c.city),'')) is not null
    and coalesce(b.street_address,c.address) !~* '^ *(p[.]? *o[.]? *box|post office box)' then 5 else 0 end address_points,
   case when coalesce(c.phone_type,'') !~* 'fax|invalid|disconnected|do.not.call' and ${usablePhone('c.phone')} then 10
   when (d.location_verified or a.scope='branch') and ${usablePhone('b.main_phone')} then 5 else 0 end phone_points,
   coalesce(nullif(trim(c.monthly_volume),''),nullif(trim(c.estimated_processing_volume),'')) volume,
   case when nullif(trim(c.monthly_volume),'') is not null then 'Recorded'
        when nullif(trim(c.estimated_processing_volume),'') is not null then 'Estimate · '||coalesce(c.volume_confidence,'unknown') else 'Unknown' end basis,
   greatest(c.updated_at,b.updated_at) evidence_at
 from public.crm_directory_v2 d
 left join contacts c on d.kind='contact' and c.id=d.source_id
 left join crm_affiliations_v1 a on a.contact_id=c.id
 left join work w on w.contact_id=c.id
 left join businesses b on b.id=case when d.kind='business' then d.source_id else coalesce(d.company_id,a.branch_business_id) end
 left join public.crm_directory_v2 bd on bd.kind='business' and bd.source_id=d.company_id
 cross join lateral (
   select lower(trim(label)) label,source
   from (values
     (1,c.vertical,'Contact industry'),(2,b.vertical,'Business industry'),(3,b.industry_primary,'Primary industry'),
     (4,case when c.effective_vertical_status='mapped' then c.effective_vertical_id end,'Mapped contact'),
     (5,case when b.effective_vertical_status='mapped' then b.effective_vertical_id end,'Mapped business'),
     (6,bd.registry_vertical,'Saved Sunbiz classification'),(7,b.sub_vertical,'Business specialty'),
     (8,b.industry_secondary,'Secondary industry'),
     (9,case when 'other' in (lower(trim(c.vertical)),lower(trim(b.vertical)),lower(trim(b.industry_primary)),bd.registry_vertical) then 'other' else '' end,'Unclassified')
   ) options(priority,label,source)
   where priority=9 or lower(trim(label)) not in ('','unknown','unclassified','other','n/a','none','null')
   order by priority limit 1
 ) v
),
classified as (
 select raw.*,coalesce(abbr,'Unknown') region,
 case
 when vertical in ('','auto','automotive') and lower(company) ~ '\m(auto repair|auto body|automotive repair|collision repair|tire shop|transmission repair)\M' then 'Auto repair'
 when vertical='' and lower(company) ~ '\m(dentistry|dental|pediatrics|chiropractic|orthodontics)\M' then 'Healthcare and dental'
 when vertical='' and lower(company) ~ '\m(restaurant|pizzeria|steakhouse|taqueria)\M' then 'Restaurants'
 when vertical='' and lower(company) ~ '\m(plumbing|roofing|construction|hvac|electricians|landscaping)\M' then 'Construction and trades'
 when vertical='' and lower(company) ~ '\m(med spa|medspa|medical spa)\M' then 'Medical spas'
 when vertical='' and lower(company) ~ '\m(barbershop|nail salon|hair salon)\M' then 'Salons and spas'
 when vertical='' and lower(company) ~ '\m(pilates|yoga studio|fitness center)\M' then 'Fitness and recreation'
 when vertical ~ 'real estate|realty' then 'Real estate'
 when vertical ~ 'transportation|logistics|trucking' then 'Transportation'
 when vertical ~ 'med[ -]?spa|medical spa|aesthetic' then 'Medical spas'
 when vertical ~ 'auto repair|mechanic|collision|tire shop|body shop' then 'Auto repair'
 when vertical ~ '^auto( |$|/)|automotive' then 'Automotive'
 when vertical ~ 'dental|dentist|medical|health|clinic|chiro' then 'Healthcare and dental'
 when vertical ~ 'restaurant|cafe|food.service|pizzeria' then 'Restaurants'
 when vertical ~ 'construction|trade|plumb|hvac|roofer|roofing|electric|home service|cleaning' then 'Construction and trades'
 when vertical ~ 'retail|convenience|grocery|liquor' then 'Retail'
 when vertical ~ 'fitness|gym|yoga|recreation' then 'Fitness and recreation'
 when vertical ~ 'salon|beauty|spa|barber' then 'Salons and spas'
 when vertical ~ 'hotel|hospitality|lodging' then 'Hospitality'
 when vertical ~ 'e.?commerce' then 'E-commerce'
 when vertical ~ 'food|beverage' then 'Food and beverage'
 when vertical ~ 'professional|legal|accounting' then 'Professional services'
 when vertical in ('','unknown','unclassified') then 'Unknown' else 'Other' end industry,
 regexp_replace(lower(volume),'[,$[:space:]]','','g') cleaned
 from raw left join states on input=state_key
),
points as (
 select *,0 industry_points,0 volume_points,${priorityCase} action from classified
),
scored as materialized (
 select kind,source_id,company_id,decision,reason,identity_score,included,company,host,region,industry,
 case when (vertical='' and industry<>'Unknown') or (vertical in ('auto','automotive') and industry='Auto repair')
 then 'Inferred from name' else industry_source end industry_source,volume,basis,evidence_at,
 leadership and name_match as named_leader,role_points,ownership_points,site_points,email_points,address_points,phone_points,industry_points,volume_points,
 case when action='hold' then 0 else
   (case when verified then 30 else 0 end)+role_points+ownership_points+site_points+address_points+
   (case when domain_match then 5 else 0 end)+email_points+phone_points end rank_points,
 action,action_owner,due_at,
 case action when 'hold' then case when unsafe or not included then 'Identity or eligibility review' else reason end
 when 'ready' then case when email_points>0 then 'Verified affiliation and recently validated email' when phone_points=10 then 'Verified affiliation and contact phone' else 'Verified affiliation and business phone' end
 when 'check_email' then 'Confirm email before outreach'
 when 'research' then case when not verified then 'Verify business affiliation' else 'Confirm a usable contact channel' end
 else work_source end action_reason,
 case action when 'respond' then 1 when 'follow_up' then 2 when 'scheduled' then 3 when 'ready' then 4 when 'check_email' then 5 when 'research' then 6 else 7 end action_order,
 case when not included then 'excluded' when kind='business' then 'business'
 when decision in ('conflict','ambiguous') then 'match review'
 when reason='reviewable' then 'reviewable' else 'held' end queue
 from points
),
picks as (
 select distinct on(host) source_id from scored where queue='reviewable' and action in ('ready','check_email') and host is not null
 order by host,action_order,rank_points desc,named_leader desc nulls last,email_points desc,source_id
),
best as (
 select distinct on(company_id) company_id,source_id from scored where kind='contact' and action<>'hold' and company_id is not null
 order by company_id,action_order,due_at nulls last,rank_points desc,named_leader desc nulls last,source_id
)
select a.kind,a.source_id,a.company_id,a.decision,a.reason,a.identity_score,a.included,a.company,a.host,
 case when a.region='Unknown' then coalesce(t.region,'Unknown') else a.region end region,
 case when a.industry in ('Other','Unknown') and t.industry not in ('Unknown','Other') then t.industry else a.industry end industry,
 coalesce(t.volume,a.volume) volume,coalesce(t.basis,a.basis) basis,greatest(a.evidence_at,t.evidence_at) evidence_at,
 coalesce(t.named_leader,a.named_leader,false) named_leader,
 coalesce(t.role_points,a.role_points) role_points,coalesce(t.ownership_points,a.ownership_points) ownership_points,
 a.site_points,coalesce(t.email_points,a.email_points) email_points,greatest(a.address_points,t.address_points) address_points,
 coalesce(t.phone_points,a.phone_points) phone_points,
 case when a.industry in ('Other','Unknown') then greatest(a.industry_points,t.industry_points) else a.industry_points end industry_points,
 coalesce(t.volume_points,a.volume_points) volume_points,
 coalesce(t.rank_points,a.rank_points) score,coalesce(t.action,a.action) action,coalesce(t.action_order,a.action_order) action_order,
 coalesce(t.action_reason,a.action_reason) action_reason,coalesce(t.action_owner,a.action_owner) action_owner,coalesce(t.due_at,a.due_at) due_at,
 case when a.queue='business' and t.source_id is null then 'needs contact' else a.queue end queue,
 p.source_id is not null as pick,t.source_id as best_contact,transaction_timestamp() saved_at,8 rule_version,
 case when a.industry in ('Other','Unknown') and t.industry not in ('Unknown','Other') then 'Linked contact · '||t.industry_source else a.industry_source end industry_source
from scored a left join picks p on a.kind='contact' and p.source_id=a.source_id
left join best h on a.kind='business' and a.included and a.company_id=h.company_id
left join scored t on t.kind='contact' and t.source_id=h.source_id
`;

export const merchantSummary = `
 select industry,region,count(*) filter(where kind='contact') contacts,
 count(*) filter(where kind='business' and source_id=company_id) businesses,
 count(*) filter(where queue='needs contact' and source_id=company_id) uncovered,
 count(*) filter(where queue='reviewable') reviewable,
 count(*) filter(where pick) picks,count(*) filter(where pick and named_leader) leaders,
 count(*) filter(where pick and volume is not null) volumes,
 count(*) filter(where pick and email_points>0) validated,
 count(*) filter(where kind='contact' and action='ready') strong,
 count(*) filter(where kind='contact' and action='check_email') checks,
 max(saved_at) saved
 from public.merchant_opportunities_v2 where included group by industry,region order by industry,region`;

export const merchantQueues = {
  ranked:"m.pick",
  work:"m.kind='contact' and m.action in ('respond','follow_up','scheduled')",
  ready:"m.kind='contact' and m.action='ready'",
  check_email:"m.kind='contact' and m.action='check_email'",
  research:"m.kind='contact' and m.action='research'",
  leaders:"m.pick and m.named_leader",
  alternatives:"m.queue='reviewable' and not m.pick",
  matching:"m.decision in ('ambiguous','conflict','review')",
  missing:"m.queue='needs contact' and m.source_id=m.company_id",
  companies:"m.kind='business' and m.source_id=m.company_id",
  contacts:"m.kind='contact'",
} as const;

/** Every row in the view carries the same saved_at, so it identifies one refresh of the scores. */
export const merchantSavedAt = "select saved_at::text as saved from public.merchant_opportunities_v2 order by saved_at desc limit 1";

/** Picks the 51 rows first (one more than a page, to know whether there is a next one), then looks up their details.
 *  The contact lookup inside is only used by a text search; without one Postgres drops it from the plan. */
export function merchantPage(queue:keyof typeof merchantQueues) {
  return `with page as materialized (
  select m.*
  from public.merchant_opportunities_v2 m
  left join public.contacts c on c.id=case when m.kind='contact' then m.source_id else m.best_contact end
  where m.included and (${merchantQueues[queue]})
    and ($1::text='' or m.industry=$1) and ($2::text='' or m.region=$2)
    and ($3::text='' or strpos(lower(concat_ws(' ',m.company,m.host,c.first_name,c.last_name)),lower($3))>0)
  order by m.action_order,m.due_at nulls last,m.score desc,m.named_leader desc nulls last,m.kind,m.source_id limit 51 offset $4
  )
  select m.*,concat_ws(' ',c.first_name,c.last_name) person,c.title,c.phone,c.email_status,
  case when c.id is not null then ${coverageCase} end email_coverage, dns.status domain_status,dns.checked_at domain_checked_at,
  c.last_contacted_at,c.last_contact_channel,c.email_validation_updated_at,c.call_attempts,
  d.suggested_id,b.main_phone
  from page m
  left join public.contacts c on c.id=case when m.kind='contact' then m.source_id else m.best_contact end
  left join public.email_domain_checks dns on ${usableEmail('c.email')} and dns.domain=split_part(lower(trim(c.email)),'@',2)
  left join public.businesses b on b.id=m.company_id
  left join public.crm_directory_v2 d on d.kind=m.kind and d.source_id=m.source_id
  order by m.action_order,m.due_at nulls last,m.score desc,m.named_leader desc nulls last,m.kind,m.source_id`;
}
