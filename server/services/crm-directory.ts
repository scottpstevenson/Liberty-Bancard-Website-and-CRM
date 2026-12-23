import { createMerchants } from "./merchant-opportunities";
// Versioned, additive migration. Only an explicit admin action builds this snapshot.
export const createDirectory = String.raw`
CREATE MATERIALIZED VIEW public.crm_directory_v1 AS
with people as materialized (select c.id,c.business_id,c.record_class,c.archived_at is not null archived,
 (c.archived_at is null
 and c.record_class='production') live,
 nullif(lower(trim(c.address)),'') street,
 nullif(lower(trim(c.city)),'') town,
 nullif(regexp_replace(regexp_replace(lower(trim(website)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') site,
 nullif(regexp_replace(lower(company_name),'[^a-z0-9]','','g'),'') nm,lower(trim(email)) addr,lower(split_part(trim(email),'@',2)) mail,(title ~* '\m(owner|founder|president|ceo|cfo|chief executive officer|chief financial officer|controller|managing partner|finance director|proprietor)\M'
 and title !~* '\m(assistant|former|vice|retired|product owner|project owner)\M') leader,upper(trim(state)) st,lower(trim(vertical)) industry,first_name,last_name,title, coalesce(c.existing_merchant_customer,false)
 or lower(coalesce(c.status,'')) in ('customer','client','won','inactive','merged')
 or c.id in(select contact_id from deals where contact_id is not null
 and coalesce(lower(stage),'') not in ('lost','closed lost','disqualified')) customer,coalesce(c.do_not_contact,false)
 or coalesce(c.do_not_auto_contact,false)
 or coalesce(c.opted_out_email,false)
 or c.suppression_reason is not null
 or c.bounced_at is not null
 or c.bounce_date is not null
 or c.contact_bounced_at is not null
 or coalesce(c.bounce_status,'none')<>'none'
 or coalesce(c.email_status,'') in ('invalid','unsafe','bounced','opted_out')
 or coalesce(c.opt_out_status,'')='opted_out'
 or coalesce(c.unsubscribe_status,'')='unsubscribed'
 or coalesce(c.complaint_status,'')='reported' flagged from contacts c),
biz as materialized (select id,record_class,record_class in ('canonical','production') real_row,
 nullif(lower(trim(street_address)),'') street,
 nullif(lower(trim(city)),'') town,
 nullif(trim(google_place_id),'') place_id,
 nullif(regexp_replace(regexp_replace(lower(trim(website_domain)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') site,
 nullif(regexp_replace(lower(canonical_name),'[^a-z0-9]','','g'),'') nm,upper(trim(state)) st from businesses) , blocked as (select distinct lower(trim(cs.normalized_email)) addr from consent_subjects cs left join consent_subject_global_suppressions gs on gs.subject_id=cs.id
 and gs.is_suppressed left join consent_subject_channel_states es on es.subject_id=cs.id
 and es.channel='email'
 and es.permission_state in ('withdrawn','suppressed') where gs.subject_id is not null
 or es.id is not null),
facts as materialized (select p.*,bool_or(customer
 and live) over(partition by site) known,
 bool_or(flagged) over(partition by addr) alias_block,
 case when addr<>'' then min(id) filter(where live) over(partition by addr) end address_group,
 count(*) filter(where live) over(partition by addr) repeats,addr ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
 and addr !~ '^(info|sales|support|hello|billing|contact|office|admin|service|team|help|reception|operations|marketing|manager|owner|no-?reply|abuse|postmaster|privacy|webmaster)@'
 and site=mail
 and site ~ '^[a-z0-9][a-z0-9.-]*[.][a-z]{2,}$'
 and site !~ '(^|[.])(gov|mil|edu|gmail.com|yahoo.com|outlook.com|hotmail.com|live.com|aol.com|icloud.com|facebook.com|instagram.com|linkedin.com|google.com|yelp.com|linktr.ee|wixsite.com|wordpress.com|weebly.com|godaddysites.com|square.site|business.site|tiktok.com|twitter.com|youtube.com)$' aligned,((length(trim(last_name))>=3
 and strpos(split_part(addr,'@',1),lower(trim(last_name)))>0)
 or (length(trim(first_name))>=3
 and strpos(split_part(addr,'@',1),lower(trim(first_name)))>0)) named,k.addr is not null denied from people p left join blocked k using(addr)),
-- Distinct place IDs (including missing vs known) never collapse.
locations as materialized (
 select *,min(id) over(partition by nm,site,st,town,street,place_id,
   case when real_row and length(nm)>=3 and site like '%.%' and st<>'' and town is not null
    and street ~ '[0-9]' then null else id end) root
 from biz
),
addresses as (
 select nm,site,st,town,street,min(root) candidate,count(distinct root) variants
 from locations where real_row and street ~ '[0-9]' and length(nm)>=3 and site like '%.%' and st<>''
 group by 1,2,3,4,5
),
brands as (
 select nm,site,st,min(root) suggestion,count(distinct root) branches
 from locations where real_row and length(nm)>=3 and site like '%.%' and st<>''
 group by 1,2,3
),
matches as materialized (
 select f.*,b.root existing,a.candidate,g.suggestion,
 case when not live or live is null then 'excluded'
 when business_id is not null and (b.root is null or b.site<>f.site or
    (a.variants=1 and a.candidate<>b.root) or b.street<>f.street or b.town<>f.town or b.st<>f.st) then 'conflict'
 when b.root is not null then 'existing'
 when a.variants=1 then 'exact location'
 when g.branches>1 then 'ambiguous'
 when g.branches=1 then 'review'
 else 'unlinked' end decision
 from facts f left join locations b on b.id=f.business_id and b.real_row
 left join addresses a on (a.nm,a.site,a.st,a.town,a.street)=(f.nm,f.site,f.st,f.town,f.street)
 left join brands g on (g.nm,g.site,g.st)=(f.nm,f.site,f.st)
),
resolved as (
 select *,case when decision='existing' then existing when decision='exact location' then candidate end company_id,
 (case when leader then 40 else 0 end + case when named then 20 else 0 end +
 case when aligned then 30 else 0 end + case when decision in ('existing','exact location') then 10 else 0 end) score,
 case when decision='excluded' then 'outside active production'
 when flagged or denied or (addr<>'' and alias_block) then 'suppressed or bounced'
 when customer or (site is not null and known) then 'customer or deal'
 when decision in ('conflict','ambiguous') then decision
 when repeats>1 and addr<>'' then 'shared address'
 when aligned is not true or nm is null then 'insufficient evidence'
 else 'reviewable' end reason
 from matches
),
identities as (
 select *,coalesce('business:'||company_id,
 case when live and nm is not null and site like '%.%' and st<>'' and town is not null and street ~ '[0-9]'
 and decision not in ('conflict','ambiguous') then 'provisional:'||min(id) over(partition by live,nm,site,st,town,street) end,
 'contact:'||id) org
 from resolved
),
persons as (
 select *,min(id) over(partition by org,addr,lower(trim(first_name)),lower(trim(last_name)),
 case when live and aligned and named and trim(first_name)<>'' and trim(last_name)<>'' then null else id end) root
 from identities
),
ranked as materialized (
 select *,row_number() over(partition by org,reason order by score desc,id) org_rank,
 row_number() over(partition by site,reason order by score desc,id) site_rank
 from persons
),
best as (
 select company_id,max(score) best_score,min(id) filter(where reason='reviewable' and org_rank=1) contact
 from ranked where company_id is not null group by 1
)
select 'contact'::text kind,id source_id,record_class,archived,live,root representative_id,org,
 company_id,case when decision='review' then suggestion end suggested_id,decision,reason,score,
 coalesce(leader,false) leadership,coalesce(named,false) name_match,coalesce(aligned,false) domain_match,
 reason='reviewable' and org_rank=1 company_pick,reason='reviewable' and site_rank=1 site_pick,
 case when reason='reviewable' and org_rank=1 then id end primary_contact,
 case when live and repeats>1 then address_group end shared_email_group,
 1 rule_version,transaction_timestamp() scored_at
from ranked
union all
select 'business',id,record_class,false,real_row,root,'business:'||root,root,null,
 case when root=id then 'distinct' else 'same location' end,
 case when not real_row then 'excluded' when contact is null then 'no reviewable contact' else 'has primary' end,
 coalesce(best_score,0),null,null,null,false,false,contact,null,1,transaction_timestamp()
from locations left join best on company_id=root
`;

