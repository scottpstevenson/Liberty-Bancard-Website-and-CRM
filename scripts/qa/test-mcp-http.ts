import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import express from 'express';
import {Client,StreamableHTTPClientTransport,LATEST_PROTOCOL_VERSION,SUPPORTED_PROTOCOL_VERSIONS} from '../../server/mcp/test/sdk-client';
import {stage3BHttpFixture} from '../fixtures/stage3-b-http';
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from '../certification-provider-deny';
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL='https://liberty.example.test';
const {registerLibertyMcp}=await import('../../server/routes/liberty-mcp');
delete process.env.LIBERTY_MCP_READ_ENABLED;
const disabled=express();registerLibertyMcp(disabled);
assert.equal(disabled.router.stack.filter((layer:any)=>layer.route).length,0,'default route stays absent');
process.env.LIBERTY_MCP_READ_ENABLED='true';process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED='true';
const h=await stage3BHttpFixture(async app=>{
 (await import('../../server/routes/contacts')).registerContactsRoutes(app);registerLibertyMcp(app);
},undefined,{backgroundProfile:'off'});
const clients:Client[]=[];
const one=async(q:string,args:unknown[]=[]) =>(await h.pool.query(q,args)).rows[0];
const receipt=(r:any)=>r.structuredContent?.receipt;
let negotiated='';
async function connect(role:string,lose?:{armed:boolean}){
 const session=h.sessions.get(role)!;
 const transport=new StreamableHTTPClientTransport(new URL(h.base+'/api/liberty/mcp'),{
  requestInit:{headers:{Cookie:session.cookie,'X-CSRF-Token':session.token,Origin:process.env.APP_URL!}},
  fetch:async(input,init)=>{
   const request=new Request(input,init),body=request.method==='POST'?await request.text():undefined;
   const response=await fetch(request.url,{method:request.method,headers:request.headers,body});
   if(body&&JSON.parse(body).method==='initialize'&&response.ok)negotiated=(await response.clone().json()).result.protocolVersion;
   if(lose?.armed&&body&&JSON.parse(body).method==='tools/call'){
    lose.armed=false;await response.arrayBuffer();throw new TypeError('Fixture lost reply after committed HTTP response');
   }
   return response;
  },
 });
 const client=new Client({name:'liberty-isolated-acceptance',version:'1.0.0'});clients.push(client);await client.connect(transport);
 return {client,transport};
}
const call=(client:Client,name:string,args:Record<string,unknown>)=>client.callTool({name,arguments:args});
try{
 const legacy=await connect('admin');
 assert.deepEqual((await legacy.client.listTools()).tools.map(t=>t.name),['companies_search','company_members','company_context'],'a global write flag cannot authorize inbox work without a grant');
 const person=await one("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class) VALUES('Robin','Example','5550008877',$1,'production') RETURNING id",[h.email('agent')]);
 const deal=await one("INSERT INTO deals(name,owner,contact_id,record_class) VALUES('Renewal',$1,$2,'production') RETURNING id",[h.email('agent'),person.id]);
 const task=await one("INSERT INTO tasks(title,assigned_to) VALUES('Check renewal',$1) RETURNING id",[h.email('agent')]);
 const ticket=await one("INSERT INTO tickets(subject,description,contact_id,assigned_to) VALUES('Question','Private contents',$1,$2) RETURNING id",[person.id,h.email('agent')]);
 const records={contact:[person.id],deal:[deal.id],task:[task.id],ticket:[ticket.id]};
 const allow=(role:string)=>[h.userId(role),{companyIds:[],fields:[],records}];
 process.env.LIBERTY_MCP_COMPANY_SCOPES=JSON.stringify(Object.fromEntries([allow('agent'),allow('other')]));
 const scoped=await connect('agent'),foreign=await connect('other');
 for(const [kind,[id]] of Object.entries(records)){
  const name=kind+'_context';
  const result=await call(scoped.client,name,{id});
  assert.equal(receipt(result)?.id,id,JSON.stringify(result));
  assert.deepEqual(Object.keys(receipt(result)).sort(),['id','label']);
  assert.equal((await call(foreign.client,name,{id})).isError,true);
  assert.equal((await call(scoped.client,name,{id:id+1})).isError,true);
 }
 // A summary is a separate grant. It adds names and next steps for the same records, still inside the caller's own rules.
 await one("UPDATE contacts SET company_name='Example Bakery',lifecycle_stage='Qualified' WHERE id=$1",[person.id]);
 await one("UPDATE deals SET stage='Proposal',next_action='Send the revised proposal' WHERE id=$1",[deal.id]);
 await one("INSERT INTO tasks(title,assigned_to,contact_id,due_date) VALUES('Call Robin back',$1,$2,'2030-01-02 15:00:00') RETURNING id",[h.email('agent'),person.id]);
 await one("UPDATE users SET first_name='Robin',last_name='Rep' WHERE id=$1",[h.userId('agent')]);
 await one("INSERT INTO crm_service_actions(ticket_id,next_action,updated_by) VALUES($1,'Check the statement',$2)",[ticket.id,h.userId('agent')]);
 const summarized=(role:string)=>[h.userId(role),{companyIds:[],fields:[],records,summary:true}];
 process.env.LIBERTY_MCP_COMPANY_SCOPES=JSON.stringify(Object.fromEntries([summarized('agent'),summarized('other')]));
 const facts=Object.fromEntries(await Promise.all(Object.entries(records).map(async([kind,[id]])=>[kind,receipt(await call(scoped.client,kind+'_context',{id}))])));
 assert.deepEqual(Object.keys(facts.contact).sort(),['company','id','label','nextStep','owner','stage','status']);
 assert.deepEqual([facts.contact.company,facts.contact.stage,facts.contact.owner,facts.contact.nextStep],['Example Bakery','Qualified','Robin Rep','Call Robin back']);
 assert.deepEqual(Object.keys(facts.deal).sort(),['id','label','nextStep','nextStepDue','owner','pipeline','stage']);
 assert.deepEqual([facts.deal.stage,facts.deal.owner,facts.deal.nextStep],['Proposal','Robin Rep','Send the revised proposal']);
 assert.deepEqual(Object.keys(facts.task).sort(),['due','id','label','owner','priority','state']);
 assert.deepEqual([facts.task.state,facts.task.owner],['open','Robin Rep']);
 assert.deepEqual(Object.keys(facts.ticket).sort(),['due','id','label','nextStep','owner','priority','status']);
 assert.deepEqual([facts.ticket.owner,facts.ticket.nextStep],['Robin Rep','Check the statement']);
 assert.doesNotMatch(JSON.stringify(facts),/@|5550008877|Private contents/,'a summary never carries an email, a phone number or a description');
 for(const [kind,[id]] of Object.entries(records)){
  assert.equal((await call(foreign.client,kind+'_context',{id})).isError,true,'a summary grant does not open another rep\'s record');
  assert.equal((await call(scoped.client,kind+'_context',{id:id+1})).isError,true,'a summary grant does not open an unlisted record');
 }
 process.env.LIBERTY_MCP_COMPANY_SCOPES=JSON.stringify(Object.fromEntries([allow('agent')]));
 assert.deepEqual(Object.keys(receipt(await call(scoped.client,'contact_context',{id:person.id}))).sort(),['id','label'],'removing the grant stops the extra facts at once');
 await one('UPDATE contacts SET assigned_to=NULL WHERE id=$1',[person.id]);
 assert.equal((await call(scoped.client,'contact_context',{id:person.id})).isError,true);
 delete process.env.LIBERTY_MCP_COMPANY_SCOPES;
 assert.equal((await call(scoped.client,'task_context',{id:task.id})).isError,true);
 const legacyHeaders={origin:process.env.APP_URL!,accept:'application/json, text/event-stream','mcp-protocol-version':'2025-06-18'};
 const legacyBody={jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'crm-independent-qa',version:'1.0.0'}}};
 const legacyInit=await h.request('admin','POST','/api/liberty/mcp',legacyBody,true,legacyHeaders);
 assert.equal(legacyInit.status,200);assert.equal(legacyInit.body.result.protocolVersion,'2025-06-18');
 const legacyList=await h.request('admin','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},true,{...legacyHeaders,'mcp-session-id':legacyInit.headers.get('mcp-session-id')!});
 assert.equal(legacyList.status,200);assert.deepEqual(legacyList.body.result.tools.map((t:any)=>t.name),['companies_search','company_members','company_context']);
 for(const role of ['merchant','partner'])assert.equal((await h.request(role,'POST','/api/liberty/mcp',legacyBody,true,legacyHeaders)).status,403);

 const company=await one("INSERT INTO companies(legal_name,record_class,created_by_user_id,edit_version) VALUES('MCP Fixture Company','production',$1,7) RETURNING id",[h.userId('agent')]);
 const otherCompany=await one("INSERT INTO companies(legal_name,record_class,created_by_user_id) VALUES('MCP Fixture Excluded','production',$1) RETURNING id",[h.userId('agent')]);
 assert.equal(receipt(await call(legacy.client,'companies_search',{q:'MCP Fixture'})).total,0);
 for(const name of ['company_context','company_members'])assert.equal((await call(legacy.client,name,{companyId:company.id})).isError,true);
 const grants:any={
  [h.userId('agent')]:{companyIds:[company.id],fields:['dba'],write:true},
  [h.userId('manager')]:{companyIds:[company.id],fields:['dba'],write:false},
  [h.userId('other')]:{companyIds:[company.id],fields:['dba'],write:true},
 };
 const setGrants=()=>{process.env.LIBERTY_MCP_COMPANY_SCOPES=JSON.stringify(grants)};setGrants();
 const lost={armed:false},writer=await connect('agent',lost),reader=await connect('manager'),other=await connect('other');
 assert.ok(SUPPORTED_PROTOCOL_VERSIONS.includes(negotiated));assert.equal(negotiated,LATEST_PROTOCOL_VERSION);
 const fallback=await h.request('manager','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:99,method:'initialize',params:{protocolVersion:'2099-01-01',capabilities:{},clientInfo:{name:'future-client-fixture',version:'1'}}},true,{origin:process.env.APP_URL!,accept:'application/json, text/event-stream'});
 assert.equal(fallback.status,200);assert.equal(fallback.body.result.protocolVersion,LATEST_PROTOCOL_VERSION,'SDK negotiates a supported alternative');

 assert.equal(writer.client.getServerVersion()?.name,'liberty-crm');assert.ok(writer.transport.sessionId);
 assert.notEqual(writer.transport.sessionId,reader.transport.sessionId);
 const temporary=await connect('manager'),terminatedId=temporary.transport.sessionId!;
 await temporary.transport.terminateSession();
 const terminated=await h.request('manager','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:100,method:'ping'},true,{origin:process.env.APP_URL!,'mcp-session-id':terminatedId,'mcp-protocol-version':negotiated});assert.equal(terminated.status,404,'SDK session termination removes the transport');

 const tools=(await writer.client.listTools()).tools.map(t=>t.name);
 assert.deepEqual(tools,['companies_search','company_members','company_context','company_change_propose','company_edit']);
 assert.ok(!(await reader.client.listTools()).tools.some(t=>t.name==='company_edit'));
 const search=receipt(await call(writer.client,'companies_search',{q:'MCP Fixture'}));
 assert.equal(search.total,1);assert.deepEqual(search.items.map((x:any)=>x.id),[company.id]);
 assert.equal((await call(writer.client,'company_context',{companyId:otherCompany.id})).isError,true);
 assert.equal((await call(other.client,'company_context',{companyId:company.id})).isError,true,'domain policy still applies inside grant');
 const context=receipt(await call(writer.client,'company_context',{companyId:company.id}));
 assert.equal(context.editVersion,7);assert.deepEqual(Object.keys(context.fields),['dba']);
 assert.equal((await call(writer.client,'company_change_propose',{companyId:company.id,expectedVersion:7,fields:{recordClass:'test'}})).isError,true);
 assert.equal((await call(writer.client,'company_change_propose',{companyId:company.id,expectedVersion:0,fields:{dba:'Invalid'}})).isError,true);
 assert.equal((await call(reader.client,'company_change_propose',{companyId:company.id,expectedVersion:7,fields:{dba:'Denied'}})).isError,true);
 const auditCount=async()=>Number((await one("SELECT count(*) n FROM audit_logs WHERE action='company_updated' AND entity_id=$1",[company.id])).n);
 const propose=async(version:number,dba:string)=>receipt(await call(writer.client,'company_change_propose',{companyId:company.id,expectedVersion:version,fields:{dba}}));
 const first=await propose(7,'MCP race');assert.ok(first.proposalId);assert.equal(await auditCount(),0);
 assert.deepEqual(first.before,{dba:null});assert.deepEqual(first.after,{dba:'MCP race'});
 assert.equal(first.externalEffects,false,'The reviewable diff is local and carries only granted fields');
 assert.equal((await h.request('other','PUT','/api/companies/'+company.id,{expectedVersion:7,dba:'Denied'})).status,404,'UI and MCP both deny unrelated reps');
 assert.equal((await h.request('agent','PUT','/api/companies/'+company.id,{expectedVersion:7,dba:42})).status,400);
 assert.equal((await call(writer.client,'company_change_propose',{companyId:company.id,expectedVersion:7,fields:{dba:42}})).isError,true,'shared UI/MCP field validation');
 assert.equal((await h.request('agent','PUT','/api/companies/'+company.id,{expectedVersion:6,dba:'Stale'})).status,409);
 assert.equal((await call(writer.client,'company_change_propose',{companyId:company.id,expectedVersion:6,fields:{dba:'Stale'}})).isError,true);
 assert.equal(await auditCount(),0,'invalid, stale and denied UI/MCP requests do not mutate audit');

 assert.equal((await call(other.client,'company_edit',{proposalId:first.proposalId,commandId:randomUUID()})).isError,true,'proposal belongs to its original SDK session');

 const race=await Promise.all([
  h.request('agent','PUT','/api/companies/'+company.id,{expectedVersion:7,dba:'UI race'}),
  call(writer.client,'company_edit',{proposalId:first.proposalId,commandId:randomUUID()}),
 ]);
 assert.equal((race[0].status===200?1:0)+(race[1].isError?0:1),1,'UI/MCP version race has exactly one winner');
 assert.equal(race[0].status===200?(race[1].structuredContent as any).status:race[0].status,409,'The losing writer receives an explicit conflict');
 assert.equal((await one('SELECT dba FROM companies WHERE id=$1',[company.id])).dba,race[0].status===200?'UI race':'MCP race','Conflict preserves the winning value');
 assert.equal((await one('SELECT edit_version FROM companies WHERE id=$1',[company.id])).edit_version,8);assert.equal(await auditCount(),1);
 const second=await propose(8,'SDK committed');const commandId=randomUUID();lost.armed=true;
 await assert.rejects(()=>call(writer.client,'company_edit',{proposalId:second.proposalId,commandId}));
 const replay=await call(writer.client,'company_edit',{proposalId:second.proposalId,commandId});
 assert.equal(replay.isError,undefined);assert.equal(receipt(replay).version,9);assert.equal(receipt(replay).externalEffects,false);
 const reconnected=await connect('agent');
 assert.deepEqual(receipt(await call(reconnected.client,'company_context',{companyId:company.id,commandId})).commandReceipt,receipt(replay),'durable outcome recovers in a new SDK session');

 assert.equal(await auditCount(),2);assert.equal(Number((await one("SELECT count(*) n FROM crm_records_commands WHERE actor_id=$1 AND command_id=$2",[h.userId('agent'),commandId])).n),1);
 const changed=await propose(9,'Different intent');
 const conflict=await call(writer.client,'company_edit',{proposalId:changed.proposalId,commandId});
 assert.equal(conflict.isError,true);assert.equal((conflict.structuredContent as any).status,409);
 const beforeFailure=await auditCount(),failCommand=randomUUID();
 await h.pool.query(`CREATE FUNCTION mcp_fixture_reject_receipt() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.command_id='${failCommand}'::uuid THEN RAISE EXCEPTION 'fixture receipt unavailable'; END IF; RETURN NEW; END $$`);
 await h.pool.query('CREATE TRIGGER mcp_fixture_receipt BEFORE INSERT ON crm_records_commands FOR EACH ROW EXECUTE FUNCTION mcp_fixture_reject_receipt()');
 assert.equal((await call(writer.client,'company_edit',{proposalId:changed.proposalId,commandId:failCommand})).isError,true);
 assert.equal((await one('SELECT edit_version FROM companies WHERE id=$1',[company.id])).edit_version,9);assert.equal(await auditCount(),beforeFailure,'receipt failure rolls edit and audit back');
 await h.pool.query('DROP TRIGGER mcp_fixture_receipt ON crm_records_commands');
 grants[h.userId('agent')].fields=[];setGrants();
 assert.equal((await call(writer.client,'company_edit',{proposalId:changed.proposalId,commandId:randomUUID()})).isError,true,'field grant is rechecked at apply');
 grants[h.userId('agent')].fields=['dba'];setGrants();
 process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED='false';
 assert.equal((await call(writer.client,'company_edit',{proposalId:changed.proposalId,commandId:randomUUID()})).isError,true,'write kill switch is checked at apply');
 process.env.LIBERTY_MCP_LOCAL_WRITE_ENABLED='true';
 await h.login('manager');
 const separateLogin=await h.request('manager','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:89,method:'ping'},true,{origin:process.env.APP_URL!,'mcp-session-id':reader.transport.sessionId!,'mcp-protocol-version':negotiated});
 assert.equal(separateLogin.status,404,'same user in a different authenticated login cannot borrow an SDK session');

 const csrf=await h.request('agent','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:90,method:'ping'},false,{origin:process.env.APP_URL!,'mcp-session-id':writer.transport.sessionId!,'mcp-protocol-version':negotiated});assert.equal(csrf.status,403);
 const hijack=await h.request('other','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:91,method:'ping'},true,{origin:process.env.APP_URL!,'mcp-session-id':writer.transport.sessionId!,'mcp-protocol-version':negotiated});assert.equal(hijack.status,404);
 const crossOrigin=await h.request('agent','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:92,method:'ping'},true,{origin:'https://other.example.test','mcp-session-id':writer.transport.sessionId!,'mcp-protocol-version':negotiated});assert.equal(crossOrigin.status,403);
 const unsupported=await h.request('agent','POST','/api/liberty/mcp',{jsonrpc:'2.0',id:93,method:'ping'},true,{origin:process.env.APP_URL!,accept:'application/json, text/event-stream','mcp-session-id':writer.transport.sessionId!,'mcp-protocol-version':'2099-01-01'});assert.equal(unsupported.status,400);
 await assert.rejects(h.pool.query('UPDATE companies SET created_by_user_id=$1 WHERE id=$2',[h.userId('other'),company.id]),/COMPANY_CREATOR_IS_IMMUTABLE/);
 await h.pool.query('UPDATE companies SET steward_user_id=$1 WHERE id=$2',[h.userId('other'),company.id]);
 assert.equal((await one('SELECT created_by_user_id FROM companies WHERE id=$1',[company.id])).created_by_user_id,h.userId('agent'),'ownership revocation preserves creator attribution');
 assert.equal((await call(writer.client,'company_edit',{proposalId:second.proposalId,commandId})).isError,true,'receipt replay cannot bypass revoked object access');
 await h.pool.query("UPDATE users SET account_version=account_version+1 WHERE id=$1",[h.userId('agent')]);
 await assert.rejects(()=>writer.client.listTools(),'revoked account session cannot list or invoke capabilities');
 assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
 console.log(JSON.stringify({result:'PASS',sdk:'@modelcontextprotocol/sdk@1.32.3',protocol:negotiated,checks:['real SDK initialize/list/call','individual sessions','scoped counts and fields','read-only and unauthorized principals','UI/MCP version race','lost-response idempotent replay','atomic receipt rollback','CSRF/origin/session/protocol guards','live grant/object/account revocation'],externalCalls:0}));
}finally{await Promise.allSettled(clients.map(client=>client.close()));await h.close()}
