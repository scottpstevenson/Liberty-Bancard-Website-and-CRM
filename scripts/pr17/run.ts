/** Fresh task-owned Postgres/Redis; all logs remain in a temporary directory. */
import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir,userInfo} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from '../local-rehearsal-core';
import {launchSfp2060DisposableRedis} from '../sfp2060-disposable-redis';
const test=process.argv.find(a=>a.startsWith('--case='))?.slice(7)??'locking';
if(!['locking','receipts','inbox','sequences','visibility','guidance','mailbox-fixture','live-chat','populated-contract','populated-pointer','ui'].includes(test))throw Error('Unknown focused PR17 case');
const directory=mkdtempSync(join(tmpdir(),'crm-pr17-'));
const cluster=await launchLocalPostgres16();let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
const admin=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:userInfo().username,database:'postgres'});
try{
 const env=buildLocalRehearsalEnvironment({NODE_ENV:'test',BACKGROUND_JOB_PROFILE:'off',VG_PROVIDER_DENY_MODE:'1',GHL_TRANSPORT_FAILFAST:'true',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true'});
 Object.assign(env,{SESSION_SECRET:'private-pr17-fixture-session',MERCHANT_DATA_ENCRYPTION_KEY:'private-pr17-fixture-encryption'});
 redis=await launchSfp2060DisposableRedis(env);Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
 await admin.connect();await admin.query("ALTER SYSTEM SET max_wal_size='64MB'");await admin.query("ALTER SYSTEM SET min_wal_size='32MB'");await admin.query('SELECT pg_reload_conf()');
 const name='test_crm_pr17_'+randomUUID().replaceAll('-','');await admin.query(`CREATE DATABASE "${name}"`);
 Object.assign(env,{DATABASE_URL:`postgresql://${userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`});env.TEST_DATABASE_URL=env.DATABASE_URL;env.CRM_PR17_FOCUS=process.argv.find(a=>a.startsWith('--focus='))?.slice(8);
 const run=async(file:string)=>{const chunks:string[]=[];const code=await new Promise<number>((resolve,reject)=>{const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',file],{env,stdio:['ignore','pipe','pipe']});for(const s of [child.stdout,child.stderr])s.on('data',d=>chunks.push(String(d)));const timer=setTimeout(()=>child.kill('SIGTERM'),180000);child.on('error',reject);child.on('exit',c=>{clearTimeout(timer);resolve(c??1)});});writeFileSync(join(directory,file.split('/').pop()+'.log'),chunks.join(''));if(code)process.stderr.write(chunks.join('').slice(-5000));else console.log(chunks.join('').split('\n').filter(l=>l.startsWith('PASS')).join('\n'));return code;};
 if(await run('scripts/migrate.ts'))throw Error('Private migration failed');
 if(!process.argv.includes('--baseline')){const target=new pg.Client({connectionString:env.DATABASE_URL});await target.connect();try{for(const file of ['0452_nonblocking_draft_child_claims.sql',...(test==='locking'?[]:['0453_quarantined_native_capture.sql']),...(['inbox','sequences','visibility','guidance','mailbox-fixture','live-chat','populated-contract','populated-pointer','ui'].includes(test)?['0454_stored_inbox.sql',...(['visibility'].includes(test)?['0455_message_visibility_lookup.sql']:[])]:[])])await target.query(readFileSync(new URL('../../migrations/'+file,import.meta.url),'utf8'));}finally{await target.end();}}
 process.exitCode=await run('scripts/pr17/'+test+'.ts');console.log(`PR17 ${test}: exit ${process.exitCode}; temporary evidence ${directory}`);
}finally{await admin.end();await redis?.stop();await cluster.stop();}