import type { Pool } from "pg";

export async function saveDirectory(pool: Pool, scheduled=false) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await client.query("SET LOCAL statement_timeout = '180s'");
    await client.query("SET LOCAL lock_timeout = '4s'");
    const { rows: [state] } = await client.query(
      "SELECT pg_try_advisory_xact_lock(261222, 912) AS acquired, to_regclass('public.crm_directory_v1') AS saved, to_regclass('public.merchant_opportunities_v1') AS merchants"
    );
    if (!state.acquired || (scheduled && (!state.merchants || (await client.query(
      "select 1 from public.merchant_opportunities_v1 where saved_at>now()-interval '6 hours' limit 1"
    )).rowCount))) {
      await client.query("ROLLBACK");
      return false;
    }
    if (state.saved) {
      await client.query("REFRESH MATERIALIZED VIEW CONCURRENTLY public.crm_directory_v1");
    } else {
      await client.query(createDirectory);
      await client.query("CREATE UNIQUE INDEX crm_directory_v1_source ON public.crm_directory_v1(kind,source_id)");
    }
    if (state.merchants) {
      await client.query("REFRESH MATERIALIZED VIEW CONCURRENTLY public.merchant_opportunities_v1");
    } else {
      await client.query(createMerchants);
      await client.query("CREATE UNIQUE INDEX merchant_sources_v1 ON public.merchant_opportunities_v1(kind,source_id)");
      await client.query("CREATE UNIQUE INDEX merchant_picks_v1 ON public.merchant_opportunities_v1(host) WHERE pick");
      await client.query("CREATE INDEX merchant_saved_v1 ON public.merchant_opportunities_v1(saved_at)");
    }
    const { rows: [check] } = await client.query(`
      SELECT count(*) filter(where kind='contact')=(select count(*) from public.contacts)
        and count(*) filter(where kind='business')=(select count(*) from public.businesses)
        and count(*)=(select count(*) from public.merchant_opportunities_v1 where score between 0 and 100
          and (not pick or (queue='reviewable' and included and host is not null)))
        and count(*) filter(where score is null or score not between 0 and 100)=0 as complete
      FROM public.crm_directory_v1`);
    if (!check.complete) throw new Error("Incomplete CRM snapshot");
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

