import {stateKey,streetKey} from "./directory-evidence";
// This projection never supplies a commercial decision, a location for marketing,
// a score or consent. Keep the directory's original location evidence intact.
export const createAffiliations = String.raw`
create materialized view public.crm_affiliations_v1 as
with companies as materialized (
 select id,canonical_name,lower(trim(city)) town,${stateKey("state")} st,
   nullif(regexp_replace(lower(canonical_name),'[^a-z0-9]','','g'),'') nm,
   nullif(regexp_replace(regexp_replace(lower(trim(website_domain)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') host,
   coalesce(do_not_visit,false) restricted,google_place_id,street_address,main_phone
 from businesses where record_class in ('canonical','production')
), brands as materialized (
 select host,min(nm) nm,min(canonical_name) label,bool_or(nullif(trim(google_place_id),'') is not null) place
 from companies where host like '%.%' group by host
 having count(distinct nm)=1 and count(nm)=count(*) and not bool_or(restricted)
), people as materialized (
 select c.id,c.business_id,c.archived_at is null and c.record_class='production' current_record,d.company_id,d.suggested_id,d.decision,d.live,d.domain_match,d.name_match,d.shared_email_group,
   lower(trim(c.email)) addr,lower(split_part(trim(c.email),'@',2)) host,
   nullif(regexp_replace(lower(c.company_name),'[^a-z0-9]','','g'),'') nm,
   lower(trim(c.city)) town,${stateKey("c.state")} st,
   lower(trim(concat_ws(' ',c.first_name,c.last_name))) person,
   nullif(regexp_replace(${streetKey('c.address','c.city','c.state')},'[^a-z0-9]','','g'),'') street,
   regexp_replace(regexp_replace(c.phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1') phone
 from crm_directory_v2 d join contacts c on c.id=d.source_id where d.kind='contact'
), rivals as materialized (
 select distinct p.id from people p join contact_business_link_candidates k on k.contact_id=p.id
 left join companies b on b.id=k.business_id where k.business_id is distinct from p.company_id and (p.nm,p.host) is distinct from (b.nm,b.host)
), screened as materialized (
 select p.*,b.label,b.place,
 case when p.live is not true or p.current_record is not true or staff.source_id is not null then 'excluded'
 when p.decision in ('conflict','ambiguous') or pending.contact_id is not null then 'location or review hold'
 when v.contact_id is not null and (v.decision is distinct from 'verified' or v.business_id is distinct from p.business_id) then 'prior decision'
 when r.id is not null then 'competing business'
 when p.domain_match is not true or p.host ~ '(^|[.])(yahoo[.]co[.]uk|me[.]com|proton(mail)?[.](com|me)|mail[.]com|comcast[.]net|att[.]net|bellsouth[.]net|verizon[.]net|msn[.]com|googlemail[.]com|cox[.]net|sbcglobal[.]net|godaddysites[.]com|wix[.]com|outlook[.]com|gmail[.]com)$' then 'corporate domain needed'
 when p.name_match is not true or p.shared_email_group is not null or length(p.person)<3 then 'personal mailbox needed'
 when b.nm is null or length(p.nm)<4 then 'shared or unknown company'
 when (p.business_id is not null and p.business_id is distinct from p.company_id) or r.id is not null or (coalesce(p.company_id,p.suggested_id) is not null and
 (orig.nm,orig.host) is distinct from (p.nm,p.host)) then 'competing business'
 end hold
 from people p left join brands b using(nm,host)
 left join companies orig on orig.id=coalesce(p.company_id,p.suggested_id)
 left join rivals r on r.id=p.id
 left join contact_business_link_decisions v on v.contact_id=p.id and v.superseded_at is null
 left join contact_business_link_dispositions pending on pending.contact_id=p.id and pending.outcome='awaiting_review'
 left join (select distinct source_id from staff_test_records where source_kind in ('contact','contacts')) staff on staff.source_id=p.id::text
), peers as (
 select nm,host,count(distinct person) persons,count(distinct addr) emails
 from screened where hold is null group by nm,host
), approved as materialized (
 select s.*,case when hold is null and (place or (persons>=2 and emails>=2))
 then s.nm||'@'||s.host end parent_key
 from screened s left join peers using(nm,host)
), sites as materialized (
 select b.id bid,l.id lid,b.nm,b.host,lower(trim(l.city)) town,${stateKey("l.state")} st,
   regexp_replace(${streetKey('l.street_address','l.city','l.state')},'[^a-z0-9]','','g') street,
   regexp_replace(regexp_replace(l.phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1') phone,l.google_place_id place
 from business_locations l join companies b on b.id=l.business_id where not b.restricted
 union all
 select id,null,nm,host,town,st,regexp_replace(${streetKey('street_address','town','st')},'[^a-z0-9]','','g'),
   regexp_replace(regexp_replace(main_phone,'[^0-9]','','g'),'^1([0-9]{10})$','\1'),google_place_id
 from companies where not restricted
), places as (
 select s.*,nullif(trim(place),'') distinct_place,x.phone_count from sites s
 left join (select phone,count(distinct coalesce(nullif(trim(place),''),'business:'||bid)) phone_count from sites where phone<>'' group by phone) x using(phone)
), local_matches as (
 select p.id,min(l.bid) bid,case when count(distinct l.lid)=1 then min(l.lid) end lid,
   bool_or(p.street=l.street and p.street ~ '^[0-9]' and length(p.street)>=6) by_street
 from approved p join places l using(nm,host,town,st)
 where p.parent_key is not null and p.town<>'' and p.st<>'' and (l.distinct_place is not null or (l.lid is null and p.company_id=l.bid and p.street=l.street and p.street ~ '^[0-9]' and length(p.street)>=6))
 and (p.company_id is null or p.company_id=l.bid)
 and ((p.street=l.street and p.street ~ '^[0-9]' and length(p.street)>=6)
 or (p.phone=l.phone and l.phone_count=1 and p.phone ~ '^[2-9][0-9]{9}$'
 and p.phone !~ '^([0-9])\1{9}$' and (p.street is null or p.street=l.street)))
 group by p.id having count(distinct l.distinct_place)<=1 and count(distinct l.bid)=1
)
select p.id contact_id,p.parent_key,case when parent_key is not null then p.label end parent_name,
 m.bid branch_business_id,m.lid branch_location_id,
 case when m.bid is not null then 'branch' when parent_key is not null then 'parent' else 'held' end scope,
 case when m.by_street then 'Local business and numbered street' when m.bid is not null then 'Local place and unique phone'
 when parent_key is not null then case when p.place then 'Corporate mailbox, website and place' else 'Corporate mailbox, website and distinct coworker' end
 else coalesce(p.hold,'additional evidence needed') end evidence,
 p.suggested_id,p.decision='review' and nullif(p.town,'')<>nullif(b.town,'') cross_city,transaction_timestamp() saved_at
from approved p left join local_matches m on m.id=p.id left join companies b on b.id=p.suggested_id
`;
