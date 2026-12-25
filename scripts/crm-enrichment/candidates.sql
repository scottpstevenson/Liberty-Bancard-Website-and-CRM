-- One row per CRM business. Never use a registered office as operating evidence.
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
