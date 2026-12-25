-- Runs inside an isolated clone transaction. Only derived IDs, labels and flags persist.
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
