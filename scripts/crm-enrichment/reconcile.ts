import pg from 'pg';
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';
async function rebuild(){
 const root=process.env.S!;
 if(!root?.startsWith('/'))throw Error('Private socket required');
 const db=new pg.Client({host:root,port:55542,database:'pilot24',user:process.env.USER});
 await db.connect();
 try{
  if((await db.query('show data_directory')).rows[0].data_directory!==root+'/data')throw Error('clone');
  await db.query("begin isolation level repeatable read;set local enable_nestloop=off;set local statement_timeout='240s';set local lock_timeout='4s'");
  assert((await db.query('select pg_try_advisory_xact_lock(122424,1250) ok')).rows[0].ok);
  await db.query(readFileSync(new URL('./reconcile.sql',import.meta.url),'utf8'));
  const proof=(await db.query(`select
   (select count(*) from org)=(select count(*) from businesses) as businesses,
   (select count(*) from people_new)=(select count(*) from contacts) as contacts,
   not exists(select from people_new where original is not null and bid is distinct from original) as preserved,
   not exists(select from people_new where method is not null and (not live or scope='parent')) as exclusions,
   not exists(select from profile where closed and id in (select id from crm_evidence_businesses_v3 where non_maps)) as closures,
   not exists(select from resolved r join person c on c.id=r.cid join org b on b.id=r.bid
     where c.city is distinct from b.city or c.st is distinct from b.st or not c.eligible or not b.usable) as locations`)).rows[0];
  assert(Object.values(proof).every(v=>v===true));
  console.log(proof);
  console.table((await db.query('select method,count(*) from resolved group by method')).rows);
  await db.query('commit');
 }finally{await db.end()}
}
rebuild().catch(e=>{console.error('Local reconciliation stopped',e.code,e.position);process.exitCode=1});
