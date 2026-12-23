/**
 * Local verification for the four original roadmap groups and the combined
 * review (5). An incomplete review is an explicit exit 2, never a green run.
 * No inherited database, provider credentials, or external transport.
 */
import assert from "node:assert/strict";
import {execFileSync,spawn} from "node:child_process";
import {randomUUID} from "node:crypto";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import os from "node:os";
import pg from "pg";
import {parse} from "csv-parse/sync";
import {libertyNavigation} from "../../client/src/lib/liberty-navigation";
import {launchLocalPostgres16,buildLocalRehearsalEnvironment} from "../local-rehearsal-core";
import {launchSfp2060DisposableRedis} from "../sfp2060-disposable-redis";

const args=process.argv.slice(2);
const group=Number(args[1]);
assert(args[0]==="--pr" && [1,2,3,4,5].includes(group) && args.slice(2).every(a=>a==="--evidence-only"),
  "Expected --pr 1..5 [--evidence-only]");
const only=args.includes("--evidence-only");
const git=(...a:string[])=>execFileSync("git",a,{encoding:"utf8"}).trim();
const sha=git("rev-parse","HEAD");
const directory=".local/roadmap/"+sha.slice(0,12)+"-"+randomUUID();
mkdirSync(directory,{recursive:true});
const load=(file:string)=>parse(readFileSync("docs/crm-completion/"+file+".csv"),{columns:true,bom:true,skip_empty_lines:true}) as Record<string,string>[];
const all=[...load("findings"),...load("acceptance")];
const reviewed=load("qa/independent-review");
const ids=(prefix:string,count:number)=>Array.from({length:count},(_,i)=>prefix+String(i+1).padStart(2,"0"));
const expected=[...ids("LB-UX-",56),...ids("DOC-",12),...ids("AC",17)].sort();
const key=(row:Record<string,string>)=>row.ID||row.Case;
for(const rows of [all,reviewed])assert.deepEqual(rows.map(key).sort(),expected,"Missing, unexpected or duplicated finding");
const first:Record<string,number>={};
for(const [i,items] of [
  "DOC-01 DOC-02 DOC-04 DOC-06 DOC-07 DOC-08 DOC-09 DOC-10 DOC-12 47 01 02 03 04 05 06 07 08 10 11 36 37 38 41 42 54",
  "DOC-03 DOC-05 DOC-11 09 12 13 14 17 18 19 20 25 28 29 33 44 45 48 49 AC01 AC02 AC03 AC04 AC05 AC11",
  "15 16 21 24 26 27 30 31 34 39 40 50 51 52 55 AC06 AC07 AC08 AC09 AC10 AC14 AC15 AC16",
  "22 23 32 35 43 46 56 53 AC12 AC13 AC17"
].entries())for(const code of items.split(" ")){
  const id=/^\d/.test(code)?"LB-UX-"+code:code;
  assert(!first[id],id);first[id]=i+1;
}
assert.deepEqual(Object.keys(first).sort(),expected);
const selected=all.filter(row=>group>=4||first[key(row)]===group);
const review=selected.map(row=>{
  const id=key(row),qa=reviewed.find(r=>r.ID===id)!;
  assert(row.Evidence.trim()&&qa.evidence.trim()&&qa.sha.trim(),id+" has no evidence");
  const pass=row.Status==="Passed locally"&&qa.local_verdict==="PASS";
  assert(pass||row.Remaining.trim(),id+" needs a disposition");
  return {id,pass,reviewedRevision:qa.sha,remaining:pass?null:row.Remaining};
});
const executions:{script:string;started:string;ended:string;exit:number;assertions:string[]}[]=[];
const started=new Date().toISOString();
const save=()=>{
 const open=review.filter(x=>!x.pass).map(x=>x.id);
 const receipt={sha,group,started,ended:new Date().toISOString(),only,review,executions,open};
 writeFileSync(directory+"/receipt.json",JSON.stringify(receipt,null,2)+"\n");
 console.log(JSON.stringify({directory,mode:only?"review ledger only":"targeted execution",reviewed:review.length,open:open.length}));
 if(open.length&&!process.exitCode)process.exitCode=2;
};
async function run(script:string,env:NodeJS.ProcessEnv,args:string[]=[]){
 const started=new Date().toISOString(),assertions:string[]=[];
 let output="";
 const exit=await new Promise<number>((resolve,reject)=>{
  const child=spawn(process.execPath,["node_modules/tsx/dist/cli.mjs",script,...args],{env,stdio:["ignore","pipe","pipe"]});
  for(const stream of [child.stdout,child.stderr])stream.on("data",b=>{output+=String(b)});
  child.once("error",reject);child.once("close",code=>resolve(code??1));
 });
 assertions.push(...output.split("\n").filter(line=>/^(PASS |ROLE RESULT |DEVICE )/.test(line)));
 executions.push({script,started,ended:new Date().toISOString(),exit,assertions});
 if(exit!==0)throw new Error(script+" failed\n"+output.slice(-1100));
 if(!script.endsWith("migrate.ts"))assert(assertions.length,script+" emitted no checks");
 if(args.includes("--all-screens")){
  assert.equal(assertions.filter(s=>s.startsWith("DEVICE ")).length,104);
  assert.equal(output.split("\n").filter(s=>s.startsWith("TOOL ")).length,libertyNavigation("admin").reduce((total,area)=>total+area.items.length-1,0));
  for(const role of ["admin","manager","agent","merchant","partner"])assert(assertions.includes("PASS browser "+role),role);
 }
}
async function execute(){
 const browser=group>=4;
 if(browser){
   const build=readFileSync("dist/RELEASE_SHA","utf8").trim();
   assert.equal(build,sha,"Build this revision before browser verification");
 }
 const cluster=await launchLocalPostgres16();
 let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
 const user=os.userInfo().username;
 const admin=new pg.Client({host:cluster.socket.realpath,user,port:cluster.port,database:"postgres"});
 try{
  const env=buildLocalRehearsalEnvironment({NODE_ENV:"test",TZ:"UTC",BACKGROUND_JOB_PROFILE:"off",VG_PROVIDER_DENY_MODE:"1",GHL_TRANSPORT_FAILFAST:"true",EMAIL_TRANSPORT_FAILFAST:"true",SMS_TRANSPORT_FAILFAST:"true"});
  env.SESSION_SECRET=randomUUID()+randomUUID();env.MERCHANT_DATA_ENCRYPTION_KEY=randomUUID();
  redis=await launchSfp2060DisposableRedis(env);
  await admin.connect();
  const cases:[string,string[]][]=[["test-liberty-rebuild",browser?["--browser","--tools","--all-screens"]:[]]];
  if(group===1||browser)cases.push(["test-team-intake-alerts",[]]);
  if(group===2||browser)cases.push(["test-liberty-sharing",browser?["--browser"]:[]]);
  if(browser)cases.push(["test-liberty-menus",[]]);
  for(const [file,flags] of cases){
    const name="liberty_"+randomUUID().replaceAll("-","")+"_test";
    await admin.query('CREATE DATABASE "'+name+'"');
    const url="postgresql://"+encodeURIComponent(user)+"@localhost/"+name+"?host="+encodeURIComponent(cluster.socket.realpath)+"&port="+cluster.port;
    Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url,REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:"test_"+randomUUID().replaceAll("-","")+"_"});
    await run("scripts/migrate.ts",env);
    await run("scripts/certification/"+file+".ts",env,flags);
  }
  assert.equal(git("rev-parse","HEAD"),sha,"Revision changed during verification");
 }finally{
  try{await admin.end()}finally{try{await redis?.stop()}finally{await cluster.stop()}}
 }
}
try{if(!only)await execute()}catch(error){process.exitCode=1;console.error(error)}finally{save()}
