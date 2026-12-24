/** AC02/03/09. Private browser, actual application components and registered handlers.
 * Customer delivery remains paused. An accepted receipt is a synthetic input, never a live send. */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {build} from "esbuild";
import {resolve} from "node:path";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {privateStage3Browser} from "../fixtures/private-stage3-browser";
import {nativeRecoveryRestartProbe} from "./native-recovery-probe";
import {applyCertificationProviderDenyBoundary,getBlockedCertificationNetworkAttemptCount} from "../certification-provider-deny";
import {assertDisposableTestInfrastructure} from "../test-infrastructure-guard";

await assertDisposableTestInfrastructure({operation:"PR17 communications browser",requireRedis:true});
applyCertificationProviderDenyBoundary({fatal:true});
process.env.APP_URL="https://liberty.example.test";
const bundle=await build({
  stdin:{loader:"tsx",resolveDir:process.cwd(),contents:`
    import React from "react";
    import {createRoot} from "react-dom/client";
    import {QueryClientProvider} from "@tanstack/react-query";
    import {queryClient,transitionProtectedActor} from "@/lib/queryClient";
    import {SentPopulationReport} from "@/components/communications/SentPopulationReport";
    import {CommunicationSyncHealth} from "@/components/communications/CommunicationSyncHealth";
    import CommsHub from "@/pages/dashboard/CommsHub";
    import {TooltipProvider} from "@/components/ui/tooltip";
    const user=await (await fetch("/api/auth/user")).json();
    await transitionProtectedActor(user);
    queryClient.setQueryData(["/api/auth/user"],user);
    const params=new URLSearchParams(location.search);
    createRoot(document.getElementById("root")).render(<QueryClientProvider client={queryClient}><TooltipProvider>
      {params.has("campaign")?<SentPopulationReport campaignId={Number(params.get("campaign"))}/>:params.has("sync")?<CommunicationSyncHealth/>:<CommsHub/>}
    </TooltipProvider></QueryClientProvider>);`},
  alias:{"@":resolve("client/src"),"@shared":resolve("shared"),"@assets":resolve("attached_assets")},
  bundle:true,write:false,platform:"browser",format:"esm",jsx:"automatic",define:{"import.meta.env.DEV":"false","import.meta.env.PROD":"true","process.env.NODE_ENV":'"production"'},
  loader:{".png":"dataurl",".svg":"dataurl",".jpg":"dataurl",".css":"empty"},
});
let sends=0;
const h=await stage3BHttpFixture(async app=>{
  app.use((req,res,next)=>{
    if(req.method==="POST"&&req.path==="/api/inbox/reply")sends++;
    res.set("Content-Security-Policy","default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'");
    next();
  });
  (await import("../../server/routes/inbox")).registerInboxRoutes(app,{config:()=>null as never,read:async()=>{throw Error("Unexpected provider read");}});
  (await import("../../server/routes/inbox-ownership")).registerInboxOwnershipRoutes(app);
  (await import("../../server/routes/message-drafts")).registerMessageDraftRoutes(app);
  (await import("../../server/routes/communications-workspace")).registerCommunicationsWorkspace(app);
  (await import("../../server/routes/sent-email")).registerSentEmailRoutes(app);
  app.get("/qa.js",(_req,res)=>res.type("js").send(bundle.outputFiles[0].text));
  app.get("/dashboard/comms-hub",(_req,res)=>res.type("html").send('<!doctype html><html><body><div id="root"></div><script type="module" src="/qa.js"></script></body></html>'));
  app.use("/api",(_req,res)=>res.status(501).json({message:"Unavailable in isolated browser"}));
},undefined,{backgroundProfile:"off"});
const rows=async(sql:string,values:unknown[]=[]) => (await h.pool.query(sql,values)).rows;
const one=async(sql:string,values:unknown[]=[]) => (await rows(sql,values))[0];
const shot="generated-artifacts/pr17-communications";
const b=await privateStage3Browser(h.base,h.sessions.get("admin")!.cookie,h.originalFetch,shot,{realInput:true});
const wait=async(expr:string,ms=20000)=>{
  for(const end=Date.now()+ms;Date.now()<end;){
    if(await b.evaluate("Boolean("+expr+")"))return;
    await new Promise(r=>setTimeout(r,150));
  }
  throw Error("Did not observe "+expr+" on "+(await b.text()).slice(0,650)+" "+b.exceptions.join(", "));
};
const page="/dashboard/comms-hub";
try{
  const person=await one("INSERT INTO contacts(first_name,last_name,email,phone,record_class,assigned_to) VALUES('Sam','Fixture',$1,'','production',$2) RETURNING id,email",[randomUUID()+"@example.test",h.email("admin")]);
  const campaign=await one("INSERT INTO campaigns(name,created_by) VALUES('Synthetic receipt comparison',$1) RETURNING id",[h.userId("admin")]);
  const attempt=async(name:string)=>one("INSERT INTO outbound_messages(campaign_id,contact_id,to_email,subject,status,channel,sent_at) VALUES($1,$2,$3,$4,'sent','email',now() AT TIME ZONE 'UTC' - interval '2 days') RETURNING id",[campaign.id,person.id,person.email,name]);
  const first=await attempt("First receipt");
  const source="qa-tabs::"+randomUUID();
  const {upsertInboxItem}=await import("../../server/storage/inbox");
  await upsertInboxItem({sourceItemId:source,contactId:person.id,sourceItemType:"email",sourceBody:"Original incoming email",sourceReceivedAt:new Date()});
  const thread=page+"?view=inbox&thread="+encodeURIComponent(source);
  await b.navigate(thread);
  const input='[data-testid="thread-reply-input"]';
  await wait('document.querySelector(\'[data-testid="thread-reply-input"]\')');
  await b.evaluate(`(()=>{const open=document.createElement('button');open.id='second-tab';open.textContent='Open second tab';open.onclick=()=>window.peer=window.open(location.href,'otherTab');document.body.prepend(open)})()`);
  await b.click("#second-tab");
  await wait("window.peer&&!peer.closed&&peer.document.querySelector('[data-testid=thread-reply-input]')");
  const ownership="/api/inbox/items/"+encodeURIComponent(source)+"/ownership";
  const before=await b.evaluate(`peer.fetch('${ownership}').then(r=>r.json())`) as {version:number};
  assert.ok(Number.isInteger(before.version));
  await b.call("Page.bringToFront");
  const draft="Please confirm the installation date";
  await b.set(input,draft);
  await wait("!document.querySelector('[data-testid=thread-save-draft]').disabled");
  await b.evaluate("window.originalField=document.activeElement; 1");
  const added=await one("INSERT INTO audit_logs(action,entity_type,entity_id,details) VALUES('inbound_email_received','contact',$1,$2) RETURNING id",[person.id,JSON.stringify({subject:"New incoming response",body:"Installation on Tuesday",isRead:false})]);
  const arrival="audit:local::email:"+added.id;
  const command={expectedVersion:before.version,expectedActorId:h.userId("admin"),expectedAccountVersion:1,commandId:randomUUID(),status:"resolved"};
  const result=await b.evaluate(`peer.fetch('${ownership}',{method:'PATCH',headers:{'Content-Type':'application/json','X-CSRF-Token':peer.document.cookie.split('; ').find(v=>v.startsWith('csrf_token='))?.slice(11)},body:JSON.stringify(${JSON.stringify(command)})}).then(async r=>[r.status,await r.text()])`) as [number,string];
  assert.equal(result[0],200,result[1]);
  await wait(`document.querySelector('[data-testid="inbox-item-${arrival}"]')`,70000);
  assert.equal(await b.evaluate("document.activeElement===window.originalField&&originalField.matches('[data-testid=thread-reply-input]')&&originalField.value==="+JSON.stringify(draft)),true);
  assert.equal(await b.evaluate("document.querySelector('[data-testid=thread-reply-send]').disabled"),true);
  const unread=await h.request("admin","GET","/api/inbox/items?filter=needs_reply&channel=email&limit=60");
  assert.equal(unread.status,200); assert.ok(unread.body.items.some((x:any)=>x.id===arrival&&x.isRead===false));
  assert.ok(!unread.body.items.some((x:any)=>x.id===source));
  assert.equal(sends,0);
  assert.equal((await one("SELECT count(*)::int n FROM outbound_messages WHERE contact_id=$1",[person.id])).n,1);
  await b.screenshot("draft-preserved");
  await b.evaluate("peer.close(); true");
  console.log("AC02 PASS two same-session tabs, earlier item resolved, incoming reply actionable, focus and draft retained, one seeded acceptance and no repeat send");
  await nativeRecoveryRestartProbe(h,async phase=>{
    if(phase==="outage")await b.navigate(page+"?sync=1");
    else await b.click("[data-testid=refresh-communication-health]");
    const target=phase==="complete"?"Last read succeeded":"Read needs attention";
    const article=`Array.from(document.querySelectorAll("article")).find(e=>e.querySelector("h3")?.textContent.includes("${h.email('admin')}"))`;
    await wait(`${article}?.querySelector('[data-testid=mailbox-checkpoint-status]')?.innerText.includes('${target}') && !document.querySelector('[data-testid=refresh-communication-health]').disabled`);
    assert.equal(await b.evaluate(`!!${article}.querySelector('[role=alert]')`),phase!=="complete");
    await b.screenshot("gmail-"+phase);
  });
  console.log("AC03 PASS Gmail page restart, exact historical and concurrent IDs, rendered read warning retained through catchup and cleared on success");
  const second=await attempt("Second receipt");
  const report=page+"?campaign="+campaign.id;
  const readCard=()=>b.evaluate("Object.fromEntries(Array.from(document.querySelectorAll('dl > div')).map(e=>[e.querySelector('dt').innerText.replaceAll(' ','_'),Number(e.querySelector('dd').innerText)]))") as Promise<Record<string,number>>;
  await b.navigate(report);
  await wait("document.querySelector('dl > div dd')");
  assert.equal((await readCard()).attempts,2);assert.equal((await readCard()).bounced,0);
  await rows("UPDATE outbound_messages SET status='bounced',bounced_at=now() AT TIME ZONE 'UTC' WHERE id=$1",[first.id]);
  await rows("UPDATE outbound_messages SET status='replied',replied_at=now() AT TIME ZONE 'UTC' WHERE id=$1",[second.id]);
  await b.navigate(report);
  await wait("document.querySelector('dl > div dd')");
  const summary=await readCard();
  const expected={attempts:2,recipients:1,accepted:2,bounced:1,replied_attempts:1,replied_recipients:1};
  for(const [k,v] of Object.entries(expected))assert.equal(summary[k],v,k);
  const list=b.requests.filter(r=>r.url.startsWith("/api/inbox/sent-email?")&&r.url.includes("mode=list")).at(-1)!.url;
  const ids=[first.id,second.id].map(id=>"campaign:"+id).sort();
  for(const mode of ["list","summary","work"]){
    const r=await h.request("admin","GET",list.replace("mode=list","mode="+mode));
    assert.equal(r.status,200,JSON.stringify(r.body));assert.deepEqual(r.body.population,summary);
    if(mode!=="summary")assert.deepEqual(r.body.items.map((item:any)=>item.source+":"+item.id).sort(),ids);
    if(mode==="work")assert.deepEqual(Object.fromEntries(r.body.work.map((w:any)=>[w.attemptKey,w.state])),{["campaign:"+first.id]:"bounce_review",["campaign:"+second.id]:"reply_observed"});
  }
  await b.evaluate("Array.from(document.querySelectorAll('button')).find(b=>b.textContent==='Receipt work').click()");
  await wait("document.body.innerText.includes('bounce review')&&document.body.innerText.includes('reply observed')");
  await b.screenshot("receipt-work");
  const csv=await h.originalFetch(h.base+list.replace("mode=list","mode=export"),{headers:{cookie:h.sessions.get("admin")!.cookie}});
  assert.equal(csv.status,200);assert.match(csv.headers.get("content-type")??"",/text\/csv/);
  const lines=(await csv.text()).split("\r\n");
  assert.deepEqual(lines.filter(s=>s.startsWith('"attempt",')).map(s=>s.split('"')[3]).sort(),ids);
  for(const [k,v] of Object.entries(summary))assert.ok(lines.includes('"population","'+k+'","'+v+'"'),k);
  console.log("AC09 PASS source, visible card, receipt work, export agree",JSON.stringify(expected));
  assert.deepEqual(b.exceptions,[]);assert.equal(sends,0);assert.equal(h.externalCalls(),0);assert.equal(getBlockedCertificationNetworkAttemptCount(),0);
}finally{await b.close();await h.close();}
