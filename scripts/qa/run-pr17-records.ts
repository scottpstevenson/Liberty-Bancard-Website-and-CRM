/** Task-owned, loopback-only synthetic browser fixture. Never consumes ambient DATABASE_URL. */
import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from '../local-rehearsal-core';
import {launchSfp2060DisposableRedis} from '../sfp2060-disposable-redis';
const serve=false;
const testCase=process.argv.find(a=>a.startsWith('--case='))?.slice(7)??'contacts';
const testScript=process.argv.find(a=>a.startsWith('--script='))?.slice(9)??({contacts:'scripts/qa/test-pr17-contact-edits.ts',wizard:'scripts/qa/test-pr17-wizard-archive.ts',orgs:'scripts/qa/test-pr17-partner-archive.ts',agents:'scripts/qa/test-pr17-agent-deactivate.ts',steward:'scripts/qa/test-pr17-company-steward.ts',names:'scripts/qa/test-pr17-record-names.ts',classification:'scripts/qa/test-pr17-classification-review.ts',sources:'scripts/qa/test-pr17-task-sources.ts',response:'scripts/qa/test-pr17-response-queue.ts',people:'scripts/qa/test-pr17-people-facts.ts',teams:'scripts/qa/test-pr17-team-views.ts',history:'scripts/qa/test-pr17-contact-history.ts',eligibility:'scripts/qa/test-pr17-portfolio-eligibility.ts',matches:'scripts/qa/test-pr17-intake-matches.ts',companies:'scripts/qa/test-pr17-company-directory.ts'} as Record<string,string>)[testCase];
if(!testScript)throw Error('Unknown records test case');
const directory=await mkdtemp('/tmp/crm-records-browser-');
const cluster=await launchLocalPostgres16();let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
const admin=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'});
let child:ReturnType<typeof spawn>|undefined;
const run=async(script:string,env:NodeJS.ProcessEnv)=>new Promise<void>((resolve,reject)=>{
 const processChild=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',script],{env,stdio:['ignore','pipe','pipe']});let log='';
 processChild.stdout?.on('data',b=>{log+=String(b)});processChild.stderr?.on('data',b=>{log+=String(b)});
 processChild.on('exit',async code=>{await writeFile(directory+'/migration.log',log,{mode:0o600});code===0?resolve():reject(Error('Private fixture migration failed; see '+directory+'/migration.log'))});processChild.on('error',reject);
});
try{
 const env=buildLocalRehearsalEnvironment({NODE_ENV:'test',BACKGROUND_JOB_PROFILE:'off',BACKGROUND_PROFILE:'off',VG_PROVIDER_DENY_MODE:'1',GHL_TRANSPORT_FAILFAST:'true',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true'});
 Object.assign(env,{SESSION_SECRET:'isolated-records-fixture-'+randomUUID(),MERCHANT_DATA_ENCRYPTION_KEY:'isolated-records-fixture-'+randomUUID()});
 redis=await launchSfp2060DisposableRedis(env);Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
 await admin.connect();const database='test_records_browser_'+randomUUID().replaceAll('-','');await admin.query(`CREATE DATABASE "${database}"`);
 const url=`postgresql://${os.userInfo().username}@localhost/${database}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
 Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
 await run('scripts/migrate.ts',env);
 const local=new pg.Client({connectionString:url});await local.connect();
 try{for(const migration of ['migrations/0442_master_record_retention.sql','migrations/0443_master_record_trash.sql','migrations/0447_contact_edit_version.sql','migrations/0448_partner_org_archive.sql','migrations/0449_company_steward.sql','migrations/0451_saved_view_team_grants.sql'])await local.query(await readFile(migration,'utf8'))}finally{await local.end()}
 Object.assign(env,{RECORDS_BROWSER_FIXTURE_DIRECTORY:directory,RECORDS_BROWSER_FIXTURE_MODE:serve?'serve':'smoke'});
 console.log('Private records browser fixture output: '+directory);
 child=spawn(process.execPath,['--import','tsx',testScript],{env,stdio:['ignore','pipe','pipe']});
 let log='';child.stdout?.on('data',b=>{const s=String(b);log+=s;process.stdout.write(s)});child.stderr?.on('data',b=>{const s=String(b);log+=s;process.stderr.write(s)});
 const terminate=()=>child?.kill('SIGTERM');process.once('SIGINT',terminate);process.once('SIGTERM',terminate);
 const code=await new Promise<number>((resolve,reject)=>{child!.on('exit',c=>resolve(c??1));child!.on('error',reject)});
 await writeFile(directory+'/runtime.log',log,{mode:0o600});process.exitCode=code;
 process.removeListener('SIGINT',terminate);process.removeListener('SIGTERM',terminate);
}finally{child?.kill('SIGTERM');await admin.end();await redis?.stop();await cluster.stop();console.log('Stopped only the task-owned fixture resources. Evidence: '+directory)}
