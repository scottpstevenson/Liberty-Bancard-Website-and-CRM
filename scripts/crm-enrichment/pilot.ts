import pg from 'pg';
import {readFileSync,statSync} from 'node:fs';
import {createConnection} from 'node:net';
import {fileURLToPath} from 'node:url';
import {setup,filterUnique,safe,seed,dispatch,size,fingerprint} from './ledger';
import {select} from './selection';
import type {Business} from './match';
const root=process.env.S!;
const sql=(name:string)=>readFileSync(fileURLToPath(new URL('./'+name+'.sql',import.meta.url)),'utf8');
async function session(what:string){
 const s=createConnection(root+'/pilot/session');
 s.on("connect",()=>s.write(what));
 const buffers=[];for await(const chunk of s)buffers.push(chunk);
 return Buffer.concat(buffers).toString();
}
const db=new pg.Client({host:root,port:55542,user:process.env.USER,database:'pilot24'});
let live:pg.Client|undefined;
async function controls(){
 const g=(await live!.query(sql("safeguards"))).rows[0];
 if(!safe(g,0)){console.log("blocked",g);throw Error("guard");}
 return g;
}
async function eligible(rows:Business[]){
 const ids=new Set((await live!.query(sql("current"),[JSON.stringify(rows.map(({id,name,city,state})=>({id,name,city,state})))])).rows.map(r=>r.id));
 return rows.filter(r=>ids.has(r.id));
}
async function main(){
 if(!root?.startsWith('/')||(statSync(root).mode&0o077)!==0)throw Error("private");
 await db.connect();
 if((await db.query("show data_directory")).rows[0].data_directory!==root+'/data')throw Error('snapshot');
 await db.query("set enable_nestloop=off");
 await setup(db);
 const candidates=filterUnique(select((await db.query(sql("candidates"))).rows,new Date()));
 console.log("provisional first 1000 by tier",[1,2,3,4].map(t=>candidates.slice(0,size).filter(r=>r.tier===t).length));
 console.log("unique eligible before production exclusions",candidates.length);
 const mode=process.argv[2];
 if((mode==='--run'||mode==='--first') && (await db.query('select count(*)::int n from crm_pilot_queue where finished_at is not null')).rows[0].n===size)throw Error('hold'); // The completed cohort stays closed.
 if(!['--preflight','--run','--first'].includes(mode))return;
 const c=JSON.parse(await session("guards"));
 if(!/\.(neon\.tech|replit\.dev|replit\.app|replit\.com)$/.test(c.PGHOST))throw Error('host');
 live=new pg.Client({host:c.PGHOST,port:+c.PGPORT,user:c.PGUSER,password:c.PGPASSWORD,database:c.PGDATABASE,
 ssl:{rejectUnauthorized:true},options:'-c default_transaction_read_only=on -c statement_timeout=60000 -c lock_timeout=2000',connectionTimeoutMillis:12000});
 await live.connect();
 const gate=await controls();
 console.log("live safeguards",gate);
 let queue=(await db.query("select * from crm_pilot_queue order by slot")).rows;
 if(mode==='--preflight'){
   console.log("eligible after live checks",(await eligible(candidates)).length);
   return;
 }
 if(candidates.length<size)throw Error("incomplete");
 if(!queue.length){
   const pool:Business[]=[];
   for(let i=0;i<candidates.length&&pool.length<size;i+=2000)pool.push(...await eligible(candidates.slice(i,i+2000)));
   if(!safe(gate,size-1))throw Error("budget");
   await seed(db,pool.slice(0,size));
   queue=(await db.query("select * from crm_pilot_queue order by slot")).rows;
 }
 if(queue.length!==size)throw Error("size");
 console.log("cohorts",(await db.query("select tier,count(*)::int n from crm_pilot_queue group by tier order by tier")).rows);

 const map=new Map(candidates.map(b=>[b.id,b]));
 const pending=queue.filter(r=>!r.finished_at).map(r=>map.get(r.bid)!);
 if(!pending.length||mode==='--first'&&pending.length!==size)return;
 process.env.DATABASE_URL='postgresql://localhost:55542/pilot24?host='+encodeURIComponent(root);
 const {SerperGateway}=await import('../../server/services/serper-gateway');
 // Only the private clone's initially disabled migration seed can mirror the live gate.
 await db.query("update serper_control set enabled=$1 where id=1 and state='closed' and lifetime_calls=0",[gate.enabled]);
 const gateway=new SerperGateway({poolOverride:db,sendEmailOverride:async()=>{},fetchOverride:(url,init)=>fetch(url,{...init,redirect:"error"})});
 process.env.SERPER_API_KEY=await session("pilot");
 for(let i=0;i<pending.length;i+=20){
   const group=pending.slice(i,i+20);
   const valid=new Set((await eligible(group)).map(b=>b.id));
   if(valid.size!==group.length){
     // Never replace a submitted or uncertain request. Keep the original exclusion for audit.
     await db.query("create table if not exists crm_pilot_exclusions (bid int primary key, slot int, held_at timestamptz default now())");
     const used=new Set((await db.query("select bid from crm_pilot_queue union select bid from crm_pilot_exclusions")).rows.map(r=>r.bid));
     const spare=await eligible(candidates.filter(c=>!used.has(c.id)).slice(0,2000));
     for(const [j,b] of group.entries()){
       if(valid.has(b.id))continue;
       const next=spare.shift();
       if(!next)throw Error("changed");
       const moved=await db.query(`with moved as (
          update crm_pilot_queue set bid=$2,tier=$3,fingerprint=$4
          where bid=$1 and reserved_at is null and finished_at is null and credits is null returning slot
        ) insert into crm_pilot_exclusions(bid,slot) select $1,slot from moved`,
        [b.id,next.id,next.tier,fingerprint(next)]);
       if(moved.rowCount!==1)throw Error("changed");
       group[j]=next;
     }
     console.log("replaced before reservation",group.length-valid.size);
     if((await eligible(group)).length!==group.length)throw Error("changed");
   }
   const g=await controls();
   for(const b of group){
     await dispatch(db,b,g,payload=>gateway.executeSearch('/search',payload,'crm-directory-organic-pilot'));
     if(mode==='--first')return;
   }
   console.log('completed',size-pending.length+i+group.length);
 }
 console.log("closing safeguards",await controls());
}
main().catch(e=>{console.error('Stopped safely',String(e.code??'').slice(0,12),['guard','size','hold','snapshot','budget','receipt','invalid','changed','busy','duplicate','incomplete'].includes(e.message)?e.message:'check dependencies');process.exitCode=1})
.finally(async()=>{delete process.env.SERPER_API_KEY;await live?.end();await db.end()});
