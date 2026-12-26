import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import path from "node:path";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {privateStage3Browser} from "../fixtures/private-stage3-browser";
import {libertyNavigation,activeDestination} from "../../client/src/lib/liberty-navigation";

const nav=libertyNavigation("admin");
assert.equal(nav.length,13);
for(const role of ["admin","manager","agent"]) for(const area of libertyNavigation(role)){
  for(const entry of area.items){
    const [p,q=""]=entry.href.split("?");
    assert.equal(activeDestination(role,p,q).area,area.name,entry.href);
  }
}
assert.equal(libertyNavigation("merchant").length,0);
process.env.APP_URL="https://liberty.example.test";
process.env.LIBERTY_MCP_READ_ENABLED="true";
const h=await stage3BHttpFixture(async app=>{
  (await import("../../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../../server/routes/templates-settings")).registerTemplatesSettingsRoutes(app);
  (await import("../../server/routes/admin")).registerAdminRoutes(app);
  (await import("../../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../../server/routes/merchants")).registerMerchantsRoutes(app);
  (await import("../../server/routes/canonical-enrichment")).registerCanonicalEnrichmentRoutes(app);
  (await import("../../server/routes/boarding")).registerBoardingRoutes(app);
  (await import("../../server/routes/live-chat")).registerLiveChatRoutes(app);
  (await import("../../server/routes/imports")).registerImportsRoutes(app);
  (await import("../../server/routes/portfolio")).registerPortfolioRoutes(app);
  (await import("../../server/routes/documents")).registerDocumentsRoutes(app);
  (await import("../../server/routes/crm-directory")).registerDirectory(app);
  (await import("../../server/routes/campaigns")).registerCampaignsRoutes(app);
  (await import("../../server/routes/search")).registerSearchRoutes(app);
  (await import("../../server/routes/routes-revenue")).registerRevenueRoutes(app);
  (await import("../../server/routes/deals")).registerDealsRoutes(app);
  (await import("../../server/routes/analytics")).registerAnalyticsRoutes(app);
  (await import("../../server/routes/partners")).registerPartnersRoutes(app);
  (await import("../../server/routes/intake-center")).registerIntakeCenterRoutes(app);
  (await import("../../server/routes/notifications")).registerNotificationsRoutes(app);
  (await import("../../server/routes/training")).registerTrainingRoutes(app);
  (await import("../../server/routes/inbox")).registerInboxRoutes(app);
  await (await import("../qa/communications-mailbox-fixture")).registerCommunicationsMailboxFixture(app);
  (await import("../../server/routes/residuals")).registerResidualsRoutes(app);
  (await import("../../server/routes/statement-review")).registerStatementReviewRoutes(app);
  (await import("../../server/routes/toolkit")).registerToolkitRoutes(app);
  (await import("../../server/routes/workflows")).registerWorkflowsRoutes(app);
  (await import("../../server/routes/prospects")).registerProspectsRoutes(app);
  (await import("../../server/routes/lead-ops")).registerLeadOpsRoutes(app);
  (await import("../../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
  (await import("../../server/routes/contact-deletion")).registerContactDeletionRoutes(app);
  (await import("../../server/routes/acquisition")).registerAcquisitionRoutes(app);
  (await import("../../server/routes/activation")).registerActivationRoutes(app);
  (await import("../../server/routes/gmail-oauth")).registerGmailOAuthRoutes(app);
  (await import("../../server/routes/partner-program")).registerPartnerProgramRoutes(app);
  (await import("../../server/routes/partner-orgs")).registerPartnerOrgsRoutes(app);
  (await import("../../server/routes/sent-email")).registerSentEmailRoutes(app);
  (await import("../../server/routes/sent-email")).registerEmailEngagementRoutes(app);
  (await import("../../server/routes/content")).registerContentRoutes(app);
  (await import("../../server/routes/sdr")).registerSdrRoutes(app);
  (await import("../../server/routes/integrations")).registerIntegrationsRoutes(app);
  (await import("../../server/routes/outreach-queue")).registerOutreachQueueRoutes(app);
  (await import("../../server/routes/nba")).registerNbaRoutes(app);
  (await import("../../server/routes/rate-review")).registerRateReviewRoutes(app);
  (await import("../../server/routes/cr06")).registerCr06Routes(app);
  (await import("../../server/routes/website-email")).registerWebsiteEmailRoutes(app);
  (await import("../../server/routes/executive")).registerExecutiveRoutes(app);
  (await import("../../server/routes/onboarding-stages")).registerOnboardingStagesRoutes(app);
  (await import("../../server/routes/lifecycle")).registerLifecycleRoutes(app);
  (await import("../../server/routes/inbound-acknowledgements")).registerInboundAcknowledgementRoutes(app);
  (await import("../../server/routes/underwriting")).registerUnderwritingRoutes(app);
  (await import("../../server/routes/terminal-economics")).registerTerminalEconomicsRoutes(app);
  (await import("../../server/routes/chargebacks")).registerChargebacksRoutes(app);
  (await import("../../server/routes/wizard")).registerWizardRoutes(app);
  (await import("../../server/routes/ghl-sync-control")).registerGhlSyncControlRoutes(app);
  (await import("../../server/routes/identity-crosswalk")).registerIdentityCrosswalkRoutes(app);
  (await import("../../server/routes/scheduled-discovery")).registerScheduledDiscoveryRoutes(app);
  (await import("../../server/routes/daily-briefing")).registerDailyBriefingRoutes(app);
  (await import("../../server/routes/activity")).registerActivityRoutes(app);
  (await import("../../server/routes/ai")).registerAiRoutes(app);
  (await import("../../server/routes/ghl-sync-truth")).registerGhlSyncTruthRoutes(app);
  (await import("../../server/routes/conversation-ai-config")).registerConversationAiConfigRoutes(app);
  (await import("../../server/routes/merchant-portal-invite")).registerMerchantPortalInviteRoutes(app);
  (await import("../../server/routes/public")).registerPublicRoutes(app);
  (await import("../../server/routes/knowledge-admin")).registerKnowledgeAdminRoutes(app);
  app.use("/api",(req,res)=>{console.log("UNREGISTERED",req.method,req.path);res.status(501).json({message:"Reader unavailable in isolated walkthrough"})});
  const root=path.resolve("dist/public");
  app.use((await import("express")).static(root));
  app.use((_req,res)=>res.sendFile("index.html",{root}));
},undefined,{backgroundProfile:"off"});
const read=(role:string,url:string)=>h.request(role,"GET",url);
const one=async(sql:string,values:unknown[]=[])=> (await h.pool.query(sql,values)).rows[0];
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
try{
  await one("UPDATE users SET tour_completed_at=now() WHERE id=$1",[h.userId("admin")]);
  const contact=await one("insert into contacts(first_name,last_name,email,phone,company_name) values('Lee','Fixture',$1,$2,'Liberty Fixture') returning id",[h.prefix+"@example.test","+1555"+Math.floor(Math.random()*10000000)]);
  await one("insert into merchant_profiles(user_id,contact_id) values($1,$2)",[h.userId("merchant"),contact.id]);
  const url="/api/merchant-portal/tickets";
  assert.equal((await read("merchant","/api/tickets")).status,403);
  assert.equal((await read("agent",url)).status,403);
  const input={commandId:randomUUID(),subject:"Receipt printer",description:"Paper feed",priority:"Normal"};
  const post=(body:unknown)=>h.request("merchant","POST",url,body);
  assert.equal((await post({...input,contactId:contact.id+1})).status,400);
  const result=await post(input);
  assert.equal(result.status,201,JSON.stringify(result.body));
  assert.equal((await post(input)).body.id,result.body.id);
  assert.equal((await post({...input,priority:"High"})).status,409);
  const cases=await read("merchant",url);
  assert.equal(cases.body.data.length,1);
  assert.equal(cases.body.data[0].description,undefined);
  console.log("PASS merchant scope, idempotency, conflict and field projection");
  const filter=await one("insert into saved_filters(user_id,name,entity_type,filters) values($1,'Fixture','contacts','{}') returning id",[h.userId("agent")]);
  const remove=(role:string)=>h.request(role,"DELETE","/api/saved-filters/"+filter.id);
  assert.equal((await remove("other")).status,404);
  assert.equal((await remove("agent")).status,200);
  const agent=await one("insert into agents(first_name,last_name,email) values('Lee','Fixture',$1) returning id,updated_at",[h.email("agent")]);
  const version=(await read("admin","/api/agents/"+agent.id)).body.updatedAt;
  const patch=(data:unknown)=>h.request("admin","PATCH","/api/agents/"+agent.id,{...(data as object),expectedUpdatedAt:version});
  assert.equal((await patch({userId:"foreign"})).status,400);
  assert.equal((await patch({commissionSplitPercent:101})).status,400);
  assert.equal((await patch({commissionSplitPercent:34})).status,409);
  assert.equal((await patch({territory:"Synthetic territory"})).status,200);
  assert.equal((await patch({commissionSplitPercent:35})).status,409);
  const audit=await one("select before_state,after_state from audit_logs where action='agent.update' and entity_id=$1",[agent.id]);
  assert.equal(audit.before_state.territory,null);
  assert.equal(audit.after_state.territory,"Synthetic territory");
  const optionsUrl="/api/agent-login-options?q="+encodeURIComponent(h.email("agent"));
  assert.equal((await read("agent",optionsUrl)).status,403);
  assert.deepEqual((await read("manager",optionsUrl)).body.items.map((r:any)=>r.id),[h.userId("agent")]);
  const bind=(previewOnly:boolean,review?:unknown)=>h.request("manager","POST","/api/agents/"+agent.id+"/bind-user",{userId:h.userId("agent"),previewOnly,review});
  assert.equal((await h.request("admin","POST","/api/agents",{firstName:"Lee",lastName:"Other",email:h.email("other"),userId:h.userId("other")})).status,400);
  assert.equal((await h.request("manager","POST","/api/agents/"+agent.id+"/bind-user",{userId:h.userId("other"),previewOnly:true})).status,409);
  const beforeBind=await bind(true);
  assert.equal(beforeBind.status,200,JSON.stringify(beforeBind.body));
  await one("update agents set territory='East' where id=$1",[agent.id]);
  assert.equal((await bind(false,beforeBind.body.review)).status,409);
  assert.equal((await bind(false,(await bind(true)).body.review)).status,200);
  const linkedAgent=await one("select updated_at from agents where id=$1",[agent.id]);
  const ownersUrl="/api/records/deal-owners";
  const chosenDeals=(await h.pool.query("insert into deals(pipeline,owner,record_class) values ('sales',$1,'production'),('sales',$1,'production') returning id,owner,updated_at as \"updatedAt\"",[h.email("other")])).rows;
  const assignPayload={commandId:randomUUID(),items:chosenDeals,owner:h.email("agent"),expectedActorId:h.userId("manager"),expectedAccountVersion:1};
  const assign=(data:unknown)=>h.request("manager","POST",ownersUrl,data);
  const staleSelection=[chosenDeals[0],{...chosenDeals[1],owner:null}];
  assert.equal((await assign({...assignPayload,items:staleSelection})).status,409);
  assert.equal((await one("select owner from deals where id=$1",[chosenDeals[0].id])).owner,h.email("other"));
  const moved=await assign(assignPayload);
  assert.equal(moved.status,200,JSON.stringify(moved.body));assert.equal(moved.body.changed,2);
  assert.deepEqual((await assign(assignPayload)).body,moved.body);
  assert.equal((await one("select count(*)::int as n from audit_logs where action='deal_updated' and entity_id=any($1)",[chosenDeals.map(d=>d.id)])).n,2);
  console.log("PASS atomic deal reassignment, stale selection rollback and idempotent receipt");
  const legacyOwner="former.rep@example.test";
  const legacyDeals=(await h.pool.query("insert into deals(name,owner,pipeline,record_class) values ('Northport', $1,'sales','production'),('Southport',$2,'sales','production'),('Waiting for assignment','  ','sales','production'),('Private QA','hidden@example.test','sales','test') returning id",[legacyOwner," "+legacyOwner.toUpperCase()+" "])).rows;
  const choices=(await read("manager","/api/pipeline-owner-options")).body;
  assert.equal(choices.filter((o:string)=>o===legacyOwner).length,1);
  assert.ok(!choices.includes("hidden@example.test")&&!choices.includes(""));
  const listPath="/api/deals?pipeline=sales&assignedTo="+encodeURIComponent(legacyOwner);
  const filteredDeals=(await read("manager",listPath)).body.data;
  assert.deepEqual(filteredDeals.map((r:any)=>r.id).sort(),legacyDeals.slice(0,2).map(r=>r.id).sort());
  assert.equal((await read("agent",listPath)).body.data.length,0);
  assert.ok((await read("admin","/api/deals?pipeline=sales&unassigned=true")).body.data.some((d:any)=>d.id===legacyDeals[2].id));
  console.log("PASS current owner options include legacy addresses, deduplicate case and whitespace, isolate reps and include blank owners in unassigned");
  assert.equal((await h.request("manager","PATCH","/api/agents/"+agent.id,{expectedUpdatedAt:new Date(linkedAgent.updated_at).toISOString(),email:h.email("other")})).status,409);
  await one("update users set agent_id='conflict' where id=$1",[h.userId("agent")]);
  assert.ok((await read("manager","/api/agents/readiness")).body.find((r:any)=>r.agentId===agent.id).reasons.includes("login_conflict"));
  await one("update users set agent_id=null where id=$1",[h.userId("agent")]);
  console.log("PASS named rep lookup, access control and stale binding rejection");
  console.log("PASS saved filter ownership and audited agent changes");
  const {tasks,inboundRequests}=await import("../../shared/schema");
  const race=await one("insert into companies(legal_name,record_class,edit_version) values('Edit review','production',7) returning id");
  const companyPath="/api/companies/"+race.id;
  const attempt=(role:string,legalName:string)=>h.request(role,"PUT",companyPath,{legalName,expectedVersion:7});
  const edits=await Promise.all([attempt("admin","Northstar Supply"),attempt("manager","Cedar Supply")]);
  assert.deepEqual(edits.map(r=>r.status).sort(),[200,409],JSON.stringify(edits.map(r=>r.body)));
  const savedCompany=(await read("admin",companyPath)).body;
  assert.equal(savedCompany.editVersion,8);
  assert.equal(savedCompany.legalName,edits.find(r=>r.status===200)!.body.legalName);
  assert.equal((await one("select count(*)::int as n from audit_logs where action='company_updated' and entity_type='company' and entity_id=$1",[race.id])).n,1);
  assert.equal((await attempt("other","Unauthorized name")).status,404);
  console.log("PASS concurrent company edits from version 7 produce version 8, one conflict and one audit entry");
  const [handoff]=await h.db.insert(tasks).values({title:"Route a callback",status:"pending",source:"manual"} as never).returning();
  const reviewUrl="/api/records/ownership-reviews";
  const reviewPayload={taskId:handoff.id,expectedFence:handoff.authorityFence,reviewerId:h.userId("manager"),proposedAssignee:h.userId("manager"),reason:"Please handle this callback",commandId:randomUUID()};
  const review=await h.request("admin","POST",reviewUrl,reviewPayload);
  assert.equal(review.status,200,JSON.stringify(review.body));
  assert.deepEqual((await h.request("admin","POST",reviewUrl,reviewPayload)).body,review.body);
  const decisionUrl=reviewUrl+"/"+review.body.id+"/decision";
  const decision={commandId:randomUUID(),expectedVersion:review.body.version,decision:"approved",reason:"Confirmed new callback owner"};
  assert.equal((await h.request("agent","POST",decisionUrl,decision)).status,404);
  const assigned=await h.request("manager","POST",decisionUrl,decision);
  assert.equal(assigned.status,200,JSON.stringify(assigned.body));
  assert.equal(assigned.body.state,"resolved");
  assert.deepEqual((await h.request("manager","POST",decisionUrl,decision)).body,assigned.body);
  assert.equal((await h.request("manager","POST",decisionUrl,{...decision,commandId:randomUUID()})).status,409);
  assert.equal((await one("SELECT canonical_assignee FROM tasks WHERE id=$1",[handoff.id])).canonical_assignee,h.email("manager"));
  assert.ok((await read("manager",reviewUrl)).body.some((r:any)=>r.id===review.body.id&&r.proposedName&&r.reviewerName));
  console.log("PASS ownership review, role denial, fenced assignment, duplicate approval and replay");
  const [task]=await h.db.insert(tasks).values({title:"Staff test",dueDate:new Date("2026-12-15T18:30:00Z"),status:"pending",source:"staff_test"} as never).returning();
  const taskUrl="/api/tasks/"+task.id;
  assert.equal((await read("admin",taskUrl)).status,404);
  const [request]=await h.db.insert(inboundRequests).values({idempotencyKey:randomUUID(),occurrenceKey:randomUUID(),requestFingerprint:"a".repeat(64),sourceCategory:"website_form",sourceType:"estimate_form",sourceClass:"sales_request",callerScope:"test:"+h.prefix,actorType:"system",manifestVersion:"test",manifestHash:"a".repeat(64)} as never).returning();
  await one("insert into intake_operations(source_kind,source_id,task_id,request_id,ready) values('forms',$1,$2,$3,true)",[request.id,task.id,request.id]);
  assert.equal((await read("admin",taskUrl)).status,200);
  const clockUrl="/api/records/intake/forms/"+request.id+"/accountability";
  const target=await read("manager",clockUrl);
  assert.equal(target.status,200,JSON.stringify(target.body));
  assert.equal(target.body.clock.responseDueAt,null);
  assert.equal(target.body.clock.taskDueAt,task.dueDate?.toISOString()??null);
  assert.equal((await read("agent",clockUrl)).status,404);
  assert.equal((await read("manager",taskUrl+"/evidence")).body.request.requestReceipt,request.id);
  assert.equal((await read("agent",taskUrl)).status,404);
  assert.equal((await read("agent",taskUrl+"/evidence")).status,404);
  const removeUrl="/api/records/request-trash";
  const removal={id:request.id,operation:"trash",version:1,commandId:randomUUID()};
  const changeTrash=(role:string,body=removal)=>h.request(role,"POST",removeUrl,body);
  assert.equal((await changeTrash("manager")).status,409);
  await one("INSERT INTO crm_intake_accountability(source_kind,source_id,next_action,owner_id,escalation_owner_id,response_due_at,closed_at,updated_by) VALUES('forms',$1,'Resolved locally',$2,$2,now(),now(),$2)",[request.id,h.userId("manager")]);
  assert.equal((await changeTrash("agent")).status,404);
  assert.equal((await read("agent",removeUrl)).status,404);
  const deletedRequest=await changeTrash("manager");
  assert.equal(deletedRequest.status,200,JSON.stringify(deletedRequest.body));
  assert.deepEqual((await changeTrash("manager")).body,deletedRequest.body);
  assert.equal((await read("manager",removeUrl)).body.rows[0].id,request.id);
  assert.equal((await read("manager","/api/intake-center/records/forms/"+request.id)).status,409);
  const listByReceipt="/api/lead-ops/inbound-requests?ref="+request.id.slice(0,8);
  assert.equal((await read("manager",listByReceipt)).body.length,0);
  const tests="/api/intake-center/triage/forms?view=tests";
  assert.ok(!(await read("manager",tests)).body.some((r:any)=>r.id===request.id));
  assert.equal((await changeTrash("manager",{...removal,operation:"restore",commandId:randomUUID()})).status,409);
  assert.equal((await changeTrash("manager",{...removal,operation:"restore",version:2,commandId:randomUUID()})).status,200);
  assert.ok((await read("manager",tests)).body.some((r:any)=>r.id===request.id));
  assert.equal((await read("manager",taskUrl+"/evidence")).body.request.requestReceipt,request.id);
  assert.equal((await read("manager",listByReceipt)).body[0].requestReceipt,request.id);
  console.log("PASS closed request Trash, owner denial, replay, stale restore, preserved submission and task");
  const queueUrl="/api/intake-center/department?kind=forms&team=";
  assert.equal((await read("manager",queueUrl+"sales")).body.rows.some((row:any)=>row.id===request.id),false);
  for (const endpoint of ["/api/sequence-report","/api/data-requests"]) {
    assert.equal((await read("manager",endpoint)).status,403);
    assert.equal((await read("admin",endpoint)).status,200);
    assert.equal(libertyNavigation("manager").some(a=>a.items.some(item=>item.href===endpoint.replace("/api","/dashboard"))),false);
  }
  console.log("PASS admin-only reporting and privacy links, staff test linked through intake operations excluded");
  const departmentUrl="/api/home/department-work/";
  for(const department of ["Sales","Marketing","Finance","Operations","Executive"]){
    const q=await read("manager",departmentUrl+department);
    assert.equal(q.status,200,department+JSON.stringify(q.body));
    assert.equal(q.body.department,department);
    assert.ok(Array.isArray(q.body.items)&&q.body.items.length<=5);
    assert.equal((await read("agent",departmentUrl+department)).status,403);
  }
  assert.equal((await read("admin",departmentUrl+"Unknown")).status,400);
  console.log("PASS all five department work queries and rep denial");
  const supportRows=await Promise.all(Array.from({length:25},async()=> (await h.db.insert(inboundRequests).values({idempotencyKey:randomUUID(),occurrenceKey:randomUUID(),requestFingerprint:"a".repeat(64),sourceCategory:"website_form",sourceType:"support_form",sourceClass:"sales_request",callerScope:"test:"+h.prefix,actorType:"system",manifestVersion:"test",manifestHash:"a".repeat(64)} as never).returning())[0]));
  await one("update inbound_requests set attribution_refs=jsonb_build_object('businessName','Liberty internal QA') where id=$1",[supportRows[0].id]);
  assert.equal((await read("manager",queueUrl+"service")).body.total,24);
  await one("update inbound_requests set attribution_refs='{}' where id=$1",[supportRows[0].id]);
  const support=await read("admin",queueUrl+"service");
  assert.equal(support.status,200,JSON.stringify(support.body));
  assert.equal(support.body.recipient,"scott@libertybancard.com");
  assert.equal(support.body.total,25);
  const remaining=await read("manager",queueUrl+"service&page=2");
  assert.equal(remaining.body.rows.length,1);
  assert.equal((await read("manager",queueUrl+"service&page=3")).body.total,25);
  assert.deepEqual(new Set([...support.body.rows,...remaining.body.rows].map(r=>r.id)),new Set(supportRows.map(r=>r.id)));
  assert.equal((await read("agent",queueUrl+"service")).status,403);
  assert.equal((await read("manager",queueUrl+"operations")).status,400);
  assert.equal((await read("admin",queueUrl+"analysis")).body.total,0);
  console.log("PASS staff-only department queues, source filters before pagination and unchanged Scott recipient");
  console.log("PASS scoped staff review and operation evidence");
  const batch=(role:string,operation:string,body:unknown)=>h.request(role,"POST","/api/deals/bulk-"+operation,{expectedActorId:h.userId(role),expectedAccountVersion:1,...body as object});
  const ids=(await h.pool.query("insert into deals(contact_id,owner,pipeline,stage,record_class) values($1,$2,'sales','New Lead','production'),($1,null,'sales','New Lead','production') returning id,updated_at at time zone \'UTC\' as \"updatedAt\"",[contact.id,h.email("agent")])).rows;
  const excluded=await one("insert into deals(contact_id,owner,pipeline,stage,record_class) values($1,$2,'sales','New Lead','test') returning id, null as \"updatedAt\"",[contact.id,h.email("agent")]);
  assert.equal((await batch("agent","archive",{commandId:randomUUID(),items:[excluded]})).status,404);
  assert.equal((await h.request("agent","POST","/api/local-archive/preview",{kind:"deal",ids:[excluded.id]})).status,404);
  const frozen={commandId:randomUUID(),items:ids};
  const stale=await batch("admin","archive",{...frozen,items:[ids[0],{...ids[1],updatedAt:"2020-01-01T00:00:00.000Z"}]});
  assert.equal(stale.status,409,JSON.stringify(stale.body));
  assert.equal((await one("select count(*)::int n from deals where id=any($1) and archived_at is not null",[ids.map(x=>x.id)])).n,0);
  assert.equal((await batch("agent","archive",frozen)).status,404);
  assert.equal((await batch("admin","archive",{...frozen,expectedAccountVersion:5})).status,409);
  const impact=(role:string)=>h.request(role,"POST","/api/local-archive/preview",{kind:"deal",ids:ids.map(item=>item.id)});
  assert.equal((await impact("agent")).status,404);
  assert.equal((await impact("admin")).body.rows.length,2);
  assert.equal((await read("agent","/api/local-archive")).status,403);
  const archived=await batch("admin","archive",frozen);
  assert.equal(archived.body.changed,2,JSON.stringify(archived.body));
  assert.equal((await batch("admin","archive",frozen)).body.replayed,true);
  assert.equal((await batch("admin","archive",{...frozen,items:[ids[0]]})).status,409);
  const archivePage=await read("admin","/api/local-archive?kind=deal");
  assert.equal(archivePage.status,200,JSON.stringify(archivePage.body));
  for(const item of ids)assert.ok(archivePage.body.rows.some((x:any)=>x.id===item.id&&x.archivedAt));
  assert.equal((await read("manager","/api/local-archive?from=2026-12-22&to=2026-12-21")).status,400);
  const readback=(await h.pool.query('select id,updated_at at time zone \'UTC\' as "updatedAt" from deals where id=any($1) and archived_at is not null',[ids.map(x=>x.id)])).rows;
  assert.equal(readback.length,2);
  assert.equal((await batch("admin","restore",{commandId:randomUUID(),items:readback})).body.changed,2);
  for(const path of ["bulk-hard-delete","bulk-hard-delete/preview","bulk-delete-snapshot"])
    assert.equal((await h.request("admin","POST","/api/admin/contacts/"+path,{})).status,403);
  console.log("PASS atomic local archive, stale rollback, scope, replay, conflict, restore and purge denial");
  const {recordCommunicationEvent}=await import("../../server/services/communication-events");
  const event={channel:"sms",provider:"twilio",direction:"inbound",externalMessageId:randomUUID(),contactId:contact.id};
  const receipts=await Promise.all([recordCommunicationEvent(event),recordCommunicationEvent(event)]);
  assert.ok(receipts[0]&&receipts[0]===receipts[1]);
  assert.notEqual(await recordCommunicationEvent({...event,direction:"outbound"}),receipts[0]);
  const orphan=await one("insert into documents(type,file_name) values('statement','orphan.pdf') returning id");
  assert.equal((await h.request("admin","POST","/api/statement-reviews",{documentId:orphan.id,contactId:contact.id,createCommandKey:randomUUID()})).status,409);
  console.log("PASS provider event replay, direction separation and orphan statement denial");
  const pendingCompany=await one("insert into companies(legal_name,created_by_user_id) values($1,$2) returning id",[h.prefix+" Pending",h.userId("agent")]);
  assert.equal((await read("agent","/api/companies/"+pendingCompany.id)).body.recordClass,"unknown");
  assert.equal((await read("other","/api/companies/"+pendingCompany.id)).status,404);
  await one("update companies set record_class='test' where id=$1",[pendingCompany.id]);
  assert.equal((await read("agent","/api/companies/"+pendingCompany.id)).status,404);
  console.log("PASS pending company limited to creator and staff, test company excluded");
  const company=await one("insert into companies(legal_name,record_class) values($1,'production') returning id",[h.prefix+" Workspace"]);
  await one("insert into contact_companies(contact_id,company_id) values($1,$2)",[contact.id,company.id]);
  const findCompany=async(role:string)=>(await read(role,"/api/search?q="+encodeURIComponent(h.prefix))).body.results.some((item:any)=>item.type==="company"&&item.id===company.id);
  const sessions=new Map<string,string>();
  process.env.LIBERTY_MCP_COMPANY_SCOPES=JSON.stringify({
    [h.userId("admin")]:{companyIds:[company.id],fields:[]},
    [h.userId("agent")]:{companyIds:[company.id],fields:[]}
  });
  let rpcId=0;
  const mcp=(role:string,method:string,params:unknown,origin=new URL(process.env.APP_URL!).origin)=>h.request(role,"POST","/api/liberty/mcp",
    {jsonrpc:"2.0",id:++rpcId,method,params},true,{Origin:origin,"MCP-Protocol-Version":"2025-06-18",Accept:"application/json, text/event-stream",...(sessions.has(role)?{"mcp-session-id":sessions.get(role)!}:{})});
  assert.equal((await mcp("admin","tools/list",{})).status,400);
  for(const role of ["admin","agent"]){
    const opened=await mcp(role,"initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"fixture",version:"1"}});
    assert.equal(opened.body.result?.protocolVersion,"2025-06-18",JSON.stringify(opened.body));
    const sessionId=opened.headers.get("mcp-session-id");assert.ok(sessionId);sessions.set(role,sessionId);
  }
  assert.deepEqual((await mcp("admin","tools/list",{})).body.result.tools.map((t:any)=>t.name).sort(),["companies_search","company_context","company_members"]);
  assert.equal((await mcp("admin","tools/list",{},"https://foreign.invalid")).status,403);
  assert.equal((await mcp("merchant","tools/list",{})).status,403);
  const deniedDelete=await mcp("admin","tools/call",{name:"delete",arguments:{}});
  assert.ok(deniedDelete.body.error?.code===-32602||deniedDelete.body.result?.isError===true,JSON.stringify(deniedDelete.body));
  const members=async()=> (await mcp("agent","tools/call",{name:"company_members",arguments:{companyId:company.id}})).body.result;
  assert.equal((await members()).isError,true);
  assert.ok(await findCompany("admin"));
  assert.ok(!await findCompany("agent"));
  await one("update contacts set assigned_to=$1,record_class='production' where id=$2",[h.email("agent"),contact.id]);
  assert.ok(await findCompany("agent"));
  assert.equal(JSON.parse((await members()).content[0].text)[0].id,contact.id);
  assert.equal(JSON.parse((await mcp("agent","tools/call",{name:"companies_search",arguments:{q:h.prefix}})).body.result.content[0].text).items[0].id,company.id);
  const linked=await read("agent","/api/contacts/"+contact.id+"/deals");
  const workUrl="/api/companies/"+company.id+"/work";
  const agentWork=await read("agent",workUrl);
  assert.equal(agentWork.status,200,JSON.stringify(agentWork.body));
  assert.deepEqual(agentWork.body.opportunities.map((row:any)=>row.id),[ids[0].id]);
  assert.equal(agentWork.body.service,null);
  assert.deepEqual(linked.body.map((item:any)=>item.id),[ids[0].id]);
  assert.ok((await read("agent","/api/task-options?kind=contact&q=Fixture")).body.some((row:any)=>row.id===contact.id));
  await one("update contacts set assigned_to=null where id=$1",[contact.id]);
  assert.ok(!await findCompany("agent"));
  assert.ok(!(await read("agent","/api/task-options?kind=contact&q=Fixture")).body.some((row:any)=>row.id===contact.id));
  assert.equal((await members()).isError,true);
  assert.equal((await read("agent",workUrl)).status,404);
  console.log("PASS MCP session, tool allowlist, same-origin guard, scoped reads and revocation");
  const direct=await read("agent","/api/deals/"+ids[0].id);
  assert.equal(direct.status,200);
  for(const field of ["contactName","companyName","contactEmail","contactPhone"])assert.ok(!direct.body[field],field);
  assert.equal((await read("agent","/api/deals/"+excluded.id)).status,404);
  console.log("PASS scoped direct deal and company revocation");
  const ownDeals=await read("agent","/api/deals");
  const scopedDeal=ownDeals.body.data.find((item:any)=>item.id===ids[0].id);
  assert.ok(scopedDeal && !scopedDeal.contactEmail && !scopedDeal.contactCompanyName);
  console.log("PASS assignment grant, revocation and unassigned suppression");
  await one("update users set first_name='Jordan', last_name='Morgan' where id=$1",[h.userId("admin")]);
  await one("insert into partners(company_name,contact_name,email,affiliate_code,status) values('Sample Partners','Jordan Parker',$1,$2,'active')",[h.email("partner"),h.prefix]);
  for (const [i,title] of ["Review merchant application","Verify bank statement","Send equipment proposal","Follow up on pricing","Request missing ID"].entries()){
    const business=["Harbor Café Group","Northstar Dental","Cedar & Pine Market","Lakeview Auto Care","Willow Street Salon"][i];
    const ref=await one("insert into contacts(first_name,last_name,company_name,email,record_class,assigned_to,phone) values($1,'Sample',$2,$3,'production',$4,$5) returning id",[["Alex","Taylor","Drew","Jamie","Morgan"][i],business,randomUUID()+"@example.test",h.email("admin"),"+1555"+Math.floor(Math.random()*10000000)]);
    await one("insert into tasks(title,assigned_to,due_date,status,source,contact_id) values($1,$2,now()+$3::int*interval '1 day','pending','manual',$4)",[title,h.email("admin"),i-1,ref.id]);
  }
  for(const role of ["admin","agent"]){
    const kpi=(await read(role,"/api/kpi/summary")).body;
    assert.equal(kpi.revenue.totalEstResidual,null);
    for(const [sla,expected] of [["all",kpi.support.openTickets],["breached",kpi.support.breachedSla]]){
      const page=await read(role,"/api/tickets?scope=production&state=open&sla="+sla);
      assert.equal(page.status,200);
      assert.equal(page.body.total,expected);
    }
  }
  const won=await one("insert into deals(contact_id,owner,pipeline,stage,record_class,closed_at) values($1,$2,'sales','Closed Won','production',now()) returning id",[contact.id,h.email("admin")]);
  assert.ok((await read("admin","/api/deals?pipeline=sales&wonLast30Days=true")).body.data.some((d:any)=>d.id===won.id));
  const ranked=[] as number[];
  for(const volume of ["900000000001","2000000000000"]){
    const ordered=await one("insert into deals(contact_id,owner,pipeline,stage,record_class,total_volume) values($1,$2,'sales','New','production',$3) returning id",[contact.id,h.email("agent"),volume]);
    ranked.unshift(ordered.id);
  }
  for(const role of ["admin","agent"]){
    const link="/api/deals?pipeline=sales&limit=1&savedSort=volume.desc,name.asc";
    for(const [offset,id] of ranked.entries()){
      const page=await read(role,link+"&offset="+offset);
      assert.equal(page.status,200,JSON.stringify(page.body));
      assert.equal(page.body.data[0]?.id,id);
    }
    assert.equal((await read(role,link+",missing.desc")).status,400);
  }
  await one("update deals set archived_at=now() where id=any($1::int[])",[ranked]);
  console.log("PASS numeric Pipeline saved order across admin and rep pages, invalid keys rejected");
  const old=h.prefix+"-old";
  const oldContact=await one("insert into contacts(first_name,last_name,record_class,assigned_to,phone,email) values($1,'Example','production',$2,'+15553111222',$1||'@example.test') returning id",[old,h.email("agent")]);
  await one("insert into contacts(first_name,last_name,record_class,assigned_to,phone,email) select $1,'Example','test',$2,'+1555311'||lpad(i::text,4,'0'),$1||i||'@example.test' from generate_series(1,505) i",[old,h.email("agent")]);
  await one("insert into contacts(first_name,last_name,record_class,assigned_to,phone,email) select $1,'Example','production',$2,'+1555312'||lpad(i::text,4,'0'),$1||i||'@example.test' from generate_series(1,505) i",[h.prefix+"-newer",h.email("agent")]);
  for(const role of ["admin","agent"]){
    const people="/api/contacts?recordClass=production&search="+h.prefix+"&limit=1&sort=saved:name.asc,email.desc";
    const firstPage=await read(role,people);
    assert.equal(firstPage.status,200);
    const secondPage=await read(role,people+"&offset=1");
    assert.equal(secondPage.status,200);
    assert.notEqual(firstPage.body.data[0].id,secondPage.body.data[0].id);
    assert.deepEqual([firstPage.body.data[0].id,secondPage.body.data[0].id],(await read(role,people.replace("limit=1","limit=2"))).body.data.map((r:any)=>r.id));
    assert.equal((await read(role,people+",bad.desc")).status,400);
    const quick=await read(role,"/api/search?q="+old);
    assert.equal(quick.status,200,JSON.stringify(quick.body));
    assert.deepEqual(quick.body.results.filter((x:any)=>x.type==="contact").map((x:any)=>x.id),[oldContact.id]);
    const advanced=await read(role,"/api/search/advanced?entityType=contact&q="+old);
    assert.deepEqual(advanced.body.contacts.map((x:any)=>x.id),[oldContact.id]);
  }
  await one("delete from contacts where first_name in ($1,$2)",[old,h.prefix+"-newer"]);
  console.log("PASS scoped quick and advanced search beyond 500 records");
  const marker=h.prefix+"-large";
  await one("insert into tickets(subject,description,sla_deadline) select $1,'Sample',now()-interval '1 day' from generate_series(1,503)",[marker]);
  const list="/api/tickets?scope=production&state=open&sla=breached&limit=500&q="+encodeURIComponent(marker);
  const page1=(await read("admin",list)).body;
  assert.equal(page1.total,503);assert.equal(page1.data.length,500);
  await one("insert into tickets(subject,description,sla_deadline) values($1,'New',now()-interval '1 day')",[marker]);
  const page2=(await read("admin",list+"&before="+page1.next)).body;
  assert.equal(page2.data.length,3);
  assert.equal(new Set([...page1.data,...page2.data].map(t=>t.id)).size,503);
  assert.equal((await read("admin",list+"&offset=1000")).body.total,504);
  assert.equal((await read("agent",list)).body.total,0);
  assert.ok((await read("admin","/api/kpi/summary")).body.support.breachedSla>=504);
  await one("delete from tickets where subject=$1",[marker]);
  console.log("PASS ticket cursor under concurrent insert, empty page total and recent win");
  const viewUrl="/api/saved-filters";
  const view=await h.request("admin","POST",viewUrl,{name:"Private",entityType:"task",filters:{filterDue:"overdue",filterOwner:"mine",filterStatus:"open"}});
  assert.equal(view.status,201);
  assert.equal(view.body.filters.filterOwner,"mine");
  assert.equal((await h.request("admin","POST",viewUrl,{name:"Bad",entityType:"task",filters:{unsafe:true}})).status,400);
  assert.ok((await read("admin",viewUrl+"?entityType=task")).body.some((x:any)=>x.id===view.body.id));
  assert.ok(!(await read("agent",viewUrl)).body.some((x:any)=>x.id===view.body.id));
  assert.equal((await h.request("agent","DELETE",viewUrl+"/"+view.body.id)).status,404);
  assert.equal((await h.request("admin","DELETE",viewUrl+"/"+view.body.id)).status,200);
  for(const endpoint of ["/api/kpi/summary","/api/kpi/comparative"]){
    const admin=await read("admin",endpoint),agent=await read("agent",endpoint);
    assert.equal(admin.status,200);assert.equal(agent.status,200);
    const count=(x:any)=>x.body.support?.openTickets ?? x.body.tickets.current;
    assert.ok(count(admin)>count(agent),endpoint+" must exclude another owner's ticket");
  }
  console.log("PASS private saved filters and ticket KPI ownership");
  const consent=await read("admin","/api/consent-audit?page=0");
  assert.equal(consent.status,200);
  assert.ok(consent.body.items.length<=50);
  assert.equal((await read("agent","/api/consent-audit")).status,403);
  await one("INSERT INTO consent_audit_logs(contact_id,channel,action,consented) SELECT $1,'sms','opt_in',true FROM generate_series(1,51)",[contact.id]);
  const first=(await read("admin","/api/consent-audit?contact="+contact.id)).body;
  const last=(await read("admin","/api/consent-audit?page=1&contact="+contact.id)).body;
  assert.equal(first.items.length,50);
  assert.equal(first.hasMore,true);
  assert.equal(last.items.length,1);
  assert.equal(last.hasMore,false);
  assert.equal(new Set([...first.items,...last.items].map(row=>row.id)).size,51);
  assert.equal(first.totals.sms,consent.body.totals.sms+51);
  await one("DELETE FROM consent_audit_logs WHERE contact_id=$1",[contact.id]);
  assert.equal((await read("admin","/api/pipeline-owner-options")).status,200);
  assert.equal((await read("agent","/api/pipeline-owner-options")).status,403);
  assert.equal((await read("admin","/api/sms-inbox/unread-count")).status,503);
  assert.equal((await read("agent","/api/sms-inbox/unread-count")).status,403);
  const search=await read("admin","/api/companies/search?limit=25");
  assert.equal(search.status,200);
  const prospect=await one("insert into deals(name,pipeline,stage,record_class,opportunity_type) values('Harbor Partners','partner_recruitment','New','production','partner_recruitment') returning id");
  const board="/api/records/recruitment";
  assert.equal((await read("agent",board)).status,404);
  const recruits=await read("manager",board);
  assert.equal(recruits.status,200,JSON.stringify(recruits.body));
  const selected=recruits.body.rows.find((r:any)=>r.id===prospect.id);
  assert.ok(selected);
  const move={commandId:randomUUID(),expectedStage:"New",stage:"Qualified",expectedUpdatedAt:new Date(selected.updatedAt).toISOString()};
  const transition=await h.request("manager","POST",board+"/"+prospect.id,move);
  assert.equal(transition.status,200,JSON.stringify(transition.body));
  assert.equal((await h.request("manager","POST",board+"/"+prospect.id,{...move,commandId:randomUUID()})).status,409);
  assert.equal((await read("manager",board+"?stage=Qualified")).body.rows[0].id,prospect.id);
  assert.equal((await one("select count(*)::int n from deal_stage_effect_intents where deal_id=$1",[prospect.id])).n,0);
  console.log("PASS partner recruitment scope, stage change, stale rejection and no merchant effects");
  const health=await read("admin","/api/communications/health");
  assert.equal(health.status,200,JSON.stringify(health.body));assert.equal(health.body.providerEffects,0);
  assert.equal((await read("manager","/api/communications/health")).status,403);
  const financeBatch=randomUUID();
  await one("insert into crm_finance_batches(id,source,period,currency,created_by) values($1,'Review fixture','2026-11','USD',$2)",[financeBatch,h.userId("admin")]);
  const previousLine=await one("insert into crm_finance_lines(batch_id,source_key,revision,mid,amount_cents) values($1,'original',1,'TEST-UNMATCHED',100) returning id",[financeBatch]);
  const line=await one("insert into crm_finance_lines(batch_id,source_key,revision,mid,amount_cents,replaces_id) values($1,'corrected',2,'TEST-UNMATCHED',205,$2) returning id",[financeBatch,previousLine.id]);
  const exceptions="/api/finance-review/exceptions";
  assert.equal((await read("agent",exceptions)).status,403);
  for(const role of ["admin","manager"]){
    const queue=await read(role,exceptions);
    assert.equal(queue.status,200);
    assert.deepEqual(queue.body.periods,[{period:"2026-11",line:String(line.id),count:1}]);
  }
  const financePath="/api/finance-review?period=2026-11";
  assert.equal((await read("agent",financePath)).status,403);
  const fin=await read("admin",financePath);
  assert.equal(fin.status,200,JSON.stringify(fin.body));
  await one("update deals set company_id=$1 where id=$2",[company.id,won.id]);
  const capture=(await one("select started_at from crm_movement_coverage")).started_at;
  const movementPath="/api/department-reports/movement?"+new URLSearchParams({from:new Date(capture.getTime()+1).toISOString(),to:new Date().toISOString()});
  for(const role of ["admin","manager","agent"]){
    const report=await read(role,movementPath);
    assert.equal(report.status,200,JSON.stringify(report.body));assert.equal(report.body.reconciles,true);
    if(role==="agent")assert.deepEqual(report.body.companyLinks,{});
    else assert.equal(report.body.companyLinks[won.id]?.id,company.id);
  }
  console.log("PASS scoped movement reconciliation, finance permissions and zero-effect health");
  const {publishLocalPeriods,completedPeriod}=await import("../../server/services/department-periods");
  const scheduleId=randomUUID();
  const spring=completedPeriod(new Date("2026-03-09T05:00:00Z"),false);
  assert.equal(spring.closing.getTime()-spring.opening.getTime(),23*3600000);
  const fall=completedPeriod(new Date("2026-11-02T06:00:00Z"),false);
  assert.equal(fall.closing.getTime()-fall.opening.getTime(),25*3600000);
  const future=new Date(Date.now()+15*86400000);
  await one("insert into crm_report_requests(id,user_id,account_version,definition,cadence) values ($1,$2,1,$3,'weekly')",[scheduleId,h.userId("agent"),JSON.stringify({from:capture.toISOString(),to:new Date().toISOString(),stage:"",pipeline:"sales",owner:""})]);
  assert.equal(await publishLocalPeriods(future),1);
  assert.equal(await publishLocalPeriods(future),0);
  const schedulePath="/api/department-reports/schedules";
  const upcoming=(await read("agent",schedulePath)).body.items[0];
  assert.equal(upcoming.id,scheduleId);assert.ok(upcoming.closing);
  assert.equal((await read("other",schedulePath)).body.items.length,0);
  const runSchedule=(role:string)=>h.request(role,"POST","/api/department-reports/requests/"+scheduleId+"/run",{},true,{"X-Operations-Actor":h.userId(role),"X-Operations-Version":"1"});
  const run=await runSchedule("agent");
  assert.equal(run.status,201,JSON.stringify(run.body));
  assert.equal((await read("agent",run.body.summaryUrl)).status,200);
  assert.equal((await read("other",run.body.summaryUrl)).status,404);
  assert.equal((await runSchedule("other")).status,404);
  const pauseSchedule=(role:string)=>h.request(role,"POST","/api/operations/report-schedule",{id:scheduleId,paused:true},true,{"X-Operations-Actor":h.userId(role),"X-Operations-Version":"1"});
  assert.equal((await pauseSchedule("other")).status,409);
  assert.equal((await pauseSchedule("agent")).status,200);
  assert.equal((await runSchedule("agent")).status,404);
  assert.equal(await publishLocalPeriods(new Date(future.getTime()+7*86400000)),0);
  console.log("PASS in-app weekly generation, DST boundaries, replay, scoped access and pause");
  const sender=await one("insert into contacts(first_name,last_name,email,phone,company_name,assigned_to,record_class) values('Morgan','Reed','morgan@cedar.example.test','2025550188','Cedar Market',$1,'production') returning id",[h.email("agent")]);
  const letter=await one("insert into audit_logs(action,entity_type,entity_id,details) values('inbound_email_received','contact',$1,$2) returning id",[sender.id,JSON.stringify({subject:"Terminal delivery window",body:"Can we schedule the installation for Thursday morning?"})]);
  const inboxPath="/api/inbox/items?channel=all&filter=all&limit=60";
  const includesLetter=(x:any)=>x.body.items.some((item:any)=>item.id==="audit:local::email:"+letter.id);
  for(const role of ["admin","manager","agent","other"]){
    const feed=await read(role,inboxPath);
    assert.equal(feed.status,200,JSON.stringify(feed.body));
    assert.equal(includesLetter(feed),role!=="other",role+" inbox visibility");
  }
  await one("update contacts set assigned_to=null where id=$1",[sender.id]);
  assert.equal(includesLetter(await read("agent",inboxPath)),false);
  console.log("PASS inbox visibility for staff, rep owner, second rep and revocation");
  if(process.argv.includes("--browser")){
    await one("update users set first_name='Jordan',last_name='Parker' where id=$1",[h.userId("merchant")]);
    await one("update companies set legal_name='Harbor View Studio',website='harbor.example.test' where id=$1",[company.id]);
    await one("update contacts set first_name='Lee',last_name='Morgan',company_name='Harbor View Studio',email='lee@harbor.example.test' where id=$1",[contact.id]);
    const content = 'Array.from(document.querySelector("main")?.children??[]).filter(e=>!e.classList.contains("liberty-alerts")).map(e=>e.innerText).join(" ").trim()';
    for(const role of process.argv.includes("--portals-only")?["merchant","partner"]:["admin","manager","agent","merchant","partner"]){
      const b=browser=await privateStage3Browser(h.base,h.sessions.get(role)!.cookie,h.originalFetch,".local/liberty-walkthrough",{reviewCapture:true,realInput:true,startupTimeoutMs:30000});
      await b.call("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:role==="admin"?"light":"dark"}]});
      await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      // Follow a saved URL as each signed-in user, including portal-only users.
      const staff=role==="admin"||role==="manager";
      const portal=role==="merchant"||role==="partner";
      const expectedPath=role==="merchant"?"/dashboard/merchant-portal":role==="partner"?"/partner-portal":"/dashboard/tasks-appointments";
      const start=b.requests.length;
      await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      await b.navigate("/dashboard/tasks");
      let settled=false;
      for(let attempt=0;attempt<100;attempt++){
        const ready=await b.evaluate(`location.pathname===${JSON.stringify(expectedPath)} && (${portal
          ? 'document.querySelectorAll(".liberty-area,[data-testid=tasks-page]").length===0 && /Welcome back, Jordan Parker|Sample Partners|Your next milestone/i.test(document.body.innerText)'
          : 'new URLSearchParams(location.search).get("tab")==="tasks" && !!document.querySelector("[data-testid=tab-content-tasks] [data-testid=tasks-page]") && document.querySelector(".liberty-area[data-selected=true] a")?.innerText.trim().startsWith("Work")'})`);
        if(ready){settled=true;break;}
        await new Promise(resolve=>setTimeout(resolve,200));
      }
      assert.ok(settled,role+" saved Tasks link resolved to "+await b.evaluate("location.pathname+location.search"));
      const taskReads=b.requests.slice(start).filter(r=>/\/api\/tasks(?:[/?]|$)/.test(r.url));
      if(portal)assert.equal(taskReads.length,0,role+" must not load CRM tasks");
      const scopes:Record<string,number>={};
      for(const team of ["Sales","Marketing","Finance","Operations","Executive"]){
        const result=await read(role,departmentUrl+team);
        assert.equal(result.status,staff?200:403,role+" "+team);
        if(staff)assert.equal(result.body.department,team);
        scopes[team]=result.status;
      }
      await b.screenshot("saved-tasks-"+role);
      console.log("AC17",JSON.stringify({role,from:"/dashboard/tasks",to:await b.evaluate("location.pathname+location.search"),scopes,taskReads:taskReads.length,exceptions:b.exceptions.length}));
      assert.deepEqual(b.exceptions,[]);
      if(process.argv.includes("--roles-only")){
        await b.close();browser=undefined;
        continue;
      }
      await b.navigate(role==="partner"?"/partner-portal":role==="merchant"?"/dashboard/merchant-portal":"/dashboard/contacts-leads?tab=companies");
      if(role==="partner"){
        await b.waitFor(/Welcome back, Jordan Parker|Sample Partners/);
        if(await b.evaluate('!!document.querySelector("[data-testid=button-cookie-reject]")'))await b.click("[data-testid=button-cookie-reject]");
        assert.equal(await b.evaluate('document.querySelectorAll(".liberty-area").length'),0);
      }else if(role==="merchant"){
        await b.waitFor(/Merchant Portal/);
        await b.waitFor(/Your next milestone/i);
        await b.screenshot("merchant-home");
        await b.click('[data-testid="tab-support"]');
        await b.waitFor(/Receipt printer/);
      }else{
        await b.waitFor(/Find a tool|No matching companies|[0-9]+ (?:matching )?companies/);
        assert.equal(await b.evaluate('document.querySelectorAll(".liberty-area").length'),libertyNavigation(role).length);
        if(role==="admin"){
          if(process.argv.includes("--company-paths")){
            const {checkCompanyEntries}=await import("../fixtures/company-entry-journeys");
            try{await checkCompanyEntries(b,h,company.id,contact.id,won.id);}
            catch(error){await b.screenshot("company-path-failure");throw error;}
            await b.close();browser=undefined;
            break;
          }
          await b.screenshot("records");
          await b.click('[data-testid="button-tour-help"]');
          await b.waitFor(/Work with a company/);
          assert.equal(await b.evaluate('document.querySelectorAll(\'[role="dialog"] details\').length'),5);
          await new Promise(resolve=>setTimeout(resolve,450));
          await b.screenshot("workflow-help");
          await b.navigate("/dashboard/pipeline?won=30d");
          await b.waitFor(/Won in last 30 days/);
          const wonSelector='[data-testid="card-deal-'+won.id+'"]';
          for(let n=0;n<40 && !await b.evaluate(`!!document.querySelector('${wonSelector}')`);n++)await new Promise(resolve=>setTimeout(resolve,200));
          await b.screenshot("won");
          assert.ok(await b.evaluate(`document.querySelector('${wonSelector}')?.getBoundingClientRect().height>0`),"Recent win must appear on the board");
          await b.navigate("/dashboard/pipeline?id="+won.id);
          await b.waitFor(/Deal details/);
          await b.waitFor(/Harbor View Studio/);
          assert.equal(await b.evaluate('document.querySelector("[data-testid=text-detail-company]")?.textContent'),"Harbor View Studio");
          assert.equal(await b.evaluate('document.querySelector("[data-testid=text-detail-contact]")?.textContent?.trim()'),"Lee Morgan");
          await b.screenshot("pipeline-identity");
          console.log("PASS Pipeline drawer separates the named contact and business");
          for(const area of nav){
            const href=area.items[0].href;
            await b.navigate(href);
            let ok=false;
            for(let retry=0;retry<80;retry++){
              if(await b.evaluate(`document.querySelector(".liberty-area[data-selected=true] a")?.innerText.trim().startsWith(${JSON.stringify(area.name)}) && !!document.querySelector("main")`)){ok=true;break}
              await new Promise(resolve=>setTimeout(resolve,125));
            }
            assert.ok(ok,area.name+" navigation failed");
            await new Promise(resolve=>setTimeout(resolve,350));
            const text=await b.evaluate(content);
            console.log("WALK",area.name,text.slice(0,75).replaceAll("\n"," "));
            assert.ok(!/Something went wrong|Unexpected Application Error/.test(text),area.name);
            assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),area.name+" overflow");
            if(area.name==="Inbox")await b.waitFor(/Terminal delivery window/);
            await b.screenshot("area-"+area.name);
          }
          for (const [name,label] of Object.entries({Sales:"Pending tasks",Marketing:"Outreach blocked",Operations:"Overdue tickets",Finance:"monthly gross profit",Executive:"Estimated volume"})){
            await b.navigate("/dashboard?department="+name);
            await b.waitFor(new RegExp(label,"i"));
            if(name==="Finance")await b.waitFor(/1 line to review/);
            if(name==="Executive")await b.waitFor(/See the changes/);
            await b.screenshot("home-"+name);
            if(name==="Finance"){
              await b.click("[data-testid=finance-exception-2026-11]");
              await b.waitFor(/TEST-UNMATCHED/);
              assert.ok(await b.evaluate(`document.getElementById("finance-line-${line.id}")?.closest("details")?.open`));
              assert.equal(await b.evaluate('document.querySelector("main section input[type=month]")?.value'),"2026-11");
              await b.screenshot("finance-exception");
              console.log("PASS Finance Home to exact quarantine line and correction history");
            }
            if(name==="Executive"){
              await b.click("[data-testid=home-movement-link]");
              await b.waitFor(/Home snapshot/);
              await b.waitFor(/Harbor View Studio/);
              assert.ok(await b.evaluate('new URLSearchParams(location.search).has("movementToInstant")'));
              await b.screenshot("executive-movement");
              await b.click("[data-testid=movement-company-"+won.id+"]");
              await b.waitFor(/Next steps/);
              assert.equal(await b.evaluate("location.pathname"),"/dashboard/companies/"+company.id);
              await b.click("[data-testid=btn-back-company]");
              await b.waitFor(/Home snapshot/);
              console.log("PASS Executive Home to exact movement period, authorized company and back");
            }
          }
          if (process.argv.includes("--tools")||process.argv.includes("--flows-only")) {
            const failures:string[]=[];
            if (process.argv.includes("--tools")) for (const area of nav) for (const item of area.items.slice(1)) {
              await b.navigate(item.href);
              // Wait for the same workspace mount as the top-level walk. The
              // destination URL can change before either the shell or its tool renders.
              let summary="", selected:string|undefined, mounted=false;
              for(let retry=0;retry<80;retry++){
                await new Promise(resolve=>setTimeout(resolve,200));
                ({summary,selected}=await b.evaluate(`({summary:${content},selected:document.querySelector(".liberty-area[data-selected=true] a")?.innerText.trim()})`));
                if(summary.length>5 && !/^loading/i.test(summary) &&
                  (selected?.startsWith(area.name) || (item.href==="/assets" && summary.includes("Back to Resources")))) {mounted=true;break;}
              }
              if(!mounted) failures.push(item.label+" did not finish loading in "+area.name);
              const current=await b.evaluate('location.pathname+location.search');
              const error=summary.match(/.{0,65}(?:failed to load data|could not (?:be )?load|unexpected application error|fail-closed default).{0,70}/i);
              if(error){console.log("TOOL ERROR",item.label,error[0]);failures.push(item.label+" shows an error or internal status");}
              console.log("TOOL",area.name,item.label,current,selected,summary.slice(0,55).replaceAll("\n"," "));
              if(item.href==="/assets" && /^\/assets\/?$/.test(current) && summary.includes("Back to Resources")) continue;
              const target=new URL(item.href,"http://localhost"), actual=new URL(current,"http://localhost");
              if(target.pathname!==actual.pathname || Array.from(target.searchParams).some(([key,value])=>actual.searchParams.get(key)!==value)) failures.push(item.label+" route "+current);
              if(!selected?.startsWith(area.name)||!summary||/Something went wrong|Unexpected Application Error|Page Not Found|Access denied/i.test(summary)) failures.push(item.label);
            }
            for (const kind of ["contact","deal","task"]) {
              await b.navigate("/dashboard");
              await b.waitFor(/Pending tasks/i);
              await b.click(".liberty-create summary");
              await b.click('.liberty-create a[href*="create='+kind+'"]');
              for(let retry=0;retry<30;retry++){
                if(await b.evaluate('!!document.querySelector(\'[role="dialog"]\')')) break;
                await new Promise(resolve=>setTimeout(resolve,200));
              }
              if(!await b.evaluate('!!document.querySelector(\'[role="dialog"]\')')) failures.push("New "+kind);
              const selector=kind==="contact"?"input-create-contact-first-name":"dialog-create-"+kind;
              if(!await b.evaluate(`!!document.querySelector('[data-testid="${selector}"]')`)) failures.push("Missing "+selector);
              await b.screenshot("create-"+kind);
            }
            assert.deepEqual(failures,[]);
            const companyList="/dashboard/contacts-leads?tab=companies&companyQuery="+encodeURIComponent("Harbor View");
            const companyLink='main a[href="/dashboard/companies/'+company.id+'"]';
            await b.navigate(companyList);
            await b.waitFor(/Companies/);
            await b.waitFor(/Harbor View Studio/);
            await b.click(companyLink);
            await b.waitFor(/Next steps/);
            await b.waitFor(/Recent activity/);
            await b.screenshot("company-work");
            const editStart=await one("select edit_version from companies where id=$1",[company.id]);
            await b.click('[data-testid="edit-company-details"]');
            await b.waitFor(/Edit company details/);
            await b.screenshot("company-edit");
            await b.call("Emulation.setDeviceMetricsOverride",{width:640,height:400,deviceScaleFactor:2,mobile:false});
            await new Promise(resolve=>setTimeout(resolve,250));
            assert.ok(await b.evaluate('(()=>{const el=document.querySelector("[role=dialog]");return !!el&&el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().width<=innerWidth})()'));
            await b.screenshot("company-editor-reflow");
            for(let i=0;i<12;i++){
              for(const type of ["keyDown","keyUp"])await b.call("Input.dispatchKeyEvent",{type,key:"Tab",code:"Tab",windowsVirtualKeyCode:9});
              assert.ok(await b.evaluate('!!document.activeElement?.closest("[role=dialog]")'),"Keyboard focus left the editor");
            }
            await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
            await b.click('[data-testid="cancel-company-details"]');
            await new Promise(resolve=>setTimeout(resolve,430));
            assert.ok(await b.evaluate('document.activeElement?.getAttribute("data-testid")==="edit-company-details"'),"Editor focus return");
            assert.equal((await one("select edit_version from companies where id=$1",[company.id])).edit_version,editStart.edit_version);
            await b.click('[data-testid="edit-company-details"]');
            await b.waitFor(/Edit company details/);
            await b.set("#company-edit-dba","Harbor Studio");
            await b.click('[data-testid="save-company-details"]');
            for(let retry=0;retry<50&&await b.evaluate('!!document.getElementById("company-edit-dba")');retry++)await new Promise(resolve=>setTimeout(resolve,100));
            assert.deepEqual(await one("select edit_version,dba from companies where id=$1",[company.id]),{edit_version:editStart.edit_version+1,dba:"Harbor Studio"});
            assert.equal(await b.evaluate("location.pathname"),"/dashboard/companies/"+company.id);
            console.log("PASS company editor cancel, single save and record continuity");

            await b.click('[data-testid="btn-back-company"]');
            await b.waitFor(/Companies/);
            await b.waitFor(/Harbor View Studio/);
            assert.equal(await b.evaluate('document.getElementById("company-directory-search").value'),"Harbor View");
            assert.equal(await b.evaluate('new URLSearchParams(location.search).get("companyQuery")'),"Harbor View");
            await b.click(companyLink);
            await b.waitFor(/Next steps/);
            assert.equal(await b.evaluate("location.pathname"),"/dashboard/companies/"+company.id);
            await b.waitFor(/Recent activity/);
            console.log("PASS filtered company list return and reopen");
            await b.click('[data-testid="company-deals"] a[href*="pipeline"]');
            await b.waitFor(/Sales pipeline/);
            assert.match(await b.evaluate("location.search"),/id=\d+/);
            await b.navigate("/dashboard/intake");
            await b.waitFor(/Department queues/);
            await b.click("[data-testid=department-queues]");
            await b.click("[data-testid=department-service]");
            await b.waitFor(/25 submissions/);
            await b.waitFor(/Request received/);
            await b.screenshot("department-queues");
            await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
            await new Promise(resolve=>setTimeout(resolve,450));
            assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth"));
            await b.screenshot("department-phone");
            await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
            await b.click("[data-testid=department-next]");
            await b.waitFor(/Page 2 of 2/);
            const recovery=await one("insert into deals(contact_id,owner,pipeline,stage,record_class,archived_at) values($1,$2,'sales','New Lead','production',now()) returning id",[contact.id,h.email("admin")]);
            await b.navigate("/dashboard/intake?reviewKind=forms&reviewId="+request.id);
            await b.waitFor(/Delete to Trash/);
            await b.click("[data-testid=trash-request]");
            await b.waitFor(/Move to Trash/);
            await b.screenshot("delete-request");
            await b.click("[data-testid=confirm-request-trash]");
            await b.waitFor(/Request moved to Trash/);
            await b.navigate("/dashboard/trash?section=requests");
            await b.waitFor(/Restore request/);
            await b.screenshot("restore-request");
            await b.click("[data-testid=restore-request]");
            await b.waitFor(/Confirm restore/);
            await b.click("[data-testid=confirm-request-trash]");
            await b.waitFor(/No deleted requests/);
            assert.equal((await read("manager",removeUrl)).body.rows.length,0);
            console.log("PASS browser request delete, Trash center and restore");
            await b.navigate("/dashboard/trash");
            await b.waitFor(/Trash is empty|Nothing in Trash matches/);
            await b.screenshot("trash-desktop");
            await b.click("[data-testid=trash-work]");
            await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
            await new Promise(resolve=>setTimeout(resolve,900));
            assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth"));
            await b.waitFor(/Tasks, tickets and requests/);
            await b.screenshot("trash-work-phone");
            for (const [key,title] of [["masters",/Company and location Trash/],["drafts",/Campaign and sequence drafts in Trash/]] as const) {
              await b.click("[data-testid=trash-"+key+"]");
              await b.waitFor(title);
              await new Promise(resolve=>setTimeout(resolve,500));
              assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth"),key+" mobile width");
              assert.ok(!/Master Trash unavailable|Drafts unavailable/.test(await b.evaluate("document.body.innerText")));
              await b.screenshot("trash-"+key+"-phone");
            }
            await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
            await b.navigate("/dashboard/trash?state=archive");
            await b.waitFor(/Restore/);
            for (const confirm of [false,true]) {
              await b.click('[data-testid="restore-deal-'+recovery.id+'"]');
              await b.waitFor(/It goes back to the working lists/);
              for(let attempt=0;attempt<40;attempt++){
                if(await b.evaluate('!!document.querySelector("[data-testid=confirm-local-change]:enabled")'))break;
                await new Promise(resolve=>setTimeout(resolve,150));
              }
              if(!confirm)await b.screenshot("archive-review");
              await b.click(confirm?"[data-testid=confirm-local-change]":"[data-testid=cancel-local-change]");
              if(confirm)await b.waitFor(/restored\./);
              assert.equal((await one("select archived_at is null as active from deals where id=$1",[recovery.id])).active,confirm);
            }
            assert.ok(Number((await one("select count(*) as n from crm_deal_movements where deal_id=$1",[recovery.id])).n)>=2,"Keep creation and restore history in the disposable database");
            console.log("PASS browser cancellation and local restore");
          }
          await b.navigate("/dashboard/contacts-leads?tab=companies");
          await b.waitFor(/No matching companies|[0-9]+ (?:matching )?companies/);
          await b.click('[data-testid="link-sidebar-service"]');
          await b.waitFor(/Information requests/);
          await b.screenshot("service");
          await b.click('[aria-label="Resources tools"]');
          await b.waitFor(/Playbooks/);
          await b.click('.liberty-tools a[href="/dashboard/playbooks"]');
          await b.waitFor(/Marketing playbook|Growth playbook|Marketing & Growth|Marketing Operations/);
        }else if(role==="agent") assert.ok(!b.requests.some(r=>r.url.includes("sms-inbox/unread-count")));
      }
      await b.screenshot(role);
      if(role==="merchant"||role==="partner"){
        await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await new Promise(resolve=>setTimeout(resolve,500));
        await b.waitFor(role==="merchant"?/Receipt printer/:/Welcome back, Jordan Parker|Sample Partners/);
        assert.ok(!await b.evaluate('document.body.innerText.includes("This view is not in the mobile app")'));
        await b.screenshot(role+"-phone");
        if(role==="merchant"){
          await b.call("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
          const point=await b.evaluate(`(()=>{const el=document.querySelector('[data-testid^="support-conversation-"]');el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
          await b.call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[point]});
          await b.call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
          await b.waitFor(/Paper feed/);
          await b.screenshot("merchant-support-thread");
        }
        assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),role+" portal horizontal overflow");
      }
      if(role==="admin"){
        await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
        await b.navigate("/dashboard/support-hub");
        await new Promise(resolve=>setTimeout(resolve,1100));
        if(await b.evaluate(`!!document.querySelector('[data-testid="button-tour-skip-text"]')`)) await b.click('[data-testid="button-tour-skip-text"]');
        assert.ok(!await b.evaluate('!!document.querySelector(\'[data-testid="button-open-desktop-layout"]\')'));
        await b.waitFor(/Information requests/);
        await b.screenshot("narrow");
        // On a phone the filters button appears once search is in use.
        await b.click('[data-testid="input-universal-search"]');
        await b.click('[data-testid="button-advanced-search"]');
        await b.waitFor(/Advanced search/i);
        assert.ok(await b.evaluate(`(() => {
          const panel=document.querySelector('[data-testid="panel-advanced-search"]');
          const dates=Array.from(panel.querySelectorAll('input[type=date]'),el=>el.getBoundingClientRect());
          return dates.length===2 && dates[0].bottom<=dates[1].top &&
            dates.every(r=>r.left>=0 && r.right<=innerWidth) && panel.scrollWidth<=panel.clientWidth;
        })()`),"phone date fields must fit without overlap");
        await b.click('[data-testid="button-close-advanced"]');
        await b.click('.liberty-dock button[aria-label="More workspaces"]');
        await b.waitFor(/Relationships/i);
        await new Promise(resolve=>setTimeout(resolve,500));
        assert.ok(await b.evaluate('!document.activeElement.matches("input, textarea")'),"opening navigation must not summon the keyboard");
        await b.screenshot("narrow-navigation");
        await b.click('[data-testid="link-sidebar-work"]');
        await b.waitFor(/Appointments/);
        assert.ok(await b.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),"mobile overflow");
        await b.waitFor(/My open tasks/);
        await b.click("[data-testid=toggle-work-filters]");
        await b.waitFor(/Assigned to me/);
        await b.click("[data-testid=toggle-work-filters]");
        await b.click('.liberty-dock a[href*="contacts-leads"]');
        await b.waitFor(/Add contact/);
        await b.click('[data-testid=button-advanced-filters]');
        await b.waitFor(/Show only/);
        await b.screenshot("mobile-filters");
        await b.call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
        await b.waitFor(/Add contact/);
        await b.click('.liberty-dock a[href*="tasks-appointments"]');
        await b.waitFor(/My open tasks/);
        await b.click("[data-testid=toggle-work-filters]");
        await b.waitFor(/Assigned to me/);
        await b.click("[data-testid=toggle-work-filters]");
        assert.ok(await b.evaluate('new URLSearchParams(location.search).get("taskState")==="open"'));
        console.log("PASS phone dock, contact tools and assigned open work");
        const problems:string[]=[];
        const fullScreens=process.argv.includes("--all-screens");
        const sizes=[[375,812,"light"],[812,375,"light"],[768,1024,"dark"],[430,932,"dark"]] as const;
        const wide=[[390,844,"light"],[1366,768,"light"],[1440,900,"dark"],[1920,1080,"light"]] as const;
        for(const [width,height,mode] of (fullScreens ? [...sizes,...wide] : sizes)){
          await b.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<1024});
          await b.call("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:mode},{name:"prefers-reduced-motion",value:"reduce"}]});
          for(const area of nav){
            if(!fullScreens && width!==375 && !["Home","Work","Records","Sales","Service"].includes(area.name))continue;
            await b.navigate(area.items[0].href);
            const mounted=await b.evaluate(`(async()=>{
              const until=performance.now()+12000;
              while(performance.now()<until){
                const main=document.querySelector("main");
                const title=document.querySelector(".liberty-area[data-selected=true] a")?.textContent?.trim();
                const dock=document.querySelector('.liberty-dock [aria-current="page"]')?.textContent?.trim();
                const expected=${JSON.stringify(area.name)};
                const expectedDock=["Home","Work","Inbox","Records"].includes(expected)?expected:"More";
                const active=title?.startsWith(expected) || (dock===expectedDock &&
                  location.pathname===${JSON.stringify(area.items[0].href.split("?")[0])});
                if(main?.clientHeight>=115 && active &&
                   (${content}).length>40 && !/^loading/i.test(${content}) && document.fonts.status==="loaded")return true;
                await new Promise(resolve=>setTimeout(resolve,120));
              }
              return false;
            })()`);
            assert.ok(mounted,width+" "+area.name+" did not mount and settle");
            if(area.name==="Inbox")await b.waitFor(/Terminal delivery window/);
            if(area.name==="Partners" && (width===390 || width===1920)){
              await (await import("../fixtures/partner-action-geometry")).checkPartnerActions(b);
            }
            await b.screenshot("screen-"+width+"-"+area.name);
            const audit=await b.evaluate(`(()=>{const m=document.querySelector('main'),h=document.querySelector('.liberty-top');return {width:innerWidth,main:m?.clientHeight??0,overflow:Math.max(document.documentElement.scrollWidth-innerWidth,m?m.scrollWidth-m.clientWidth:0,h?h.scrollWidth-h.clientWidth:0),text:m?.innerText.slice(0,600),path:location.pathname}})()`);
            console.log("DEVICE",width,area.name,audit.main,audit.overflow,audit.path);
            if(!audit.text||audit.main<115||audit.overflow>2||/Something went wrong|Page Not Found|Unexpected Application Error/i.test(audit.text))problems.push(width+" "+area.name);
            if(area.name==="Inbox"&&width===390){
              const filters='[data-testid=button-conversation-filters]',contactFilter='[data-testid=filter-contact]';
              const visible=await b.evaluate(`(()=>{const item=[...document.querySelectorAll("main *")].find(el=>!el.children.length&&el.textContent.includes("Terminal delivery window"));return !!item&&item.getBoundingClientRect().top>0&&item.getBoundingClientRect().bottom<innerHeight-56})()`);
              assert.ok(visible,"The first conversation should be visible above the mobile dock");
              const applied=(predicate:string)=>b.evaluate(`(async()=>{for(let i=0;i<100;i++){if(${predicate})return true;await new Promise(r=>setTimeout(r,50));}return false;})()`);
              await b.click(filters);
              await b.click(contactFilter);
              await b.set('[data-testid=filter-contact-search]','Cedar Market');
              assert.ok(await applied(`document.querySelectorAll('[data-testid^="filter-contact-option-"]').length===1&&document.querySelector('[data-testid^="filter-contact-option-"]').textContent.includes('Morgan Reed')`),"Contact search finds the one matching record");
              await b.screenshot("inbox-filter-phone");
              await b.click('[data-testid^="filter-contact-option-"]');
              assert.ok(await applied(`JSON.parse(new URLSearchParams(location.search).get("crmQueue")??"{}").contactId===${sender.id}`),"The chosen contact is the applied filter");
              assert.ok(await applied(`document.querySelector('[data-testid=button-conversation-filters]')?.textContent.includes('1')`),"The Filters button counts the hidden filter");
              await b.waitFor(/Terminal delivery window/);
              await b.click('[data-testid=button-clear-filters]');
              assert.ok(await b.evaluate('!new URLSearchParams(location.search).has("crmQueue")'));
              console.log("PASS phone Inbox message visibility, choose and clear a contact filter");
            }
          }
        }
        assert.deepEqual(problems,[]);
      }
      assert.deepEqual(b.exceptions,[]);
      await b.close();browser=undefined;
      console.log("PASS browser",role);
    }
  }
  await one("update contacts set assigned_to=$1 where id=$2",[h.email("agent"),contact.id]);
  const sale=await one("insert into deals(contact_id,owner,pipeline,stage,record_class,closed_at) values($1,$2,'sales','Closed Won','production',now()) returning id",[contact.id,h.email("agent")]);
  const prep="/api/deals/"+sale.id+"/onboarding-preparation";
  assert.equal((await read("agent",prep)).status,409,"display name alone cannot confirm the business");
  await one("update deals set company_id=$1 where id=$2",[company.id,sale.id]);
  const descriptor=await read("agent",prep);
  assert.equal(descriptor.status,200,JSON.stringify(descriptor.body));
  const commandId=randomUUID();
  const prepare=()=>h.request("agent","POST",prep,{contactId:contact.id,expectedSourceVersion:descriptor.body.expectedSourceVersion,
    expectedActorId:h.userId("agent"),expectedAccountVersion:1,terminalNeeded:"yes",goLiveDate:"2027-02-15",fundingNotes:"Local acceptance",underwritingDocs:[]},true,{"Idempotency-Key":commandId});
  const prepared=await prepare();
  assert.equal(prepared.status,202,JSON.stringify(prepared.body));
  const linkedId=prepared.body.command.onboardingDealId;
  assert.equal(prepared.body.command.nativeOutcome,"not_requested");
  assert.equal(prepared.body.command.steps.length,6);
  assert.deepEqual((await prepare()).body.command,prepared.body.command);
  assert.deepEqual(await one("select company_id,stage from deals where id=$1",[linkedId]),{company_id:company.id,stage:"Application Started"});
  await one("update deals set company_id=null where id=$1",[linkedId]);
  assert.equal((await prepare()).status,409);
  assert.equal((await read("agent",prep+"?commandId="+commandId)).status,409);
  console.log("PASS onboarding identity, local checklist, replay and changed business rejection");
  await one("update deals set stage='New Lead' where id=$1",[sale.id]);
  const key=randomUUID();
  await one("insert into deal_stage_effect_intents(deal_id,transition_key,effect_type,idempotency_key) values($1,$2,'onboarding_kickoff',$2)",[sale.id,key]);
  const {dispatchDealStageEffectIntents}=await import("../../server/services/deal-stage-effect-worker");
  await dispatchDealStageEffectIntents(1);
  const obsolete=await one("select result from deal_stage_effect_intents where idempotency_key=$1",[key]);
  assert.equal(obsolete.result?.disposition,"obsolete_source");
  console.log("PASS reopened sales deal retires pending onboarding without delivery");
  assert.equal(h.externalCalls(),0);
  console.log("PASS Liberty CRM focused acceptance");
}finally{await browser?.close();await h.close()}
