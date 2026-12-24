/** Bounded PR17 real-owner checks. Evidence must live outside the repository. */
import {spawn} from 'node:child_process';
import {mkdirSync,writeFileSync} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from './local-rehearsal-core';
import {launchSfp2060DisposableRedis} from './sfp2060-disposable-redis';
const requested=process.env.PR17_QA_OUTPUT;
const testCase=process.argv.find(value=>value.startsWith('--case='))?.slice(7)??'reporting';
const cases={reporting:'scripts/test-pr17-reporting-runtime.ts',mcp:'scripts/qa/test-mcp-http.ts',timeline:'scripts/qa/test-timeline-work.ts',teams:'scripts/qa/test-pr17-team-views.ts',people:'scripts/qa/test-pr17-people-facts.ts',large:'scripts/qa/test-large-review.ts',domains:'scripts/qa/test-crm-independent.ts',visibility:'scripts/pr17/visibility.ts',recovery:'scripts/qa/test-communications-followup.ts',mailbox:'scripts/pr17/mailbox-fixture.ts',history:'scripts/qa/test-pr17-movement-independent.ts',ownership:'scripts/qa/test-pr17-ownership-independent.ts'};
const extraCases={'archive-handoff':'scripts/qa/test-pr17-archive-handoff.ts','report-access':'scripts/qa/test-pr17-scheduled-report-access.ts','contact-history':'scripts/qa/test-pr17-contact-history-independent.ts',trash:'scripts/qa/test-combined-trash.ts'};
const script=cases[testCase as keyof typeof cases]??extraCases[testCase as keyof typeof extraCases];
if(!script)throw Error('Unknown focused PR17 QA case');
if(!requested||!path.isAbsolute(requested)||!path.relative(process.cwd(),requested).startsWith('..'))throw Error('Set PR17_QA_OUTPUT to a task-owned directory outside the repository');
const output=path.resolve(requested);mkdirSync(output,{recursive:true});
const cluster=await launchLocalPostgres16();
const admin=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'});
let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
const run=async(file:string,env:NodeJS.ProcessEnv)=>{
 const chunks:string[]=[];
 const exit=await new Promise<number>((resolve,reject)=>{const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',file],{env,stdio:['ignore','pipe','pipe']});
  for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>chunks.push(String(chunk)));
  const timer=setTimeout(()=>child.kill('SIGTERM'),180000);child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);resolve(code??1)});
 });writeFileSync(path.join(output,path.basename(file)+'.log'),chunks.join(''));console.log(JSON.stringify({file,exit}));return exit;
};
try{
 const env=buildLocalRehearsalEnvironment({NODE_ENV:'test',BACKGROUND_JOB_PROFILE:'off',VG_PROVIDER_DENY_MODE:'1',GHL_TRANSPORT_FAILFAST:'true',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true'});
 Object.assign(env,{SESSION_SECRET:'isolated-pr17-runtime-session',MERCHANT_DATA_ENCRYPTION_KEY:'isolated-pr17-runtime-encryption',PR17_QA_OUTPUT:output});
 redis=await launchSfp2060DisposableRedis(env);Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
 await admin.connect();await admin.query("ALTER SYSTEM SET max_wal_size='64MB'");await admin.query("ALTER SYSTEM SET min_wal_size='32MB'");await admin.query('SELECT pg_reload_conf()');
 const name='test_crm_pr17_qa_'+randomUUID().replaceAll('-','');await admin.query(`CREATE DATABASE "${name}"`);
 const url=`postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
 Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
 if(await run('scripts/migrate.ts',env))throw Error('PRIVATE_MIGRATION_FAILED');
 process.exitCode=await run(script,env);
}finally{await admin.end();await redis?.stop();await cluster.stop();}
