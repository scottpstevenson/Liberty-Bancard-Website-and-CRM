/** One task-owned PostgreSQL/Redis fixture. No ambient database or provider settings. */
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from './local-rehearsal-core';
import {launchSfp2060DisposableRedis} from './sfp2060-disposable-redis';
const trash=process.argv.includes('--work-trash'),pr17=process.argv.includes('--pr17');
const output=process.cwd()+'/generated-artifacts/'+(trash?'crm-work-trash':'crm-operations-journey');await mkdir(output,{recursive:true});
const cluster=await launchLocalPostgres16();let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
async function run(script:string,env:NodeJS.ProcessEnv,logName:string){return new Promise<number>((resolve,reject)=>{let log='';const child=spawn(process.execPath,['--import','tsx',script],{env,stdio:['ignore','pipe','pipe']});child.stdout?.on('data',b=>{log+=String(b);process.stdout.write(b)});child.stderr?.on('data',b=>{log+=String(b);process.stderr.write(b)});child.on('error',reject);child.on('exit',async code=>{await writeFile(output+'/'+logName,log);resolve(code??1)});});}
try{
 const env={...buildLocalRehearsalEnvironment(),SESSION_SECRET:'operations-fixture-'+randomUUID(),MERCHANT_DATA_ENCRYPTION_KEY:'operations-fixture-'+randomUUID(),BACKGROUND_JOB_PROFILE:'off',BACKGROUND_PROFILE:'off',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true',APP_URL:'http://127.0.0.1:1',OPERATIONS_JOURNEY_OUTPUT:output,OPERATIONS_HTTP_ONLY:process.env.OPERATIONS_HTTP_ONLY,PR17_CASE:process.env.PR17_CASE};
 redis=await launchSfp2060DisposableRedis(env);Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
 const client=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'});await client.connect();const database='test_operations_journey_'+randomUUID().replaceAll('-','');await client.query(`CREATE DATABASE "${database}"`);await client.end();
 const url=`postgresql://${os.userInfo().username}@localhost/${database}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
 const migrated=await run('scripts/migrate.ts',env,'migration.log');if(migrated)throw Error('Task-owned migration failed; see isolated migration.log');
 const setup=new pg.Client({connectionString:url});await setup.connect();try{if(!(await setup.query("SELECT to_regclass('crm_master_record_retention') AS table_name")).rows[0].table_name)await setup.query(await readFile('migrations/0442_master_record_retention.sql','utf8'));}finally{await setup.end()}
 {const local=new pg.Client({connectionString:url});await local.connect();try{await local.query(await readFile('migrations/0444_work_local_trash.sql','utf8'));}finally{await local.end()}}
 process.exitCode=await run(pr17?'scripts/test-pr17-operations.ts':trash?'scripts/test-crm-work-trash.ts':'scripts/test-crm-operations-journey.ts',env,'runtime.log');
}finally{await redis?.stop();await cluster.stop();console.log('Stopped only this Operations fixture PostgreSQL/Redis resources.');}
