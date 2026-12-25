export const queries = {
  "candidates": String.raw`-- One row per CRM business. Never use a registered office as operating evidence.
with obs as materialized (
 select payload->'rawSourceRow' r,observed_at
 from cro03_source_observations where payload->'rawSourceRow' ? 'business_status'
), latest as materialized (
 select distinct on (r->>'place_id') r->>'place_id' place,r,observed_at
 from obs where nullif(trim(r->>'place_id'),'') is not null
 order by r->>'place_id',observed_at desc nulls last,
 (r->>'business_status'='OPERATIONAL') asc nulls first,md5(r::text)
), places as materialized (
 select id,google_place_id place from businesses where nullif(trim(google_place_id),'') is not null
 union select business_id,google_place_id from business_locations where nullif(trim(google_place_id),'') is not null
), unique_places as (
 select id,min(place) place from
 (select *,count(*) over(partition by place) owners from places) p
 group by id having count(*)=1 and max(owners)=1
), links as materialized (
 select d.source_id, d.live,case when mapped.method is not null then 'corroborated' else d.decision end decision,d.reason,d.leadership,d.name_match,c.website,c.email,
 c.first_name,c.last_name,c.is_decision_maker,c.status,c.existing_merchant_customer,
 unnest(array[mapped.bid,c.business_id,a.branch_business_id]) id
 from crm_directory_v2 d join contacts c on c.id=d.source_id join crm_evidence_contacts_v3 mapped on mapped.id=c.id
 left join crm_affiliations_v1 a on a.contact_id=c.id
 where d.kind='contact'
), held_links as materialized (
 select distinct unnest(array[c.business_id,d.company_id,d.suggested_id,a.branch_business_id,a.suggested_id]) id
 from contacts c join crm_directory_v2 d on d.kind='contact' and d.source_id=c.id
 left join crm_affiliations_v1 a on a.contact_id=c.id
 where c.existing_merchant_customer or c.do_not_contact or c.do_not_auto_contact or c.opted_out_email
 or c.suppression_reason is not null or c.archived_at is not null or a.scope='held' or not d.live
 or d.decision in ('ambiguous','conflict','excluded')
 or c.id in (select contact_id from deals where stage is distinct from 'Closed Lost')
 or c.id::text in (select source_id from staff_test_records where source_kind in ('contacts','contact'))
 or lower(trim(c.email)) in (select normalized_email from consent_subjects where id in
   (select subject_id from consent_subject_global_suppressions where is_suppressed union
    select subject_id from consent_subject_channel_states where permission_state='withdrawn'))
), people as (
 select id,bool_or(live and decision in ('existing','exact location','corroborated')) linked,
 bool_or(live and decision in ('existing','exact location','corroborated') and
 (leadership or is_decision_maker) and length(trim(first_name))>1 and length(trim(last_name))>1) leader,
 bool_or(live and reason='reviewable' and (leadership or is_decision_maker) and name_match) contactable,
 bool_or(reason in ('customer or deal','suppressed or bounced') or decision in ('conflict','ambiguous','excluded')
 or existing_merchant_customer or not live or lower(status) in ('customer','client','won','inactive','merged')) held,
 bool_or(nullif(trim(website),'') is not null or (email like '%@%' and lower(split_part(email,'@',2)) not in
 ('gmail.com','yahoo.com','outlook.com','icloud.com','hotmail.com','aol.com'))) retained
 from links where id is not null group by 1
), unique_hosts as (
 select hostof(website_domain) host,min(id) bid from businesses where website_domain is not null
 group by 1 having count(*)=1
), potential as materialized (
 select h.bid,c.id cid,d.reason,d.decision,d.company_id,d.suggested_id,c.business_id,c.city,c.company_name,c.phone
 from contacts c join crm_directory_v2 d on d.kind='contact' and d.source_id=c.id
 join unique_hosts h on h.host=lower(trim(split_part(c.email,'@',2)))
 where d.live and (d.leadership or c.is_decision_maker)
 and length(trim(c.first_name))>1 and length(trim(c.last_name))>1
 and h.host not in ('gmail.com','outlook.com','hotmail.com','aol.com','icloud.com','yahoo.com','live.com','msn.com','proton.me')
 and d.decision in ('unlinked','review') and d.reason='reviewable'
 and c.id::text not in (select source_id from staff_test_records where source_kind in ('contact','contacts') and source_id is not null)
 and not exists(select from deals where contact_id=c.id and stage is distinct from 'Closed Lost')
), suggestions as (
 select distinct b.id from potential x join businesses b on b.id=x.bid
 where coalesce(x.suggested_id,b.id)=b.id and coalesce(x.business_id,b.id)=b.id and x.company_id is null
 and (tel(x.phone)=tel(b.main_phone) or (norm(x.company_name)=norm(b.canonical_name) and norm(x.city)=norm(b.city)))
), evidence as materialized (
 select b.id,b.record_class,trim(b.canonical_name) name,trim(b.city) city,trim(b.state) state,
 b.country,b.status,b.do_not_visit,b.effective_vertical_status,b.main_email,
 tel(b.main_phone) phone,nullif(trim(b.street_address),'') street,p.place,m.industry,m.basis industry_source,m.non_maps,m.closed,m.linked as link_count,m.leaders as leader_count,
 nullif(trim(b.website_domain),'') is not null website,
 s.id is not null suggested,coalesce(c.linked,false) linked,coalesce(c.leader,false) leader,coalesce(c.contactable,false) contactable,
 (coalesce(c.held,false) or k.id is not null) held,coalesce(c.retained,false) or nullif(trim(l.r->>'website'),'') is not null
 or nullif(trim(l.r->>'domain'),'') is not null retained,
 l.r->>'business_status' listing,l.observed_at,l.r->>'state' listing_state,
 norm(b.city)=norm(l.r->>'city') city_ok,
 tel(b.main_phone)=tel(l.r->>'phone') and tel(b.main_phone) !~ '^[0-9]{3}55501[0-9]{2}$|^([0-9])\1{9}$' phone_ok,
 b.street_address ~ '^[0-9]+ ' and b.street_address !~* 'P[.]? *O[.]? *BOX'
 and length(norm(b.street_address))>=6 and (norm(l.r->>'street')=norm(b.street_address)
 or norm(l.r->>'address') like norm(b.street_address)||'%') street_ok,
 norm(b.canonical_name)=norm(l.r->>'name') name_ok,
 count(*) over(partition by tel(b.main_phone)) phones,
 count(*) over(partition by norm(b.street_address),norm(b.city)) streets
 from businesses b left join unique_places p using(id) left join latest l using(place)
 left join held_links k using(id) left join people c using(id) left join suggestions s using(id) join crm_evidence_businesses_v3 m on m.id=b.id
)
select e.*,case when phones=1 then 1 when streets=1 then 2 else 3 end tier,
 (record_class='canonical' and country='US' and not do_not_visit and status='new' and not held
 and coalesce(effective_vertical_status,'') not in ('excluded','conflicting')

 and not exists(select from sfp_identity_quarantines q where q.business_id=e.id and cleared_at is null)
 and not exists(select from bound h where h.bid=e.id and nullif(trim(h.host),'') is not null)
 and not exists(select from sdr_merchants m where m.business_id=e.id and (nullif(trim(m.website),'') is not null or nullif(trim(m.domain),'') is not null))
 and not exists(select from free_discovery_candidates f where f.business_id=e.id and f.field like '%website%')
 and not exists(select from selected h where h.bid=e.id and h.status <> 'missing_evidence')
 and not exists(select from crm_pilot_queue q where q.bid=e.id and q.reserved_at is not null)
 ) as available
from evidence e order by contactable desc,leader desc,suggested desc,linked desc,tier,name_ok desc nulls last,id
`,
  "current": String.raw`-- Positive allowlist. Exclude even expired search memory for this first pilot.
select b.id from businesses b join jsonb_to_recordset($1::jsonb) t(id int,name text,city text,state text)
 on b.id=t.id and trim(b.canonical_name)=t.name and trim(b.city)=t.city and upper(trim(b.state))=t.state
where b.record_class='canonical' and b.country='US' and not b.do_not_visit and b.status='new'
 and nullif(trim(b.website_domain),'') is null and nullif(trim(b.main_email),'') is null
 and not exists(select from sdr_merchants m where m.business_id=b.id and
  (m.last_serper_checked_at is not null or nullif(trim(m.domain),'') is not null or nullif(trim(m.website),'') is not null))
 and not exists(select from provider_operations o where o.provider='serper' and o.target_fingerprint='business:'||b.id::text)
 and not exists(select from sfp_identity_quarantines q where q.business_id=b.id and cleared_at is null)
 and not exists(select from serper_contact_page_lookups where business_id=b.id) and not exists(select from sfp_serper_lookup_memory m where m.business_id=b.id)
 and not exists(select from sfp_stage_items i left join provider_operations o on o.id=i.provider_operation_id
   where i.business_id=b.id and (o.provider='serper' or i.provider='serper'))
 and not exists(select from contacts c where c.business_id=b.id and
  (c.existing_merchant_customer or c.do_not_contact or c.do_not_auto_contact or c.opted_out_email
   or c.suppression_reason is not null or c.archived_at is not null or nullif(trim(c.website),'') is not null
   or exists(select from deals d where d.contact_id=c.id and d.stage is distinct from 'Closed Lost')))
`,
  "reconcile": String.raw`-- Runs inside an isolated clone transaction. Only derived IDs, labels and flags persist.
create function pg_temp.brand(v text) returns text language sql immutable as $$
 select norm(regexp_replace(trim(lower(v)), '([ ,]+(l[.]?l[.]?c|incorporated|inc|corp|corporation|ltd)[.]?)+$','','i'))
$$;
create function pg_temp.streetkey(v text) returns text language sql immutable as $$
 select case when trim(v) ~ '^[0-9]+ ' and length(norm(v))>=6 then
 norm(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
 lower(v),'\mstreet\M','st','g'),'\mroad\M','rd','g'),'\mavenue\M','ave','g'),'\mboulevard\M','blvd','g'),'\mdrive\M','dr','g'),'\msuite\M','ste','g')) end
$$;
create function pg_temp.businesshost(v text) returns text language sql immutable as $$
 select case when h ~ '^[a-z0-9.-]+[.][a-z]{2,}$' and h !~ '(^|[.])(gmail|hotmail|yahoo|aol|icloud|outlook|msn|protonmail|live|facebook|instagram|linkedin|google|yelp|mapquest|yellowpages|bizapedia|linktr|godaddy|wixsite|square|wordpress|dnb|sunbiz|bbb|libertybancard)[.]' and h !~ '[.](gov|internal|example|invalid)$' then h end from (select hostof(v) h) a
$$;
create function pg_temp.validphone(v text) returns text language sql immutable as $$
 select case when tel(v) !~ '^[0-9]{3}55501[0-9]{2}$|^([0-9])\1{9}$|1234567$' then tel(v) end
$$;
create function pg_temp.sector(v text) returns text language sql immutable as $$
 select case
 when t='auto' then 'Automotive'
 when t in ('e-commerce','ecommerce') then 'E-commerce'
 when t in ('food & beverage','food/beverage','food and beverage') then 'Food and beverage'
 when t in ('legal','professional services','accounting') then 'Professional services'
 when t ~ '\mautomotive repair\M' then 'Auto repair'
 when t ~ '\m(auto parts|tire store|car dealer|automotive|automobile|motor vehicle)\M' then 'Automotive'
 when t ~ '\m(auto repair|car repair|truck repair|tire repair|transmission shop|collision repair|auto body|oil change|mechanic)\M' then 'Auto repair'
 when t ~ '\m(restaurant[s]?|cafe|pizzeria|taqueria|steakhouse|diner|bistro|sandwich shop|coffee shop|sushi bar|pizza delivery|pizza takeaway|food truck)\M' then 'Restaurants'
 when t ~ '\m(store|retail|supermarket|grocery|boutique|liquor shop|gift shop|florist|jeweler|convenience market)\M' then 'Retail'
 when t ~ '\m(medical spa|med spa|medspa)\M' then 'Medical spas'
 when t ~ '\m(dentist|dental|hospital|orthodontist|healthcare|clinic|chiropractor|podiatrist|optometrist|physician|surgeon|physical therapy)\M' then 'Healthcare and dental'
 when t ~ '\m(hair salon|beauty salon|spa|nail salon|barber shop|barbershop|waxing)\M' then 'Salons and spas'
 when t ~ '\m(fitness|gym|yoga|pilates|martial arts)\M' then 'Fitness and recreation'
 when t ~ '\m(plumbing|electrician|contractor|construction|roofing|hvac|landscaping|painter)\M' then 'Construction and trades'
 when t ~ '\m(hotel|motel|resort|hospitality|lodging)\M' then 'Hospitality'
 when t ~ '\m(bakery|catering|brewery|beverages)\M' then 'Food and beverage'
 when t ~ '\m(insurance|financial services|banking|mortgage)\M' then 'Finance and insurance'
 when t ~ '\m(marketing|advertising|media production|graphic design|public relations)\M' then 'Marketing and media'
 when t ~ '\m(technology|software|telecommunications|it services)\M' then 'Technology'
 when t ~ '\m(education|school|daycare|child care)\M' then 'Education'
 when t ~ '\m(manufacturing|manufacturer|machinery)\M' then 'Manufacturing'
 when t ~ '\m(trucking|logistics|transportation)\M' then 'Transportation'
 when t ~ '\m(accounting|legal services|law firm|consulting|architecture)\M' then 'Professional services'
 when t ~ '\m(real estate|realty)\M' then 'Real estate' end
 from (select replace(lower(v),'_',' ') t) a
$$;
create temp table org on commit drop as
select b.id,pg_temp.brand(b.canonical_name) nm,norm(b.city) city,nullif(m.region,'Unknown') st,
 pg_temp.streetkey(b.street_address) street,pg_temp.validphone(b.main_phone) ph,
 pg_temp.businesshost(b.website_domain) host,pg_temp.businesshost(split_part(b.main_email,'@',2)) mail,
 b.record_class in ('canonical','production') and not b.do_not_visit and m.included
 and not exists(select from sfp_identity_quarantines q where q.business_id=b.id and cleared_at is null) usable,
 b.google_place_id place,m.industry old,m.industry_source src,
 case when lower(trim(b.vertical)) in ('auto','automotive') and
      'Auto repair' in (pg_temp.sector(b.industry_primary),pg_temp.sector(b.sub_vertical),pg_temp.sector(b.industry_secondary))
      then 'Auto repair'
      else coalesce(pg_temp.sector(b.vertical),pg_temp.sector(b.industry_primary),pg_temp.sector(b.sub_vertical),pg_temp.sector(b.industry_secondary)) end label,
 case when lower(b.canonical_name) ~ '\m(restaurant|pizzeria|steakhouse|taqueria|nail salon|hair salon|auto repair|auto body|plumbing|roofing|dental|retail store|grocery store|liquor store|supermarket|fitness center|barbershop)\M'
 then pg_temp.sector(b.canonical_name) end inferred,
 b.free_enrichment_completed_at is not null and (b.free_enrichment_evidence->>'processorSignalCount' ~ '^[1-9]' or b.free_enrichment_evidence->>'contactPageEmailCount' ~ '^[1-9]' or b.free_enrichment_evidence->>'jsonldEmailCount' ~ '^[1-9]') webproof
from businesses b join merchant_opportunities_v2 m on m.kind='business' and m.source_id=b.id;
create unique index on org(id);
create temp table person on commit drop as
select c.id,pg_temp.brand(c.company_name) nm,norm(c.city) city,nullif(m.region,'Unknown') st,pg_temp.streetkey(c.address) street,
 pg_temp.validphone(c.phone) ph,pg_temp.businesshost(c.website) host,pg_temp.businesshost(split_part(c.email,'@',2)) mail,
 d.company_id original,c.business_id direct,d.suggested_id suggested,d.decision,d.reason,d.live,
 d.leadership and length(trim(c.first_name))>1 and length(trim(c.last_name))>1 leader,
 m.industry old,pg_temp.sector(c.vertical) label,a.scope,
 d.live and d.decision in ('review','unlinked') and d.company_id is null and a.scope is distinct from 'parent'
 and v.contact_id is null and x.contact_id is null and s.source_id is null eligible
from contacts c join crm_directory_v2 d on d.kind='contact' and d.source_id=c.id
 join merchant_opportunities_v2 m using(kind,source_id) left join crm_affiliations_v1 a on a.contact_id=c.id
 left join (select distinct contact_id from contact_business_link_decisions where superseded_at is null) v on v.contact_id=c.id
 left join (select distinct contact_id from contact_business_link_dispositions where outcome='awaiting_review') x on x.contact_id=c.id
 left join (select distinct source_id from staff_test_records where source_kind in ('contact','contacts')) s on s.source_id=c.id::text;
create unique index on person(id);
analyze org; analyze person;
-- Require exact geography and independent corroboration. A name alone never assigns a company.
create temp table resolved on commit drop as
with pairs as (
 select c.id cid,b.id bid,case when c.nm=b.nm and c.ph=b.ph then 'name_phone'
 when c.nm=b.nm and c.street=b.street then 'name_street'
 when c.nm=b.nm and c.host=b.host and c.mail=b.host then 'name_domain'
 end method
 from person c join org b on c.city=b.city and c.st=b.st and c.nm=b.nm
 where c.eligible and length(c.nm)>=5 and c.nm not in ('unknown','notavailable','company','business','private','selfemployed')
 union all
 select c.id,b.id,'domain_phone_street' from person c join org b on c.host=b.host and c.ph=b.ph and c.street=b.street
 and c.city=b.city and c.st=b.st where c.eligible and c.mail=b.host and c.nm is null
), single_match as (
 select cid,min(bid) bid,min(method) method from pairs where method is not null group by cid having count(distinct bid)=1
)
select s.* from single_match s join org b on b.id=s.bid join person c on c.id=s.cid
where b.usable and coalesce(c.direct,b.id)=b.id and coalesce(c.suggested,b.id)=b.id
 and (b.host is null or c.host is null or c.host=b.host)
 and (c.street is null or b.street is null or c.street=b.street)
 and (c.ph is null or b.ph is null or c.ph=b.ph)
 and (c.mail is null or c.host is null or c.mail=c.host or (c.ph=b.ph and c.street=b.street))
 and not exists(select from contact_business_link_candidates x where x.contact_id=c.id and x.business_id<>b.id);
create unique index on resolved(cid);

-- Distinguish inherited registry labels, explicit classifications and suggestions.
create temp table profile on commit drop as
with raw as (
 select payload->'rawSourceRow' r,observed_at from cro03_source_observations
 where payload->'rawSourceRow' ? 'place_id'
), latest as (
 select distinct on(r->>'place_id') r->>'place_id' place,r from raw
 order by r->>'place_id',observed_at desc nulls last,(r->>'business_status'='OPERATIONAL') asc nulls first,md5(r::text)
), history as (
 select h.bid,min(v.sector) sector from bound h join org o on o.id=h.bid
 cross join lateral (values(pg_temp.sector(h.industry)),(pg_temp.sector(h.vertical))) v(sector)
 where h.geo_ok and (h.phone_ok or (h.host=o.host and o.host is not null)
 or (h.street=norm(o.street) and o.street is not null))
 group by h.bid having count(distinct v.sector)=1
), signals as (
 select b.id,b.old,b.src,b.label,b.inferred,b.usable,
 case when pg_temp.validphone(r->>'phone')=b.ph or pg_temp.brand(r->>'name')=b.nm
 then pg_temp.sector(r->>'category') end mapsector,h.sector,
 coalesce(b.host=b.mail and b.host is not null,false) domain_mail,
 coalesce(b.host is not null and b.webproof,false) site_evidence,
 b.street is not null and b.ph is not null and b.st is not null and b.city is not null address_phone,
 coalesce(b.host is not null and b.ph is not null and b.city is not null and b.st is not null,false) site_phone,
 coalesce((r->>'business_status') like 'CLOSED%',false) closed
 from org b left join latest l using(place) left join history h on h.bid=b.id
)
select *,case
 when not usable then old
 when old='Auto repair' then old
 when mapsector is not null and (old in ('Other','Unknown') or mapsector='Retail' or
 (mapsector='Auto repair' and old='Automotive')) then mapsector
 when old in ('Other','Unknown') or src in ('Saved Sunbiz classification','Inferred from name')
 then coalesce(label,sector,mapsector,case when old in ('Other','Unknown') then inferred end,old)
 when old='Automotive' and label='Auto repair' then label
 else old end industry
from signals;
create unique index on profile(id);
create temp table people_new on commit drop as
select p.id,p.old,p.original,coalesce(p.original,r.bid) bid,r.method,p.scope,p.live,p.leader,p.reason,
 case when not p.live then p.old
 when p.old in ('Unknown','Other') then coalesce(p.label,case when b.src not in ('Saved Sunbiz classification','Inferred from name') and b.industry not in ('Unknown','Other') then b.industry end,p.old)
 when p.old='Automotive' and p.label='Auto repair' then p.label
 else p.old end industry,
 p.host is not null and p.host=p.mail and p.host=o.host and p.nm=o.nm as domain_confirmed
from person p left join resolved r on r.cid=p.id
left join profile b on b.id=coalesce(p.original,r.bid) left join org o on o.id=b.id;
-- Separate local projections. No raw identifiers beyond record IDs.
create table if not exists crm_evidence_contacts_v3 as select * from people_new with no data;
create unique index if not exists crm_evidence_contacts_v3_pk on crm_evidence_contacts_v3(id);
delete from crm_evidence_contacts_v3;
insert into crm_evidence_contacts_v3 select * from people_new;
create table if not exists crm_evidence_businesses_v3(
 id int primary key, old text, industry text, basis text, non_maps boolean, closed boolean, linked int, leaders int);
delete from crm_evidence_businesses_v3;
insert into crm_evidence_businesses_v3
with links as (
 select bid,count(*) n,count(*) filter(where leader) leaders,bool_or(domain_confirmed and leader) leader_host
 from people_new where live and bid is not null group by bid
)
select b.id,old,industry,case when mapsector=industry then 'listing' when label=industry then 'business'
 when sector=industry then 'history' when inferred=industry and (old<>industry or src='Inferred from name') then 'name' else src end,
 usable and not closed and (domain_mail or site_evidence or address_phone or site_phone or coalesce(leader_host,false)),
 closed,coalesce(n,0),coalesce(leaders,0)
from profile b left join links on bid=b.id;
-- Do not count orphan contact groups as new confirmed businesses.
create temp table independent_groups on commit drop as
select min(n.industry) industry,count(*) contacts
from person p join people_new n using(id)
left join (select distinct host from org where host is not null) b on p.host=b.host
where n.bid is null and p.eligible and p.decision='unlinked' and p.direct is null and p.suggested is null
 and b.host is null and p.host=p.mail and p.ph is not null and length(p.nm)>=5
 and p.st is not null and p.city is not null and p.street is not null
group by p.nm,p.city,p.st,p.host,p.street having count(distinct n.industry)=1;

create table if not exists crm_evidence_groups_v3 (industry text primary key, groups_n int, contacts_n int);
delete from crm_evidence_groups_v3;
insert into crm_evidence_groups_v3 select industry,count(*),sum(contacts) from independent_groups group by 1;
`,
  "safeguards": String.raw`-- Single read-only statement. No CRM records returned.
select current_setting('transaction_read_only')='on' as readonly,
 s.enabled and s.state='closed' and p.enabled and p.circuit_state='closed' as enabled,
 -- With no canonical period the consumed counter is cumulative across months.
 -- Keep all pending reservations charged against the current gateway window.
 least(s.local_budget-s.window_calls-p.reserved_units,
       case when p.window_started_at is null and p.window_ends_at is null then
         coalesce(p.local_budget_units, s.local_budget)-s.window_calls-p.reserved_units
       when now() between p.window_started_at and p.window_ends_at then
         coalesce(p.local_budget_units, s.local_budget)-p.reserved_units-p.consumed_units
       else 0 end,
       coalesce(s.provider_balance,2147483647)) as remaining,
 (select count(*)>0 and bool_and(status is not distinct from 'paused') from follow_up_sequences
  where sequence_family like 'sfp-v2-cold-%') as paused,
 (select count(*)::int from sequence_enrollments e join follow_up_sequences q on q.id=e.sequence_id
  where q.sequence_family like 'sfp-v2-cold-%' and e.status='active') as active,
 (select (value #>> '{}')::int from system_settings where key='outboundDailyEmailCap') as account,
 (select daily_limit from sending_identities where email_address='sales@meetlibertybancard.com') as sender,
 (select count(*)::int from provider_operations o where o.provider='serper' and o.billing_state in ('ambiguous','reserved')
  and o.target_fingerprint !~ '^business:[1-9][0-9]*$' and not exists(select from sfp_stage_items i where i.provider_operation_id=o.id)) as unmapped
from serper_control s join provider_controls p on p.provider='serper' where s.id=1
`,
  "summary": String.raw`with b as (select industry,count(*) businesses,count(*) filter(where linked>0) businesses_with_contacts,
 count(*) filter(where leaders>0) businesses_with_named_leader,
 count(*)filter(where basis='name') name_only_labels from crm_evidence_businesses_v3 group by 1),
bo as (select old industry,count(*) businesses_before from crm_evidence_businesses_v3 group by 1),
c as (select industry,count(*) contacts,count(bid) linked_contacts,count(method) new_links,
 count(*) filter(where bid is null and scope='parent') parent_only,
 count(*)filter(where bid is null) without_direct_link from crm_evidence_contacts_v3 group by 1),
co as (select old industry,count(*) contacts_before,count(original) linked_before from crm_evidence_contacts_v3 group by 1)
select industry,coalesce(businesses_before,0) businesses_before,coalesce(businesses,0) businesses,
 coalesce(businesses_with_contacts,0) businesses_with_contacts,coalesce(businesses_with_named_leader,0) businesses_with_named_leader,
 coalesce(contacts_before,0) contacts_before,coalesce(contacts,0) contacts,coalesce(linked_before,0) linked_before,
 coalesce(linked_contacts,0) linked_contacts,coalesce(new_links,0) new_links,coalesce(parent_only,0) parent_only,
 coalesce(without_direct_link,0) without_direct_link,coalesce(name_only_labels,0) name_only_labels,coalesce(groups_n,0) contact_only_groups,coalesce(contacts_n,0) contacts_in_groups
 from b full join bo using(industry) full join c using(industry) full join co using(industry) full join crm_evidence_groups_v3 using(industry) order by businesses desc,industry
`,
} as const;
