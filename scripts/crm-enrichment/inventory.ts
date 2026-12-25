import pg from 'pg';
import {readFileSync,writeFileSync} from 'node:fs';
import {evaluate,select,type Row} from './selection';
import {filterUnique} from './ledger';
async function inventory(){
 const root=process.env.S!;
 if(!root?.startsWith('/'))throw Error('Private socket required');
 const db=new pg.Client({host:root,port:55542,database:'pilot24',user:process.env.USER});
 await db.connect();
 try{
  await db.query('BEGIN READ ONLY; SET LOCAL enable_nestloop=off');
  if((await db.query('show data_directory')).rows[0].data_directory!==root+'/data')throw Error('clone');
  const rows:Row[]=(await db.query(readFileSync(new URL('./candidates.sql',import.meta.url),'utf8'))).rows;
  const asOf=new Date(process.argv[2]??'2026-12-24T23:59:59Z');
  if(!Number.isFinite(+asOf))throw Error('Invalid inventory date');
  if(new Set(rows.map(b=>b.id)).size!==rows.length)throw Error('Duplicate business');
  const sets:Record<string,Record<string,number>>={};
  const evidence=new Map<string,{supported:number,no_place:number,maps_and_address:number}>();
  for(const b of rows){
   const {operational,physical,supported,fit,ready}=evaluate(b,asOf);
   const group=b.industry??'Unknown';
   const counts=evidence.get(group)??{supported:0,no_place:0,maps_and_address:0};
   if(supported)counts.supported++;
   if(supported&&!b.place)counts.no_place++;
   if(physical&&b.name_ok&&!b.closed)counts.maps_and_address++;
   evidence.set(group,counts);
   const strict=fit;
   const flags={
    rows:true, place:!!b.place, operational, physical, fit, strict,
    linked:strict&&b.linked, leader:strict&&b.leader,
    suggested:strict&&b.suggested, suggestedClear:strict&&b.suggested&&!b.held,
    missingDomain:strict&&!b.website, discoveryReview:ready, readyWithLeader:ready&&b.leader,
    readyWithSuggestion:ready&&b.suggested, withoutPlace:supported&&!b.place,
   };
   for(const key of ['all',b.record_class,...(fit?['fit '+b.industry]:[])]){
    const counts=sets[key]??={};
    for(const [label,flag] of Object.entries(flags))counts[label]=(counts[label]??0)+(flag?1:0);
   }
  }
  const summary=(await db.query(readFileSync(new URL('./summary.sql',import.meta.url),'utf8'))).rows;
  const report=summary.map(r=>({...r,...(evidence.get(r.industry)??{supported:0,no_place:0,maps_and_address:0})}));
  const keys=Object.keys(report[0]);
  const totals=Object.fromEntries(keys.map(k=>[k,k==='industry'?'TOTAL':report.reduce((n,r)=>n+Number(r[k]),0)]));
  if(totals.businesses!==rows.length||totals.contacts!==Number((await db.query('select count(*) from contacts')).rows[0].count)
    ||Number(totals.linked_before)+Number(totals.new_links)!==totals.linked_contacts)throw Error('Totals do not reconcile');
  console.log(totals);
  const csv=[keys,...[...report,totals].map(r=>keys.map(k=>r[k]))].map(line=>line.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');
  writeFileSync(root+'/pilot/industry-inventory.csv',csv+'\n',{mode:0o600});
  console.table(sets);
  console.log('Priority searches before live exclusions',filterUnique(select(rows,asOf)).length);
 }finally{await db.end()}
}
inventory().catch(e=>{console.error(e.code,e.position,e.message.slice(0,90));process.exitCode=1});
