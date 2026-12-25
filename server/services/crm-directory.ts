import {stateKey,streetKey,usableEmail,usablePhone} from "./directory-evidence";
import {noWork,openWork} from "./sales-priority";
import { createAffiliations } from "./crm-affiliations";
import { createMerchants } from "./merchant-opportunities";
import {syntheticQaIdentitySql} from "../../shared/synthetic-qa-identity";
// Versioned, additive migration. Only an explicit admin action builds this snapshot.
export const createDirectory = String.raw`
CREATE MATERIALIZED VIEW public.crm_directory_v2 AS
with registry as materialized (
 select a.business_id,
 case when count(distinct lower(trim(s.vertical)))=1 then min(lower(trim(s.vertical))) end vertical,
 case when count(distinct lower(trim(s.principal_address)))=1 then min(lower(trim(s.principal_address))) end street
 from sunbiz_bootstrap_claims a join sunbiz_entities s on s.id=a.sunbiz_entity_id
 join businesses b on b.id=a.business_id
 where a.status in ('created','matched_existing') and not coalesce(b.do_not_visit,false)
 and lower(trim(s.entity_name))=lower(trim(b.canonical_name))
 and lower(trim(s.principal_city))=lower(trim(b.city)) and upper(trim(s.principal_state))=upper(trim(b.state))
 group by a.business_id
), people as materialized (select c.id,c.business_id,c.record_class,c.archived_at is not null archived,
 (c.archived_at is null
 and c.record_class='production' and not ${syntheticQaIdentitySql("c")}
 and not exists(select 1 from staff_test_records t where t.source_kind='contact' and t.source_id=c.id::text)) live,
 ${streetKey("c.address","c.city","c.state")} street,
 (${usableEmail("c.email")} or (coalesce(c.phone_type,'') !~* 'fax|invalid|disconnected|do.not.call' and ${usablePhone("c.phone")})) channel,
 nullif(lower(trim(c.city)),'') town,
 nullif(regexp_replace(regexp_replace(lower(trim(website)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') site,
 nullif(regexp_replace(lower(company_name),'[^a-z0-9]','','g'),'') nm,lower(trim(email)) addr,lower(split_part(trim(email),'@',2)) mail,(title ~* '\m(owner|founder|president|ceo|cfo|chief executive officer|chief financial officer|controller|managing partner|finance director|proprietor)\M'
 and title !~* '\m(assistant|former|vice|retired|product owner|project owner)\M') leader,${stateKey("c.state")} st,lower(trim(vertical)) industry,first_name,last_name,title, coalesce(c.existing_merchant_customer,false)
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
biz as materialized (select b.id,r.vertical registry_vertical,coalesce(do_not_visit,false) restricted,record_class,record_class in ('canonical','production') real_row,
 ${streetKey("coalesce(nullif(trim(b.street_address),''),r.street)","b.city","b.state")} street,
 ${usablePhone("b.main_phone")} main_line,
 nullif(lower(trim(city)),'') town,
 nullif(trim(google_place_id),'') place_id,
 nullif(regexp_replace(regexp_replace(lower(trim(website_domain)),'^(https?://)?(www[.])?',''),'[/:?#].*$',''),'') site,
 nullif(regexp_replace(lower(canonical_name),'[^a-z0-9]','','g'),'') nm,${stateKey("b.state")} st from businesses b left join registry r on r.business_id=b.id) , blocked as (select distinct lower(trim(cs.normalized_email)) addr from consent_subjects cs left join consent_subject_global_suppressions gs on gs.subject_id=cs.id
 and gs.is_suppressed left join consent_subject_channel_states es on es.subject_id=cs.id
 and es.channel='email'
 and es.permission_state in ('withdrawn','suppressed') where gs.subject_id is not null
 or es.id is not null
 union select lower(trim(to_address)) from outbound_send_log
 where status='bounced' and nullif(trim(to_address),'') is not null),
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
 select nm,site,st,town,street,min(root) candidate,count(distinct root) variants,bool_or(restricted) restricted
 from locations where real_row and street ~ '[0-9]' and length(nm)>=3 and site like '%.%' and st<>''
 group by 1,2,3,4,5
),
brands as (
 select nm,site,st,min(root) suggestion,count(distinct root) branches
 from locations where real_row and length(nm)>=3 and site like '%.%' and st<>''
 group by 1,2,3
),
local_keys as materialized (
 select nm,st,town,min(root) local_id,count(distinct root) branches
 from locations where real_row and length(nm)>=5 and st<>'' and town<>''
 group by 1,2,3
),
matches as materialized (
 select f.*,b.root existing,a.candidate,coalesce(b.root,g.suggestion,l.root) suggestion,l.root local_id,
 coalesce(v.decision='verified' and v.business_id=f.business_id,false) verified_link,
 case when not live or live is null then 'excluded'
 when pending.contact_id is not null then 'ambiguous'
 when v.contact_id is not null and (v.decision is distinct from 'verified' or v.business_id is distinct from f.business_id) then 'conflict'
 when f.business_id is not null and (b.root is null or b.restricted
    or (b.site is not null and f.site is not null and b.site<>f.site)
    or (a.variants=1 and a.candidate<>b.root)
    or (b.street is not null and f.street is not null and b.street<>f.street)
    or (b.town is not null and f.town is not null and b.town<>f.town)
    or (b.st is not null and f.st is not null and b.st<>f.st)) then 'conflict'
 when b.root is not null and v.decision='verified' then 'existing'
 when b.root is not null and (b.site is null or f.site is null or b.street is null or f.street is null
    or b.town is null or f.town is null or b.st is null or f.st is null) then 'review'
 when b.root is not null then 'existing'
 when l.restricted or a.restricted then 'conflict'
 when a.variants=1 then 'exact location'
 when g.branches>1 then 'ambiguous'
 when l.root is not null and (l.site<>f.site or
 (l.street is not null and f.street is not null and
 regexp_replace(l.street,'[^a-z0-9]','','g')<>regexp_replace(f.street,'[^a-z0-9]','','g'))) then 'conflict'
 when l.root is not null and l.street ~ '[0-9]' and length(l.street)>=6 and l.street !~ '^p[. ]*o[. ]*box'
 and regexp_replace(l.street,'[^a-z0-9]','','g')=regexp_replace(f.street,'[^a-z0-9]','','g') then 'corroborated'
 when g.branches=1 or l.root is not null then 'review'
 else 'unlinked' end decision
 from facts f left join locations b on b.id=f.business_id and b.real_row
 left join contact_business_link_decisions v on v.contact_id=f.id and v.superseded_at is null
 left join local_keys lk on (lk.nm,lk.st,lk.town)=(f.nm,f.st,f.town)
 left join locations l on l.id=lk.local_id and lk.branches=1
 left join (select distinct contact_id from contact_business_link_dispositions where outcome='awaiting_review') pending on pending.contact_id=f.id
 left join addresses a on (a.nm,a.site,a.st,a.town,a.street)=(f.nm,f.site,f.st,f.town,f.street)
 left join brands g on (g.nm,g.site,g.st)=(f.nm,f.site,f.st)
),
resolved as (
 select *,case when decision='existing' then existing when decision='exact location' then candidate when decision='corroborated' then local_id end company_id,
 (case when leader then 40 else 0 end + case when named then 20 else 0 end +
 case when aligned then 30 else 0 end + case when decision in ('existing','exact location','corroborated') then 10 else 0 end) score,
 case when decision='excluded' then 'outside active production'
 when flagged or denied or (addr<>'' and alias_block) then 'suppressed or bounced'
 when customer or (site is not null and known) then 'customer or deal'
 when decision in ('conflict','ambiguous') then decision
 when repeats>1 and addr<>'' then 'shared address'
 when channel is not true and main_line is not true then 'insufficient evidence'
 else 'reviewable' end reason
 from matches m left join (select id as line_id,main_line from locations) lines on lines.line_id=case m.decision when 'existing' then m.existing when 'exact location' then m.candidate when 'corroborated' then m.local_id end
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
 reason='reviewable' and org_rank=1 company_pick,reason='reviewable' and site is not null and site_rank=1 site_pick,
 case when reason='reviewable' and org_rank=1 then id end primary_contact,
 case when live and repeats>1 then address_group end shared_email_group,
 8 rule_version,transaction_timestamp() scored_at,null::text registry_vertical,business_id direct_business_id,
 decision in ('exact location','corroborated') or (decision='existing' and verified_link) location_verified
from ranked
union all
select 'business',id,record_class,false,real_row,root,'business:'||root,root,null,
 case when root=id then 'distinct' else 'same location' end,
 case when not real_row then 'excluded' when contact is null then 'no reviewable contact' else 'has primary' end,
 coalesce(best_score,0),null,null,null,false,false,contact,null,8,transaction_timestamp(),registry_vertical,null::integer,false
from locations left join best on company_id=root
`;

