import assert from 'node:assert/strict';import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
const h=await stage3BHttpFixture(async app=>{(await import('../../server/routes/deals')).registerDealsRoutes(app);(await import('../../server/routes/residuals')).registerResidualsRoutes(app);(await import('../../server/routes/crm-operations-extension')).registerCrmOperationsExtension(app)},undefined,{backgroundProfile:'off'});
let checks=0;const eq=(a:unknown,b:unknown,label:string)=>{assert.deepEqual(a,b,label);checks++;console.log('PASS',label)};
try{
 await h.pool.query(`UPDATE users SET first_name='Casey',last_name='Owner' WHERE id=$1`,[h.userId('agent')]);
 const c=(await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,assigned_to,record_class) VALUES('Named','Merchant','named-merchant@example.test','+15555550125',$1,'production') RETURNING id`,[h.email('agent')])).rows[0];
 const d=(await h.pool.query(`INSERT INTO deals(contact_id,name,owner,pipeline,stage,record_class) VALUES($1,'Named opportunity',$2,'sales','New Lead','production') RETURNING id`,[c.id,h.email('agent')])).rows[0];
 const deals=await h.request('admin','GET','/api/deals?pipeline=sales');eq(deals.status,200,'Pipeline read succeeds');eq(deals.body.data.find((r:any)=>r.id===d.id).ownerName,'Casey Owner','Pipeline resolves recorded owner name');
 const actor=(await h.request('admin','GET','/api/auth/user')).body;
 const impact=await h.request('admin','POST','/api/operations/recovery/preview',{kind:'contact',operation:'archive',ids:[c.id]},true,{'X-Operations-Actor':actor.id,'X-Operations-Version':String(actor.accountVersion)});eq(impact.status,200,'Recovery read succeeds');eq(impact.body.results[0].record.ownerName,'Casey Owner','Recovery preview resolves owner name');
 await h.pool.query(`INSERT INTO agent_payouts(agent_user_id,period_month) VALUES($1,'2026-12')`,[h.userId('agent')]);
 const payouts=await h.request('admin','GET','/api/payouts?month=2026-12');eq(payouts.status,200,'Payout read succeeds');eq(payouts.body[0].agentName,'Casey Owner','Payout displays payee name from stable user identity');
 const org=(await h.pool.query(`INSERT INTO partner_organizations(name,slug) VALUES('Named org','named-org') RETURNING id`)).rows[0];
 const person=(await h.pool.query(`INSERT INTO partners(company_name,contact_name) VALUES('Named Company','Named Partner') RETURNING id`)).rows[0];
 const options=await h.request('admin','GET',`/api/operations/partners/${org.id}/people-options?q=Named`);eq(options.status,200,'Named partner picker reads real options');eq(options.body.items.some((r:any)=>r.id===person.id&&r.name==='Named Partner'),true,'Picker returns stable ID and human name');
 eq((await h.request('agent','GET',`/api/operations/partners/${org.id}/people-options?q=Named`)).status,403,'Agent cannot access management partner picker');
 eq(h.externalCalls(),0,'No provider calls');console.log(`PASS ${checks} real HTTP record-name checks`);
}finally{await h.close()}
process.exit(0);
