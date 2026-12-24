/** Independent, bounded acceptance run. Private DB/Redis, clean environment, no live providers. */
import {spawn} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from '../local-rehearsal-core';
import {launchSfp2060DisposableRedis} from '../sfp2060-disposable-redis';

const critical=process.argv.includes('--critical');
const journeys=process.argv.includes('--journeys');
const recovery=process.argv.includes('--recovery');
const designTail=process.argv.includes('--design-tail');
const canonical=process.argv.includes('--canonical-release');
const timeline=process.argv.includes('--timeline');
const operationsJourney=process.argv.includes('--operations-journey');
const trashBaseline=process.argv.includes('--trash-baseline');
const requestMaster=process.argv.includes('--request-master');
const workTrash=process.argv.includes('--work-trash');
const draftTrash=process.argv.includes('--draft-trash');
const contactTrash=process.argv.includes('--contact-trash');
const cold=process.argv.includes('--adopted-cold');
const pairedSuppression=process.argv.includes('--paired-suppression');
const coldCase=process.argv.find(arg=>arg.startsWith('--case='))?.slice(7)??'positive';
if(!['positive','uncertain','expiry','suppression'].includes(coldCase))throw Error('UNKNOWN_LOCAL_COLD_CASE');
const output='docs/crm-completion/qa'+(contactTrash?'/expanded-trash/contacts':draftTrash?'/expanded-trash/drafts':workTrash?'/expanded-trash/work':requestMaster?'/expanded-trash/request-master':trashBaseline?'/expanded-trash/baseline':operationsJourney?'/continued27/operations-journey':cold?'/continued27/adopted-cold/'+(pairedSuppression?'paired-suppression':coldCase):timeline?'/continued27/timeline':canonical?'/continued27/canonical':designTail?'/continued27/design-tail':recovery?'/continued27/recovery':journeys?'/continued27':critical?(process.argv.includes('--delta')?'/final-delta/critical':'/critical'):'');
mkdirSync(output,{recursive:true});
const run=async(script:string,env:NodeJS.ProcessEnv)=>{
  const log:string[]=[];
  const code=await new Promise<number>((resolve,reject)=>{
    const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',script],{env,stdio:['ignore','pipe','pipe']});
    for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>log.push(String(chunk)));
    const timer=setTimeout(()=>child.kill('SIGTERM'),journeys||operationsJourney?600000:180000);
    child.on('error',reject);child.on('exit',c=>{clearTimeout(timer);resolve(c??1)});
  });
  console.log(JSON.stringify({script,exit:code}));
  try{writeFileSync(`${output}/${script.split('/').pop()}.log`,log.join(''));}
  catch(error){console.error('QA_ARTIFACT_WRITE_FAILED',error instanceof Error?error.message:String(error));console.error(log.join('').slice(-6000));throw error;}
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
  // Limit WAL only inside this freshly created, launcher-owned cluster.
  await admin.query("ALTER SYSTEM SET max_wal_size='64MB'");
  await admin.query("ALTER SYSTEM SET min_wal_size='32MB'");
  await admin.query('SELECT pg_reload_conf()');
  const name=(operationsJourney?'test_operations_journey_':'test_crm_qa_')+randomUUID().replaceAll('-','');
  await admin.query(`CREATE DATABASE "${name}"`);
  const url=`postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
  Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
  // The default suite refuses to write its evidence inside the repository.
  env.PR17_QA_OUTPUT=mkdtempSync(path.join(os.tmpdir(),'crm-qa-evidence-'));
  if(operationsJourney)env.OPERATIONS_JOURNEY_OUTPUT=process.cwd()+'/'+output;
  if(cold)Object.assign(env,{CRM_COLD_CASE:coldCase,CRM_COLD_RESULT_DIR:output});
  if(pairedSuppression){if(!cold||coldCase!=='suppression')throw Error('PAIRED_SUPPRESSION_REQUIRES_SUPPRESSION_CASE');env.CRM_COLD_SUPPRESSION_COMPANION='1';}
  if(critical)env.CRM_QA_CRITICAL_RESULT_PATH=`${output}/runtime-results.json`;
  if(journeys&&process.argv.includes('--browser'))env.CRM_QA_JOURNEY_BROWSER='1';
  if(journeys&&process.argv.includes('--sales-browser'))Object.assign(env,{CRM_QA_JOURNEY_BROWSER:'1',CRM_QA_BROWSER_DEPARTMENT:'Sales'});
  if(await run('scripts/migrate.ts',env))throw new Error('QA_PRIVATE_MIGRATION_FAILED');
  if(workTrash||requestMaster){
    const target=new pg.Client({connectionString:url});await target.connect();
    try{
      // Older intermediate candidates left these unregistered. Apply only a
      // missing private schema feature; final registered migrations run above.
      const checks=[['0443_master_record_trash.sql',"SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='crm_master_record_retention' AND column_name='restore_state') present"],
        ...(workTrash?[['0444_work_local_trash.sql',"SELECT to_regclass('crm_work_trash') IS NOT NULL present"]]:[]),
        ['0446_intake_trash.sql',"SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_name='crm_intake_accountability' AND column_name='trashed_at') present"]];
      for(const [file,query] of checks)if(!(await target.query(query)).rows[0].present)await target.query(readFileSync(new URL('../../migrations/'+file,import.meta.url),'utf8'));
    }finally{await target.end();}
  }
  if(cold){const target=new pg.Client({connectionString:url});await target.connect();try{await target.query(readFileSync(new URL('../../migrations/0429_exact_future_adoption.sql',import.meta.url),'utf8'));}finally{await target.end();}}
  const code=await run(contactTrash?'scripts/qa/test-contact-trash-current.ts':draftTrash?'scripts/qa/test-draft-trash-independent.ts':workTrash?'scripts/qa/test-work-trash-independent.ts':requestMaster?'scripts/qa/test-request-master-trash.ts':trashBaseline?'scripts/qa/test-expanded-trash-baseline.ts':operationsJourney?'scripts/test-crm-operations-journey.ts':cold?'scripts/qa/test-adopted-cold-provider.ts':timeline?'scripts/qa/test-timeline-work.ts':canonical?'scripts/certification/test-canonical-release-authority.ts':designTail?'scripts/qa/test-crm-design-tail.ts':recovery?'scripts/qa/test-communications-followup.ts':journeys?'scripts/qa/test-crm-department-journeys.ts':critical?'scripts/qa/test-crm-critical-scenarios.ts':'scripts/qa/test-crm-independent.ts',env);
  process.exitCode=code;
}finally{await admin.end();await redis?.stop();await cluster.stop();}
