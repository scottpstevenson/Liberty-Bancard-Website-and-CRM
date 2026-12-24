/** Private DB/Redis runner; no inherited credentials or live-provider destinations. */
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import os from 'node:os';
import pg from 'pg';
import {buildLocalRehearsalEnvironment,launchLocalPostgres16} from './local-rehearsal-core';
import {launchSfp2060DisposableRedis} from './sfp2060-disposable-redis';
const root=fileURLToPath(new URL('../',import.meta.url));
async function run(script:string,env:NodeJS.ProcessEnv,args:string[]=[]){
 const code=await new Promise<number>((resolve,reject)=>{
  const child=spawn(process.execPath,['node_modules/tsx/dist/cli.mjs',script,...args],{cwd:root,env,stdio:'inherit'});
  const timer=setTimeout(()=>child.kill('SIGTERM'),420000);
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
 await admin.connect();const name='test_crm_design_'+randomUUID().replaceAll('-','');
 await admin.query(`CREATE DATABASE "${name}"`);
 const url=`postgresql://${os.userInfo().username}@localhost/${name}?host=${encodeURIComponent(cluster.socket.realpath)}&port=${cluster.port}`;
 Object.assign(env,{DATABASE_URL:url,TEST_DATABASE_URL:url});
 await run('scripts/migrate.ts',env);
 const mode=process.argv[2]??'services';
 if(mode==='built-review')for(const key of ['PR17_DESIGN_BUILD_SHA','PR17_DESIGN_BUILD_DIR'])if(process.env[key])env[key]=process.env[key];
 if(!['services','browser','trash','route-access','built-review'].includes(mode))throw new Error('Use services or browser');
 await run(mode==='built-review'?'scripts/test-pr17-built-design.ts':mode==='route-access'?'scripts/test-pr17-design-route-access.ts':mode==='trash'?'scripts/test-crm-trash-browser.ts':mode==='browser'?'scripts/test-crm-design-browser.ts':'scripts/test-crm-design-workspace.ts',env,process.argv.slice(3));
}finally{await admin.end();await redis?.stop();await cluster.stop()}
