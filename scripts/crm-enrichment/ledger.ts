import type {Client} from 'pg';
import {query,match,type Business} from './match';
import {createHash} from 'node:crypto';
export const limit=1250, size=1000;
export const fingerprint=(b:Business)=>createHash('sha256').update(query(b)!.toLowerCase()).digest('hex');
export function filterUnique(rows:Business[]){
 const seen=new Set<string>();
 return rows.filter(b=>{
   if (!query(b))return false;
   const key=fingerprint(b);
   if(seen.has(key))return false;
   seen.add(key);return true;
 });
}
export function safe(g:any,spent:number){
 return g?.readonly===true&&g.enabled===true&&g.paused===true&&g.active===0&&g.account===200&&g.sender===30&&
 g.unmapped===0&&Number.isInteger(g.remaining)&&g.remaining>=spent+1&&spent>=0&&spent+1<=limit;
}
export async function setup(db:Client){
 if(!(await db.query("select pg_try_advisory_lock(122424,1250) held")).rows[0].held)throw Error('busy');
 await db.query(`create table if not exists crm_pilot_queue (
   slot int primary key check(slot between 1 and 1000), bid int unique not null, fingerprint text unique not null,
   tier int not null, reserved_at timestamptz, credits int, outcome text, host text, industry text, finished_at timestamptz
 )`);
}
export async function seed(db:Client, businesses:Business[]){
 if(businesses.length!==size||filterUnique(businesses).length!==size)throw Error("incomplete");
 await db.query(`insert into crm_pilot_queue(slot,bid,fingerprint,tier)
 select * from unnest($1::int[],$2::int[],$3::text[],$4::int[])`,
 [businesses.map((_,i)=>i+1),businesses.map(b=>b.id),businesses.map(fingerprint),businesses.map(b=>b.tier)]);
}
export async function dispatch(db:Client,b:Business,guard:any,search:(payload:object)=>Promise<any>){
 const x=(await db.query(`select count(*)::int attempts,coalesce(sum(credits),0)::int spent,
 count(*) filter(where reserved_at is not null and (credits is distinct from 1 or finished_at is null))::int uncertain
 from crm_pilot_queue where reserved_at is not null`)).rows[0];
 if(x.uncertain||x.attempts>=size||!safe(guard,x.spent))throw Error('hold');
 const q=query(b);
 if(!q)throw Error('invalid');
 // Autocommit before dispatch. A crash, timeout or malformed receipt leaves a permanent hold.
 const claim=await db.query("update crm_pilot_queue set reserved_at=clock_timestamp() where bid=$1 and fingerprint=$2 and tier=$3 and reserved_at is null",[b.id,fingerprint(b),b.tier]);
 if(claim.rowCount!==1)throw Error('duplicate');
 const response=await search({q,gl:"us",hl:"en",num:10});
 const cost=response?.data?.credits;
 if(!response?.ok||cost!==1||!Array.isArray(response.data.organic)){
   await db.query("update crm_pilot_queue set outcome='hold',credits=$2 where bid=$1",[b.id,Number.isSafeInteger(cost)&&cost>=0?cost:null]);
   throw Error('receipt');
 }
 const result=match(b,response.data);
 await db.query("update crm_pilot_queue set credits=$2,outcome=$3,host=$4,industry=$5,finished_at=now() where bid=$1",[b.id,cost,result.reason,result.host,result.industry]);
}
