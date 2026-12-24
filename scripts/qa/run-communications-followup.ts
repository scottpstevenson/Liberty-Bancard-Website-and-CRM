/** Independent, bounded acceptance run. Private DB/Redis, clean environment, no live providers. */
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from '../local-rehearsal-core';
import {launchSfp2060DisposableRedis} from '../sfp2060-disposable-redis';

const trashBrowser=process.argv.includes('--draft-trash-browser'),trash=trashBrowser||process.argv.includes('--draft-trash');
const browser=process.argv.includes('--marketing-browser');
const critical=false,canonical=process.argv.includes('--canonical'),cold=process.argv.includes('--adopted-cold');
const coldCase=process.argv.find(arg=>arg.startsWith('--case='))?.slice(7)??'positive';
if(!['positive','uncertain','expiry','suppression'].includes(coldCase))throw Error('UNKNOWN_LOCAL_COLD_CASE');
const output=trash?'artifacts/communications/draft-trash':'artifacts/communications/followup'+(browser?'/marketing-browser':canonical?'/canonical':cold?'/adopted-cold/'+coldCase:'');
mkdirSync(output,{recursive:true});
const run=async(script:string,env:NodeJS.ProcessEnv)=>{
  const log:string[]=[];
  const code=await new Promise<number>((resolve,reject)=>{
    const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',script],{env,stdio:['ignore','pipe','pipe']});
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>log.push(String(chunk)));
    const timer=setTimeout(()=>child.kill('SIGTERM'),browser||trashBrowser?45*60*1000:180000);
    child.on('error',reject);child.on('exit',c=>{clearTimeout(timer);resolve(c??1)});
  });
  writeFileSync(`${output}/${script.split('/').pop()}.log`,log.join(''));
  console.log(JSON.stringify({script,exit:code}));
  return code;
};
const cluster=await launchLocalPostgres16();
let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
const admin=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'});
try{
  const env=buildLocalRehearsalEnvironment({NODE_ENV:'test',BACKGROUND_JOB_PROFILE:'off',VG_PROVIDER_DENY_MODE:'1',
    GHL_TRANSPORT_FAILFAST:'true',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true',
    });
  // The shared launcher intentionally scrubs every secret-like override.
  // Mint fixture-only values after that scrub, never inherit host credentials.
  Object.assign(env,{SESSION_SECRET:'crm-qa-private-fixture-never-production',MERCHANT_DATA_ENCRYPTION_KEY:'crm-qa-private-fixture-key-never-production'});
  redis=await launchSfp2060DisposableRedis(env);
  Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
  await admin.connect();
  // Only this launcher-owned disposable cluster. Bound WAL disk peaks without
  // disabling fsync, changing business gates, or touching a shared database.
  await admin.query("ALTER SYSTEM SET max_wal_size='64MB'");
  await admin.query("ALTER SYSTEM SET min_wal_size='32MB'");
  await admin.query("SELECT pg_reload_conf()");
  const name='test_crm_qa_'+randomUUID().replaceAll('-','');
  await admin.query(`CREATE DATABASE "${name}"`);
  const url=`postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
  Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
  if(browser)env.CRM_MARKETING_RESULT_DIR=output;
  if(trashBrowser)env.CRM_DRAFT_TRASH_BROWSER='1';
  if(cold){env.CRM_COLD_CASE=coldCase;env.CRM_COLD_RESULT_DIR=output;}
  if(critical)env.CRM_QA_CRITICAL_RESULT_PATH=`${output}/runtime-results.json`;
  if(await run('scripts/migrate.ts',env))throw new Error('QA_PRIVATE_MIGRATION_FAILED');
  if(canonical||cold||browser||trash){
    const target=new pg.Client({connectionString:url});await target.connect();
    try{await target.query(readFileSync(new URL('../../migrations/0429_exact_future_adoption.sql',import.meta.url),'utf8'));/* scripts/migrate.ts now applies 0445 itself; only an older checkout still needs it here. */if(trash&&!(await target.query("SELECT to_regclass('crm_draft_trash') IS NOT NULL present")).rows[0].present)await target.query(readFileSync(new URL('../../migrations/0445_local_draft_trash.sql',import.meta.url),'utf8'));}finally{await target.end();}
  }
  const code=await run(trash?'scripts/qa/test-draft-trash.ts':browser?'scripts/qa/serve-marketing-browser-fixture.ts':canonical?'scripts/certification/test-canonical-release-authority.ts':cold?'scripts/qa/test-adopted-cold-provider.ts':'scripts/qa/test-communications-followup.ts',env);
  process.exitCode=code;
}finally{await admin.end();await redis?.stop();await cluster.stop();}
