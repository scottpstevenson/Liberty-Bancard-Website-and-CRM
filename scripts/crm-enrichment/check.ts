import pg from 'pg';
import assert from 'node:assert/strict';
import {setup,seed,dispatch,filterUnique,safe} from './ledger';
import {match,query} from './match';
const g={readonly:true,enabled:true,paused:true,active:0,account:200,sender:30,unmapped:0,remaining:1250};
const b={id:1,tier:1,name:"Moon Rocket LLC",city:"Orlando",state:"FL",phone:"4075550100"};
const hit={link:"https://www.moonrocket.example/",title:"Moon Rocket",snippet:"Orlando, FL (407) 555-0100"};
const result={ok:true,data:{credits:1,organic:[hit]}};
assert.equal(match(b,result.data).reason,'corroborated');
assert.equal(match({...b,tier:4,phone:undefined},result.data).reason,'review');
assert.equal(match({...b,tier:3,phone:undefined,place:'placeA'},{organic:[{...hit,placeId:'placeA'}]}).reason,'corroborated');
assert.equal(match({...b,place:'placeA'},{organic:[{...hit,placeId:'placeB'}]}).reason,'review');
assert.equal(match(b,{organic:[hit,{...hit,snippet:'Orlando Florida',link:'https://weak.example'}]}).host,'moonrocket.example');
assert.equal(match({...b,state:'Florida'},result.data).reason,'corroborated');
assert.equal(match(b,{organic:[{...hit,snippet:'Orlando Georgia 4075550100'}]}).reason,'review');
import {evaluate,select,type Row} from './selection';
const day=new Date('2026-12-24');
const row={...b,available:true,leader:true,contactable:true,name_ok:true,listing:'OPERATIONAL',observed_at:new Date('2026-12-01'),listing_state:'Florida',place:'placeA',city_ok:true,street_ok:true,phone_ok:true,industry:'Retail',industry_source:'Business industry'} as Row;
assert(evaluate(row,day).ready);
const offline={...row,place:'',listing:'',phone_ok:false,street_ok:false,name_ok:false,non_maps:true};
assert(evaluate(offline,day).supported && evaluate(offline,day).ready);
assert(!query(select([offline],day)[0])?.includes('4075550100'));
assert(!evaluate({...offline,closed:true},day).supported);
assert(!evaluate({...offline,listing:'CLOSED_TEMPORARILY'},day).ready);
assert(!evaluate({...offline,non_maps:false},day).supported);
assert(!evaluate({...offline,industry_source:'name'},day).fit);
assert.equal(select([{...row,leader:false,suggested:true},{...row,contactable:false}],day).length,0);
assert(query(select([row],day)[0])?.includes('4075550100'));
assert(!query(b)?.includes('4075550100'));
for(const patch of [{listing:'CLOSED_TEMPORARILY'},{listing:'CLOSED_PERMANENTLY'},{listing_state:'Georgia'},{place:''},{phone_ok:false},{street_ok:false},{name_ok:false},{available:false},{retained:true},{industry_source:'Saved Sunbiz classification'},{website:true},{observed_at:new Date('2025-01-01')}]){
 assert(!evaluate({...row,...patch},day).ready);
}
assert.equal(match({...b,phone:"4075550101"},result.data).reason,'review');
assert.equal(match(b,{organic:[{...hit,link:"https://www.yelp.com/biz"}]}).reason,'no_match');
assert.equal(match(b,{organic:[hit,{...hit,link:"https://rival.example"}]}).reason,'multiple_hosts');
assert.equal(query({...b,name:"example@example.com"}),null);
assert.equal(filterUnique([b,{...b,id:2}]).length,1);
assert(safe(g,1249));assert(!safe(g,1250));
for(const gate of [{enabled:false},{readonly:false},{paused:false},{active:1},{remaining:0},{unmapped:1},{sender:31},{account:201}])
 assert(!safe({...g,...gate},0));
async function check(){
 const db=new pg.Client({host:process.env.S,port:55542,user:process.env.USER,database:"pilot24"});
 await db.connect();
 try{
  assert.equal((await db.query("show data_directory")).rows[0].data_directory,process.env.S+'/data');
  await db.query("begin;create schema pilot_test;set local search_path=pilot_test");
  await setup(db);
  await db.query('set local search_path=pilot_test, public');
  await db.query('update serper_control set enabled=true where id=1');
  process.env.DATABASE_URL='postgresql://localhost:55542/pilot24?host='+encodeURIComponent(process.env.S!);
  process.env.SERPER_API_KEY='offline-test';
  const {SerperGateway}=await import('../../server/services/serper-gateway');
  const gateway=new SerperGateway({poolOverride:db,sendEmailOverride:async()=>{},fetchOverride:async(url,init)=>{
    assert(url.endsWith('/search'));assert.equal(init.method,'POST');
    return new Response(JSON.stringify(result.data),{status:200});
  }});
  assert.equal((await gateway.executeSearch('/search',{q:'fictional'},'offline-test')).data.credits,1);
  delete process.env.SERPER_API_KEY;
  const list=Array.from({length:1000},(_,i)=>({...b,id:i+1,name:"Moon Rocket "+i}));
  await assert.rejects(seed(db,list.slice(1)));
  await seed(db,list);
  let calls=0;
  const send=async(payload:object)=>{calls++;assert.deepEqual(Object.keys(payload),["q","gl","hl","num"]);return result};
  await dispatch(db,list[0],g,send);
  await assert.rejects(dispatch(db,list[0],g,send),/duplicate/);
  await assert.rejects(dispatch(db,list[1],{...g,enabled:false},send),/hold/);
  assert.equal(calls,1);
  for(const reply of [{ok:false},{ok:true,data:{credits:2,organic:[]}},{ok:true,data:{organic:[]}},null]){
   await db.query('savepoint scenario');
   await assert.rejects(dispatch(db,list[1],g,async()=>{if(!reply)throw Error('timeout');return reply}));
   await assert.rejects(dispatch(db,list[2],g,send),/hold/);
   await db.query('rollback to scenario');
  }
  for(const row of list.slice(1))await dispatch(db,row,g,send);
  assert.equal(calls,1000);assert.equal((await db.query('select sum(credits)::int n from crm_pilot_queue')).rows[0].n,1000);
  await assert.rejects(dispatch(db,list[0],g,send),/hold/);
  console.log('Passed simulated 1,000 requests, cap, errors, duplicate, eligibility and matching checks');
 }finally{await db.query('rollback');await db.end()}
}
check().catch(e=>{console.error(e.code??e.name);process.exitCode=1});
