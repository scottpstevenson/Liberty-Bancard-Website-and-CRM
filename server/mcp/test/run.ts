/** Private DB/Redis runner; no inherited credentials or live-provider destinations. */
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from '../../../scripts/local-rehearsal-core';
import {launchSfp2060DisposableRedis} from '../../../scripts/sfp2060-disposable-redis';
const root=fileURLToPath(new URL('../../../',import.meta.url));
async function run(script:string,env:NodeJS.ProcessEnv){
 const code=await new Promise<number>((resolve,reject)=>{
  const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',script],{cwd:root,env,stdio:'inherit'});
  const timer=setTimeout(()=>child.kill('SIGTERM'),180000);
  child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);resolve(code??1)});
 });
 if(code)throw new Error(script+' failed: '+code);
}
const cluster=await launchLocalPostgres16();
let redis:Awaited<ReturnType<typeof launchSfp2060DisposableRedis>>|undefined;
const admin=new pg.Client({host:cluster.socket.realpath,port:cluster.port,user:os.userInfo().username,database:'postgres'});
try{
 const env=buildLocalRehearsalEnvironment({BACKGROUND_JOB_PROFILE:'off',EMAIL_TRANSPORT_FAILFAST:'true',SMS_TRANSPORT_FAILFAST:'true'});
 redis=await launchSfp2060DisposableRedis(env);
 Object.assign(env,{REDIS_URL:redis.url,TEST_REDIS_URL:redis.url,TEST_REDIS_PREFIX:redis.prefix});
 await admin.connect();const name='test_crm_mcp_'+randomUUID().replaceAll('-','');
 await admin.query(`CREATE DATABASE "${name}"`);
 const url=`postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
 Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
 await run('scripts/migrate.ts',env);
 await run('scripts/qa/test-mcp-http.ts',env);
}finally{await admin.end();await redis?.stop();await cluster.stop()}
