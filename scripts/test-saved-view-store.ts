/** Atomic saved-view persistence on the runner-owned disposable database only. */
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const target=new URL(process.env.DATABASE_URL??'');assert.equal(target.pathname,'/test_crm_records');assert.match(target.searchParams.get('host')??'',/^\/tmp\/lb-records-[a-z0-9_]+\/socket$/);
globalThis.fetch=async()=>{throw Error('Provider egress denied');};
const {pool}=await import('../server/db');
const {savedViewCreate,createWorkspaceView,readWorkspaceViews,editWorkspaceView}=await import('../server/services/records-saved-views');
const client=new pg.Client({connectionString:process.env.DATABASE_URL});await client.connect();let checks=0;
const eq=(a:unknown,b:unknown,message:string)=>{assert.deepEqual(a,b,message);checks++;};
try{
 await client.query(`INSERT INTO users(id,email,role) VALUES('views-a','views-a@example.test','agent'),('views-b','views-b@example.test','agent')`);
 const actors=Object.fromEntries((await client.query(`SELECT id,auth_epoch,account_version FROM users`)).rows.map(r=>[r.id,{id:r.id,authEpoch:r.auth_epoch,accountVersion:r.account_version}]));
 const input={name:'My due work',entityType:'task' as const,filters:{filterStatus:'open'},layout:{version:1 as const,columns:['title','priority','owner'],sorts:[{field:'dueDate',direction:'asc' as const}],viewType:'table' as const},commandId:randomUUID()};
 const created=await createWorkspaceView(actors['views-a'],input);eq(created.version,1,'Filters and presentation create one initial version');
 eq((await createWorkspaceView(actors['views-a'],input)).id,created.id,'Retry returns same personal view');
 const rows=await readWorkspaceViews(actors['views-a'],'task');eq(rows.length,1,'Replay created one row');eq(rows[0].layout,input.layout,'Column order, visibility, sorting and type persist atomically');eq(rows[0].filters,input.filters,'Filters persist in the same row');
 eq((await readWorkspaceViews(actors['views-b'],'task')).length,0,'Another principal cannot see private presentation');
 await assert.rejects(()=>createWorkspaceView(actors['views-a'],{...input,name:'Changed retry'}),(e:any)=>e.status===409);checks++;
 await assert.rejects(()=>createWorkspaceView(actors['views-a'],{...input,commandId:randomUUID(),layout:{...input.layout,sorts:[{field:'related',direction:'asc'}]}}),(e:any)=>e.status===400);checks++;
 eq(savedViewCreate.safeParse({...input,userId:'views-b'}).success,false,'Client cannot supply another owner');
 await assert.rejects(()=>editWorkspaceView(actors['views-b'],created.id,{expectedVersion:1,name:'Foreign edit',commandId:randomUUID()}),(e:any)=>e.status===404);checks++;
 await editWorkspaceView(actors['views-a'],created.id,{expectedVersion:1,layout:{...input.layout,columns:['title','owner'],sorts:[{field:'priority',direction:'desc'}]},commandId:randomUUID()});
 eq((await readWorkspaceViews(actors['views-a'],'task'))[0].version,2,'Presentation edit advances the fenced version');
 await assert.rejects(()=>editWorkspaceView(actors['views-a'],created.id,{expectedVersion:1,name:'Stale edit',commandId:randomUUID()}),(e:any)=>e.status===409);checks++;
 console.log(`PASS ${checks} focused saved-view store checks; no provider calls`);
}finally{await client.end();await pool.end();}
