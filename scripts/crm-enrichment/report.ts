import pg from 'pg';
import {saveDirectory} from '../../server/services/crm-directory';
// The only writable database is the disposable, private clone.
async function report(){
 const root=process.env.S;
 if(!root?.startsWith('/'))throw Error('socket');
 const pool=new pg.Pool({host:root,port:55542,user:process.env.USER,database:'pilot24'});
 const db=await pool.connect();
 try{
  if((await db.query("show data_directory")).rows[0].data_directory!==root+'/data')throw Error('clone');
  if(!(await db.query("select pg_try_advisory_lock(122424,1250) held")).rows[0].held)throw Error("busy");
  const totals=(await db.query(`select count(*)::int selected,count(reserved_at)::int attempted,
   count(finished_at)::int completed,coalesce(sum(credits),0)::int credits,
   count(*) filter(where reserved_at is not null and finished_at is null)::int holds from crm_pilot_queue`)).rows[0];
  console.log(totals);
  if(!totals.completed)return;
  await db.query(`create temp table decisions as with hits as (
    select *,count(*) over(partition by host) n from crm_pilot_queue where finished_at is not null
   ), known as (select distinct hostof(website_domain) host from businesses where website_domain is not null
     union select distinct hostof(website) from sdr_merchants where website is not null
     union select distinct hostof(domain) from sdr_merchants where domain is not null
     union select distinct host from bound where host is not null)
    select h.*,case when h.host is not null and (n>1 or k.host is not null) then 'shared_or_known' when h.outcome='corroborated' and not exists(
      select from businesses b cross join lateral regexp_split_to_table(lower(b.canonical_name),'[^a-z0-9]+') as tokens(word)
      where b.id=h.bid and length(word)>=4
       and word not in ('florida','incorporated','company','center','group','international','services','corp','corporation','limited','enterprises','solutions','america','south','north','east','west','holdings','business','local','professional','management','medical','realty','care','restaurant','auto','repair','dental','construction','home','health','insurance','office')
       and position(word in regexp_replace(split_part(regexp_replace(h.host,'^.*[.]([^.]+[.][^.]+)$','\\1'),'.',1),'[^a-z0-9]','','g'))>0
       and h.host !~ '(listings|directory|bizprofile|floridareg|corporation|usphone|reviews|[.]gov$|[.]edu$|us-info|find-open|chamber|manta|opencorp|mapquest|realtor|zillow|pages|nicelocal|search|npidb|birdeye|yahoo|allbiz|dandb|yellow|cylex|bizapedia|foursquare|tripadvisor|companycheck)'
    ) then 'ownership_review' else h.outcome end decision
    from hits h left join known k on k.host=h.host`);
  console.log((await db.query('select tier,decision,count(*)::int n from decisions group by 1,2 order by 1,2')).rows);
  if(process.argv[2]!=='--project'||totals.completed!==1000||totals.holds||totals.credits!==1000)return;
  await db.query('begin');
  await db.query(`create table if not exists pilot_before_directory as select kind,source_id,company_id,decision,score from crm_directory_v2;
    create table if not exists pilot_before_scores as select kind,source_id,score,pick,industry from merchant_opportunities_v2;
    create table if not exists pilot_before_businesses as select id,website_domain,industry_primary from businesses;
    update businesses b set website_domain=d.host,industry_primary=coalesce(nullif(trim(b.industry_primary),''),d.industry)
    from decisions d where d.decision='corroborated' and d.bid=b.id and d.host is not null
    and b.record_class='canonical' and not b.do_not_visit and nullif(trim(b.website_domain),'') is null`);
  await db.query('commit');
  if(!await saveDirectory(pool))throw Error('refresh');
  for(const sql of [
   `select count(*) filter(where a.website_domain is distinct from b.website_domain) domains,
    count(*) filter(where a.industry_primary is distinct from b.industry_primary) industries from businesses a join pilot_before_businesses b using(id)`,
   `select count(a.company_id) linked_after,count(b.company_id) linked_before,
    count(*) filter(where a.company_id is distinct from b.company_id) changed_links,
    count(*) filter(where a.score is distinct from b.score) changed_scores from crm_directory_v2 a join pilot_before_directory b using(kind,source_id) where a.kind='contact'`,
   `select count(*) filter(where a.pick) picks_after,count(*) filter(where b.pick) picks_before,
    count(*) filter(where a.score is distinct from b.score) changed_scores from merchant_opportunities_v2 a join pilot_before_scores b using(kind,source_id)`
  ])console.log((await db.query(sql)).rows[0]);
 }finally{db.release(true);await pool.end()}
}
report().catch(e=>{console.error("Projection stopped",e.code??"guard");process.exitCode=1});