export const directorySummary = `
select max(scored_at) as saved,
count(*) filter(where kind='contact') contacts,
count(*) filter(where kind='business') businesses,
count(*) filter(where kind='contact' and live) active,
count(*) filter(where kind='business' and live) in_scope,
count(*) filter(where kind='business' and live and representative_id=source_id) locations,
count(*) filter(where kind='contact' and live and representative_id=source_id) people,
count(*) filter(where kind='contact' and company_id is not null) linked,
count(*) filter(where decision='exact location') matched,
count(*) filter(where decision='review') suggested,
count(distinct shared_email_group) shared_emails,
count(*) filter(where kind='contact' and archived) archived,
count(*) filter(where kind='business' and record_class='canonical') canonical,
count(*) filter(where decision in ('ambiguous','conflict')) uncertain,
count(*) filter(where reason='reviewable') reviewable,
count(*) filter(where company_pick and company_id is not null) with_primary,
count(*) filter(where site_pick) websites,
count(*) filter(where site_pick and leadership and name_match) priority
from public.crm_directory_v1`;

export const directoryFilters = {
  websites: 'site_pick',
  priority: 'site_pick and leadership and name_match',
  matched: "decision='exact location'",
  linked: "kind='contact' and company_id is not null",
  holds: "decision in ('conflict','ambiguous','review')",
  shared: 'shared_email_group is not null',
  duplicates: 'source_id<>representative_id',
  businesses: "kind='business' and live",
  people: "kind='contact' and live",
  excluded: "live is not true",
} as const;

export function directoryPage(view: keyof typeof directoryFilters) {
  const filter = directoryFilters[view];
  return `
        select summary.*, (select coalesce(json_agg(item),'[]') from (
          select d.kind,d.source_id,d.representative_id,d.company_id,d.suggested_id,d.decision,d.reason,
            d.score,d.leadership,d.name_match,d.domain_match,d.primary_contact,d.record_class,d.shared_email_group,
            case when d.kind='business' then b.canonical_name else concat_ws(' ',c.first_name,c.last_name,c.company_name) end label
          from (select * from public.crm_directory_v1 where ${filter}
            order by score desc,kind,source_id limit 26 offset $1) d
          left join public.contacts c on d.kind='contact' and c.id=d.source_id
          left join public.businesses b on d.kind='business' and b.id=d.source_id
          order by d.score desc,d.kind,d.source_id
        ) item) items from (${directorySummary}) summary`;
}