import type { Pool } from "pg";
import {directoryFreshness,DIRECTORY_STATE_KEY,DIRECTORY_DEFINITION_VERSION,DIRECTORY_REFRESH_MS} from "./directory-snapshot-status";

export async function saveDirectory(pool: Pool, scheduled=false) {
  const client = await pool.connect();
  const attemptAt = new Date().toISOString();
  let ownsRefresh = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
    await client.query("SET LOCAL statement_timeout = '300s'");
    await client.query("SET LOCAL lock_timeout = '4s'");
    const { rows: [state] } = await client.query(
      "SELECT pg_try_advisory_xact_lock(261222, 912) AS acquired, to_regclass('public.crm_directory_v2') AS saved, to_regclass('public.merchant_opportunities_v2') AS merchants"
    );
    if (!state.acquired) { await client.query("ROLLBACK"); return false; }
    ownsRefresh = true;
    const freshness = await directoryFreshness(client);
    if (scheduled && (freshness.state === 'never_built' || freshness.state === 'failed'
      || (freshness.state === 'current' && freshness.ageMs !== null && freshness.ageMs < DIRECTORY_REFRESH_MS))) {
      await client.query("ROLLBACK");
      return false;
    }
    // REFRESH retains installed SQL. Replace the dependency set only when the version changes,
    // in this same transaction: a failure leaves the complete previous generation intact.
    if (!freshness.definitionCurrent) {
      await client.query("DROP MATERIALIZED VIEW IF EXISTS public.merchant_opportunities_v2");
      await client.query("DROP MATERIALIZED VIEW IF EXISTS public.crm_affiliations_v1");
      await client.query("DROP MATERIALIZED VIEW IF EXISTS public.crm_directory_v2");
      state.saved = null;
      state.merchants = null;
    }
    if (state.saved) {
      await client.query("REFRESH MATERIALIZED VIEW CONCURRENTLY public.crm_directory_v2");
    } else {
      await client.query(createDirectory);
      await client.query("CREATE UNIQUE INDEX crm_directory_v2_source ON public.crm_directory_v2(kind,source_id)");
    }
    if ((await client.query("select to_regclass('public.crm_affiliations_v1') saved")).rows[0].saved) {
      await client.query("REFRESH MATERIALIZED VIEW CONCURRENTLY public.crm_affiliations_v1");
    } else {
      await client.query(createAffiliations);
      await client.query("CREATE UNIQUE INDEX crm_affiliations_v1_contact ON public.crm_affiliations_v1(contact_id)");
    }
    if (state.merchants) {
      await client.query("REFRESH MATERIALIZED VIEW CONCURRENTLY public.merchant_opportunities_v2");
    } else {
      const {rows:[deps]}=await client.query("select to_regclass('public.tasks') tasks,to_regclass('public.crm_intake_accountability') intake");
      if(Boolean(deps.tasks)!==Boolean(deps.intake)) throw new Error("Incomplete work sources");
      await client.query(deps.tasks ? createMerchants.replace(noWork,openWork).replace("/*owner*/null::text","c.assigned_to") : createMerchants);
      await client.query("CREATE UNIQUE INDEX merchant_sources_v2 ON public.merchant_opportunities_v2(kind,source_id)");
      await client.query("CREATE UNIQUE INDEX merchant_picks_v2 ON public.merchant_opportunities_v2(host) WHERE pick");
      await client.query("CREATE INDEX merchant_saved_v2 ON public.merchant_opportunities_v2(saved_at)");
    }
    const { rows: [check] } = await client.query(`
      SELECT count(*) filter(where kind='contact')=(select count(*) from public.contacts)
        and count(*) filter(where kind='contact')=(select count(*) from public.crm_affiliations_v1)
        and count(*) filter(where kind='business')=(select count(*) from public.businesses)
        and count(*)=(select count(*) from public.merchant_opportunities_v2 where score between 0 and 100
          and (not pick or (queue='reviewable' and included and host is not null)))
        and count(*) filter(where score is null or score not between 0 and 100)=0 as complete
      FROM public.crm_directory_v2`);
    if (!check.complete) throw new Error("Incomplete CRM snapshot");
    const {rows:[keys]}=await client.query(`select
      not exists ((select 'contact' kind,id source_id from contacts union all select 'business',id from businesses)
        except select kind,source_id from public.crm_directory_v2)
      and not exists (select source_id from public.crm_directory_v2 where kind='contact'
        except select contact_id from public.crm_affiliations_v1)
      and not exists (select kind,source_id from public.crm_directory_v2
        except select kind,source_id from public.merchant_opportunities_v2) complete`);
    if (!keys.complete) throw new Error("Incomplete CRM snapshot keys");
    await client.query(`insert into system_settings(key,value,updated_at) values($1,
      jsonb_build_object('definitionVersion',$2::int,'lastAttemptAt',$3::text,'lastSuccessAt',transaction_timestamp()),now())
      on conflict(key) do update set value=excluded.value,updated_at=now()`,
      [DIRECTORY_STATE_KEY,DIRECTORY_DEFINITION_VERSION,attemptAt]);
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    if (ownsRefresh) {
      const code = String((error as {code?:string}).code??'');
      // A failed older attempt cannot replace a newer success/failure receipt. Never retain raw errors or PII.
      await client.query(`insert into system_settings(key,value,updated_at) values($1,
        jsonb_build_object('lastAttemptAt',$2::text,'lastFailureAt',$2::text,'failureCode',$3::text),now())
        on conflict(key) do update set value=system_settings.value || excluded.value,updated_at=now()
        where coalesce(system_settings.value->>'lastAttemptAt','')<=$2`,
        [DIRECTORY_STATE_KEY,attemptAt,/^[A-Z0-9]{5}$/.test(code)?code:'REFRESH_FAILED']).catch(()=>{});
    }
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
count(*) filter(where decision in ('exact location','corroborated')) matched,
count(*) filter(where decision='review') suggested,
count(distinct shared_email_group) shared_emails,
count(*) filter(where kind='contact' and archived) archived,
count(*) filter(where kind='business' and record_class='canonical') canonical,
count(*) filter(where decision in ('ambiguous','conflict')) uncertain,
count(*) filter(where reason='reviewable') reviewable,
count(*) filter(where company_pick and company_id is not null) with_primary,
count(*) filter(where site_pick) websites,
count(*) filter(where site_pick and leadership and name_match) priority
from public.crm_directory_v2`;

export const directoryFilters = {
  websites: 'site_pick',
  priority: 'site_pick and leadership and name_match',
  matched: "decision in ('exact location','corroborated')",
  linked: "kind='contact' and company_id is not null",
  holds: "decision in ('conflict','ambiguous','review')",
  shared: 'shared_email_group is not null',
  duplicates: 'source_id<>representative_id',
  businesses: "kind='business' and live",
  people: "kind='contact' and live",
  excluded: "live is not true",
} as const;

/** One bucket per active contact, independent of outreach eligibility. A domain alone never confirms a branch. */
const affiliationRows = `
with affiliation as (
 select d.source_id,d.direct_business_id historical_business_id,
 d.reason='reviewable' reviewable, (d.site_pick and d.leadership and d.name_match) priority,
 case when d.decision in ('conflict','ambiguous') or a.evidence in ('prior decision','competing business','location or review hold')
   or (a.branch_business_id is not null and d.company_id is not null and a.branch_business_id<>d.company_id) then 'uncertain'
 when a.scope='branch' or d.location_verified then 'location'
 when a.scope='parent' then 'parent'
 when d.company_id is not null or d.suggested_id is not null or d.direct_business_id is not null then 'uncertain'
 else 'unmatched' end bucket
 from public.crm_directory_v2 d
 left join public.crm_affiliations_v1 a on a.contact_id=d.source_id
 where d.kind='contact' and d.live
)`;

// Each live contact contributes to exactly one row. Leadership picks are a subset of reviewable.
export const directoryContactCoverage = `${affiliationRows}
select case when reviewable and priority then 'leadership pick'
            when reviewable then 'other reviewable' else 'outside review pool' end as cohort,
       bucket, count(*) as contacts
from affiliation group by 1,2 order by 1,2`;

export const directoryAffiliationSummary = `${affiliationRows}
select count(*) filter(where bucket in ('location','parent')) affiliated,
 count(*) filter(where bucket='location') confirmed_location,
 count(*) filter(where bucket='parent') parent_only,
 count(*) filter(where bucket='uncertain') affiliation_uncertain,
 count(*) filter(where bucket='unmatched') unmatched,
 count(*) filter(where historical_business_id is not null) historical_direct
from affiliation`;

export function directoryPage(view: keyof typeof directoryFilters, includeAffiliations = true, includeAffiliationSummary = includeAffiliations) {
  const filter = directoryFilters[view];
  return `
        select summary.*, ${includeAffiliationSummary ? "affiliation_totals.*," : ""} (select coalesce(json_agg(item),'[]') from (
          select d.kind,d.source_id,d.representative_id,d.company_id,d.suggested_id,d.decision,d.reason,
            d.score,d.leadership,d.name_match,d.domain_match,d.primary_contact,d.record_class,d.shared_email_group,
            ${includeAffiliationSummary ? "d.direct_business_id historical_business_id," : ""}
            ${includeAffiliations ? "a.scope as affiliation_scope, a.parent_name, a.branch_business_id, a.branch_location_id, a.evidence as affiliation_evidence," : ""}
            case when d.kind='business' then b.canonical_name else concat_ws(' ',c.first_name,c.last_name,c.company_name) end label
          from (select * from public.crm_directory_v2 where ${filter}
            order by score desc,kind,source_id limit 26 offset $1) d
          ${includeAffiliations ? "left join public.crm_affiliations_v1 a on d.kind='contact' and a.contact_id=d.source_id" : ""}
          left join public.contacts c on d.kind='contact' and c.id=d.source_id
          left join public.businesses b on d.kind='business' and b.id=d.source_id
          order by d.score desc,d.kind,d.source_id
        ) item) items from (${directorySummary}) summary
        ${includeAffiliationSummary ? `cross join (${directoryAffiliationSummary}) affiliation_totals` : ""}`;
}
