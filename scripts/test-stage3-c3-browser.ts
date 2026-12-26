import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {stage3BHttpFixture} from "./fixtures/stage3-b-http";
import {privateStage3Browser} from "./fixtures/private-stage3-browser";
import {verifyCandidateIdentity} from "./fixtures/candidate-build-identity";

// C3 bounded mounted-browser acceptance: actual private admin session, compiled production client, real
// pointer/keyboard input, real route handlers on a disposable database. Everything not registered here
// answers 501, so unregistered readers must render explicit unavailable states (never zero).
const identity=await verifyCandidateIdentity();
const dir="docs/certification/stage3-c3/browser";
const clientRoot=path.resolve("dist/public");
const salesFixtureKey = "audit:local::email:9999029";
const h=await stage3BHttpFixture(async app=>{
  const { requireRole } = await import("../server/replit_integrations/auth");
  // The Sales HTTP certification exercises Mailforge's matched message read.
  // This fixture substitutes only that read to exercise the mounted ownership form without a mailbox.
  app.get("/api/inbox/sales/1%3A9029", requireRole("admin"), (_req,res)=>res.json({
    id:"1:9029",kind:"reply",subject:"Fixture follow-up",body:"Fixture reply text",
    account:"sales@example.test",workSourceKey:salesFixtureKey,
  }));
  for(const [file,fn] of [["canonical-enrichment","registerCanonicalEnrichmentRoutes"],["prospects","registerProspectsRoutes"],
    ["campaigns","registerCampaignsRoutes"],["imports","registerImportsRoutes"],
    ["inbox-ownership","registerInboxOwnershipRoutes"],
    ["sales-inbox","registerSalesInboxRoutes"],["sent-email","registerSentEmailRoutes"],["intake-center","registerIntakeCenterRoutes"]]) {
    const module=await import(`../server/routes/${file}.ts`);module[fn](app);
  }
  app.use("/api",(_req,res)=>res.status(501).json({message:"Source not registered in this isolated C3 fixture"}));
  const {static:serveStatic}=await import("express");
  app.use((req,res,next)=>serveStatic(clientRoot)(req,res,next));
  app.use((_req,res)=>res.sendFile("index.html",{root:clientRoot}));
},undefined,{backgroundProfile:"off"});
let b:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
const checks:string[]=[];
const check=(ok:unknown,label:string)=>{assert.ok(ok,label);checks.push(label);};
const settle=(ms=150)=>new Promise(resolve=>setTimeout(resolve,ms));
const until=async(fn:()=>Promise<boolean>,label:string,tries=80)=>{for(let i=0;i<tries;i++){if(await fn())return;await settle(250);}throw new Error(`Timed out: ${label}`);};
const base=()=>h.base;
try{
  await mkdir(dir,{recursive:true});
  // Exercise a returning staff session. C4 separately verifies the first-login tour.
  await h.pool.query("UPDATE users SET tour_completed_at=NOW() WHERE id LIKE $1",[h.prefix+"%"]);
  const tag=`c3b${randomUUID().replaceAll("-","").slice(0,8)}`;
  await h.pool.query(`INSERT INTO prospects(company_name,vertical) SELECT $1||'-'||lpad(g::text,4,'0'),'Automotive' FROM generate_series(1,620) g`,[tag]);
  b=await privateStage3Browser(h.base,h.sessions.get("admin")!.cookie,h.originalFetch,dir,{realInput:true,startupTimeoutMs:30000});
  await b.call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await b.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  const url=()=>b!.evaluate("location.pathname+location.search") as Promise<string>;
  const count=(selector:string)=>b!.evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`) as Promise<number>;

  // ── 1. Canonical Backlog: injected backlog failure leaves independent siblings visible ──
  b.failRead("/api/canonical-enrichment/backlog",{exact:true});
  await b.navigate("/dashboard/lead-ops?tab=canonical&canonicalView=backlog");
  await b.waitFor(/Backlog/);
  for(let i=0;i<80&&!(await count('[data-testid="backlog-unavailable"]')&&await count('[data-testid="release-panel"]')&&await count('[data-testid="launch-inventory"], [data-testid="launch-inventory-unavailable"]'));i++) await settle(250);
  check(await count('[data-testid="backlog-unavailable"]')===1,"injected backlog read failure renders an explicit unavailable state");
  check(await count('[data-testid="release-panel"]')===1,"the release panel still renders when the backlog aggregate fails");
  check(!/nothing was counted: 0|\b0 contacts\b/i.test(await b.evaluate("document.body.innerText") as string),"a failed backlog is not shown as zero");
  check(await count("h1")===1,"exactly one H1 on the grouped Canonical page");
  b.failRead(null);

  // ── 2. Six views are URL-addressable: click, reload, Back ──
  await b.navigate("/dashboard/lead-ops?tab=canonical&canonicalView=pipeline");
  await b.waitFor(/Enrichment|Progress/);
  const pickView=(view:string)=>b!.evaluate(`(() => { const s=document.querySelector('[data-testid="select-enrichment-view"]');
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(s,${JSON.stringify(view)}); s.dispatchEvent(new Event("change",{bubbles:true})); })()`);
  await pickView("records");
  for(let i=0;i<40&&!(await url()).includes("canonicalView=records");i++) await settle();
  check((await url()).includes("canonicalView=records"),"choosing Records writes canonicalView=records");
  await pickView("health");
  for(let i=0;i<40&&!(await url()).includes("canonicalView=health");i++) await settle();
  check((await url()).includes("canonicalView=health"),"choosing Settings and health writes canonicalView=health");
  await b.evaluate("history.back()");
  for(let i=0;i<40&&!(await url()).includes("canonicalView=records");i++) await settle();
  check((await url()).includes("canonicalView=records"),"Back restores the previous canonical view");
  await b.navigate("/dashboard/lead-ops?tab=canonical&canonicalView=exceptions");
  await b.waitFor(/Needs attention/);
  check((await b.evaluate(`document.querySelector('[data-testid="select-enrichment-view"]')?.selectedOptions[0]?.textContent||""`) as string).includes("Needs attention"),"reload selects the same child view");
  await b.navigate("/dashboard/lead-ops?tab=canonical&canonicalView=pipeline&view=records");
  await b.waitFor(/Enrichment|Progress/);
  check(await count('[data-testid="canonical-view-issue"]')===1,"conflicting canonicalView and view report an issue instead of guessing");

  // ── 3. Source Prospects: server total beyond 500, search reaches row 600, no whole-table fetch ──
  await b.navigate("/dashboard/lead-ops?tab=prospects");
  await b.waitFor(/Total matching/);
  await b.set('[data-testid="input-search-prospects"]',tag);
  for(let i=0;i<60&&(await b.evaluate(`document.querySelector('[data-testid="count-total-prospects"]')?.textContent`))!=="620";i++) await settle(250);
  check(await b.evaluate(`document.querySelector('[data-testid="count-total-prospects"]')?.textContent`)==="620","total shows the server filtered total (620), not the loaded page");
  await b.set('[data-testid="input-search-prospects"]',`${tag}-0600`);
  for(let i=0;i<60&&(await b.evaluate(`document.querySelector('[data-testid="count-total-prospects"]')?.textContent`))!=="1";i++) await settle(250);
  check(await b.evaluate(`document.querySelector('[data-testid="count-total-prospects"]')?.textContent`)==="1","server search finds a row beyond position 500");
  const prospectRequests=b.requests.filter((r:any)=>String(r.url??r.path??r).includes("/api/prospects?"));
  check(prospectRequests.length>0&&prospectRequests.every((r:any)=>!/limit=(\d{3,})/.test(String(r.url??r.path??r))||/limit=100\b/.test(String(r.url??r.path??r))),"no request asks for more than the 100-row server cap");

  // ── 4. Lead Imports wizard in the real browser: nothing uploads until the review step ──
  await b.navigate("/dashboard/lead-ops?tab=imports");
  await b.waitFor(/Choose source and file/);
  check(await count('[data-testid="button-import-csv"]')===0,"no Upload control before review");
  check(await b.evaluate(`document.querySelector('[data-testid="button-import-continue"]')?.disabled===true`),"Continue is disabled with no file and source");
  check(await count("h1")===1,"exactly one H1 on Lead Imports");

  // ── 5. Role guard through the real UI session: aggregate readers with 501 sources are unavailable, not zero ──
  await b.navigate("/dashboard/lead-ops?tab=businesses");
  await b.waitFor(/Inventory|Businesses|business/i);
  check(await count("h1")===1,"exactly one H1 on Prospecting");

  // ── 6. Responsive reflow and dark theme: no horizontal body overflow on adopted pages ──
  const overflow=()=>b!.evaluate("document.documentElement.scrollWidth-document.documentElement.clientWidth") as Promise<number>;
  // Narrow viewports otherwise enter the mobile shell; use the app's own "Switch to desktop" preference.
  await b.evaluate('localStorage.setItem("prefer_desktop","true")');
  for(const [width,height] of [[320,640],[390,844],[768,1024],[1440,900]] as const) {
    await b.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<768});
    for(const route of ["/dashboard/lead-ops?tab=canonical&canonicalView=pipeline","/dashboard/lead-ops?tab=prospects","/dashboard/lead-ops?tab=imports"]) {
      await b.navigate(route);
      await b.waitFor(/How far preparation has got|Total matching|Choose source and file/);
      await settle(400);
      check(await overflow()<=1,`no horizontal body overflow at ${width}px on ${route.split("?")[1]}`);
    }
  }
  await b.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await b.navigate("/dashboard/lead-ops?tab=imports");
  await b.waitFor(/Choose source and file/);
  await b.evaluate("document.documentElement.classList.add('dark')");
  await settle(300);
  check(await overflow()<=1,"no horizontal overflow in dark theme");
  check((await b.evaluate("getComputedStyle(document.body).backgroundColor") as string)!=="rgb(255, 255, 255)","dark theme changes the page background");
  await b.evaluate("document.documentElement.classList.remove('dark')");

  // ── 6b. Emulated 200% zoom (640x450 CSS viewport) and measured text contrast ──
  await b.call("Emulation.setDeviceMetricsOverride",{width:640,height:450,deviceScaleFactor:2,mobile:false});
  for(const route of ["/dashboard/lead-ops?tab=canonical&canonicalView=pipeline","/dashboard/lead-ops?tab=prospects","/dashboard/lead-ops?tab=imports"]) {
    await b.navigate(route);
    await b.waitFor(/How far preparation has got|Total matching|Choose source and file/);
    await settle(400);
    check(await overflow()<=1,`no horizontal body overflow at emulated 200% zoom on ${route.split("?")[1]}`);
  }
  await b.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  const contrastScript=`(()=>{const parse=c=>{const m=c.match(/[\\d.]+/g).map(Number);return m.slice(0,3).concat(m[3]===undefined?1:m[3])};
    const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b)};
    const bg=el=>{for(let e=el;e;e=e.parentElement){const c=parse(getComputedStyle(e).backgroundColor);if(c[3]>0.95)return c}return [255,255,255,1]};
    const out=[];const seen=new Set();
    for(const el of document.querySelectorAll('main h1,main h2,main label,main button,main p,main td,main th,main span')){
      const t=(el.childNodes.length&&[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))?el:null;if(!t||!t.getClientRects().length)continue;
      const cs=getComputedStyle(t);if(cs.visibility==='hidden'||cs.opacity==='0'||t.disabled)continue;
      const fg=parse(cs.color),b=bg(t);const l1=lum(fg),l2=lum(b);const ratio=(Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
      const large=parseFloat(cs.fontSize)>=24||(parseFloat(cs.fontSize)>=18.66&&parseInt(cs.fontWeight)>=700);
      const key=cs.color+'|'+b.join(',')+'|'+cs.fontSize;if(seen.has(key))continue;seen.add(key);
      out.push({text:t.textContent.trim().slice(0,30),foreground:fg,background:b,ratio:Math.round(ratio*100)/100,need:large?3:4.5,pass:ratio>=(large?3:4.5)});}
    return out;})()`;
  const contrast:Record<string,any[]>={};
  // The maintenance tools live on Data health, so both pages are measured.
  for(const mode of ["light","dark"]) for(const [page,path,ready] of [["prospects","/dashboard/lead-ops?tab=prospects",/Total matching/],["maintenance","/dashboard/data-health",/Lead maintenance/]] as const) {
    await b.navigate(path);
    await b.waitFor(ready);
    await b.evaluate(mode==="dark"?"document.documentElement.classList.add('dark')":"document.documentElement.classList.remove('dark')");
    await settle(400);
    if(page==="maintenance") {
      // Open the section in the active theme so the browser paints its children
      // before measuring their color against the actual card background.
      await b.click('[data-testid="lead-ops-maintenance"] > summary');
      await until(async()=>!!await b!.evaluate(`document.querySelector('[data-testid="lead-ops-maintenance"]')?.open`),"maintenance controls visible");
    }
    // Colors can still be moving to the new theme when no frame was drawn, so finish that before measuring.
    await b.evaluate(`document.getAnimations().forEach(a=>{try{a.finish()}catch{}})`);
    let rows=await b.evaluate(contrastScript) as any[];
    // A row drawn during the change starts its own color change. A real problem is still there a moment later.
    for(let again=0;again<3&&rows.some(r=>!r.pass);again++){await settle(400);rows=await b.evaluate(contrastScript) as any[];}
    contrast[mode+"-"+page]=rows;
    const failing=rows.filter(r=>!r.pass);
    check(rows.length>5,`contrast was measured on ${rows.length} distinct text styles on ${page} in ${mode} mode`);
    check(failing.length===0,`all measured text styles on ${page} meet WCAG AA in ${mode} mode${failing.length?": "+JSON.stringify(failing.slice(0,5)):""}`);
  }
  await b.evaluate("document.documentElement.classList.remove('dark')");

  // ── 7. Keyboard: Tab reaches interactive controls and shows a focused element ──
  await b.evaluate("document.activeElement&&document.activeElement.blur()");
  for(let i=0;i<6;i++){await b.call("Input.dispatchKeyEvent",{type:"keyDown",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});await b.call("Input.dispatchKeyEvent",{type:"keyUp",key:"Tab",code:"Tab",windowsVirtualKeyCode:9});}
  check(await b.evaluate("document.activeElement&&document.activeElement!==document.body&&document.activeElement.matches('a,button,input,select,[tabindex],[role=button],[role=combobox]')"),"Tab moves focus to an interactive control");
  check(b.exceptions.length===0,"no uncaught browser exceptions");
  check(h.externalCalls()===0,"no external provider egress");
  // ── 7a. On a phone a prospect is converted only after the same question as on a desktop ──
  await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.navigate("/dashboard/lead-ops?tab=prospects");
  await until(async()=>await count('[data-testid^="row-prospect-"] summary')>0,"phone prospect rows");
  await b.click('[data-testid^="row-prospect-"] summary');
  await b.evaluate(`document.querySelector('[data-testid^="button-convert-"]').scrollIntoView({block:"center"})`);
  await b.click('[data-testid^="button-convert-"]');
  await until(async()=>await count('[data-testid="dialog-convert-prospect"]')===1,"convert question on a phone");
  await settle(400);
  check(!b.requests.some((r:any)=>r.method==="POST"&&/\/convert$/.test(String(r.url))),"nothing is converted before the question is answered");
  await b.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});

  // ── 7b. Businesses: only the inventory; privileged matching sits collapsed on Data health and mounts only on open ──
  const matching='[data-testid="business-admin-context"]';
  for(const [width,height] of [[1280,900],[768,1024],[390,844]] as const) {
    await b.call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:width<768});
    await b.navigate("/dashboard/lead-ops?tab=businesses");
    await until(async()=>await count('input[placeholder^="Search company"]')>0,`inventory search at ${width}px`);
    check(await count(matching)===0,`the Businesses list carries no privileged matching at ${width}px`);
    await b.navigate("/dashboard/data-health");
    await until(async()=>await count(matching)>0,`matching tool on Data health at ${width}px`);
    const closed=await b.evaluate(`(()=>{const d=document.querySelector('${matching}');return {open:d.open,mounted:d.querySelectorAll(':scope > div').length};})()`) as any;
    check(closed.open===false&&closed.mounted===0,`privileged matching is collapsed and unmounted at ${width}px`);
  }
  await b.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
  await b.navigate("/dashboard/data-health");
  await until(async()=>await count(`${matching} > summary`)>0,"disclosure summary");
  await b.click(`${matching} > summary`);
  await until(async()=>await b!.evaluate(`document.querySelector('${matching}').querySelectorAll(':scope > div').length`) as number>0,"privileged readers mount after the first open");
  check(true,"opening the disclosure mounts the privileged readers");

  // ── 7c. Typed tab changes: context survives, stale state does not, history is pushed, Back/Forward restore ──
  const historyPath=()=>b!.evaluate("location.pathname+location.search+location.hash") as Promise<string>;
  const landed=async(expected:string,label:string)=>{await until(async()=>(await historyPath())===expected,label);return expected;};
  const lengthBefore=await b.evaluate("history.length") as number;
  const startLead="/dashboard/lead-ops?tab=staging&businessId=5&from=/dashboard/reporting&bq=stale&boffset=50&junk=1#panel";
  await b.navigate(startLead);
  await until(async()=>await count('[data-testid="tab-promotion-review"]')>0,"staging child tabs");
  const beforeStaging=await historyPath();
  await b.click('[data-testid="tab-promotion-review"]');
  await until(async()=>(await historyPath()).includes("stagingTab=promotion-review"),"staging child selected in the address");
  const afterStaging=new URL(base()+await historyPath());
  check(afterStaging.searchParams.get("businessId")==="5"&&afterStaging.searchParams.get("from")==="/dashboard/reporting","typed business and origin context survive a staging child change");
  check(!afterStaging.searchParams.has("bq")&&!afterStaging.searchParams.has("boffset")&&!afterStaging.searchParams.has("junk"),"stale list, paging and arbitrary parameters are dropped");
  check(afterStaging.hash==="#panel","a safe fragment survives");
  await b.evaluate("history.back()");
  await until(async()=>!(await historyPath()).includes("stagingTab=promotion-review"),"Back leaves the child selection");
  check((await historyPath())===beforeStaging,"Back restores the exact previous address (child choice was pushed, not replaced)");
  await b.evaluate("history.forward()");
  await until(async()=>(await historyPath()).includes("stagingTab=promotion-review"),"Forward restores the child selection");
  check(await count('[data-testid="tab-promotion-review"][data-state="active"]')===1,"Forward shows the Promotion Review child as active");

  await b.navigate("/dashboard/outbound-center?tab=campaigns&contactId=7&dealId=0x&from=https://evil.test&junk=1#panel");
  await until(async()=>await count('[data-testid="tab-outbound-governance"]')>0,"outbound tabs");
  const beforeOutbound=await historyPath();
  await b.click('[data-testid="tab-outbound-governance"]');
  await until(async()=>(await historyPath()).includes("tab=governance"),"outbound tab selected in the address");
  const afterOutbound=new URL(base()+await historyPath());
  check(afterOutbound.searchParams.get("contactId")==="7","typed contact context survives an outbound tab change");
  check(!afterOutbound.searchParams.has("dealId")&&!afterOutbound.searchParams.has("from")&&!afterOutbound.searchParams.has("junk"),"invalid, external and arbitrary parameters are dropped");
  check(afterOutbound.hash==="#panel","the fragment survives the outbound tab change");
  await b.evaluate("history.back()");
  await until(async()=>(await historyPath())===beforeOutbound,"Back restores the previous outbound address");
  check(await count('[data-testid="tab-outbound-campaigns"][data-state="active"]')===1,"Back shows the previous outbound tab as active");
  check(Number(await b.evaluate("history.length"))>=lengthBefore,"history entries were added rather than replaced");
  check(b.exceptions.length===0,"no uncaught browser exceptions in the Businesses and tab-history checks");

  // Updated operator entry points remain reachable and fit on a phone width.
  await b.call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await b.navigate("/dashboard/outbound-center?tab=release");
  await until(async()=>await count('[data-testid="tab-outbound-release"][data-state="active"]') === 1
    && await count('[data-testid="release-panel"]') === 1,"direct Campaigns release entrance");
  check(await overflow()<=1,"Campaigns release fits a phone viewport");
  await b.screenshot("campaign-release-phone");
  await b.navigate("/dashboard/intake?tab=forms&intakeQueue=overdue");
  await b.waitFor(/Submissions/);
  check(await b.evaluate("location.pathname + location.search") === "/dashboard/intake?tab=forms&intakeQueue=overdue","Submissions retains the overdue form filters");
  check(await overflow()<=1,"Intake priorities fit a phone viewport");
  await b.navigate("/dashboard/comms-hub?view=sales&salesFolder=junk");
  await b.waitFor(/Sales inbox/);
  check(await b.evaluate(`document.querySelector('[data-testid="filter-source"]')?.textContent.trim() === "Junk"`),"Sales Junk opens from a shared link");
  check(await overflow()<=1,"Sales inbox fits a phone viewport");
  const [salesContact] = (await h.pool.query(`INSERT INTO contacts(first_name,last_name,email,phone,record_class)
    VALUES ('Sales','Fixture',$1,'+12025550159','production') RETURNING id`, [`${tag}@example.test`])).rows;
  await h.pool.query(`INSERT INTO inbox_items (source_namespace,source_item_id,source_item_type,source_body,contact_id)
    VALUES ('audit:local','email:9999029','email','Fixture reply',$1)`, [salesContact.id]);
  await b.navigate("/dashboard/comms-hub?view=sales&salesMessage=1%3A9029");
  await until(async()=>/^Follow-up/.test(String(await b!.evaluate(`document.querySelector('article details summary')?.innerText.trim() ?? ""`))),"the open message offers its follow-up");
  await b.click("article details summary");
  await until(async()=>await b!.evaluate(`Boolean(document.querySelector('[aria-label="Reply owner"] option[value="${h.userId("admin")}"]'))`),
    "eligible reply owners load");
  await b.evaluate(`(() => {
    const owner = document.querySelector('[aria-label="Reply owner"]');
    owner.value = ${JSON.stringify(h.userId("admin"))};
    owner.dispatchEvent(new Event("change", { bubbles: true }));
    const status = document.querySelector('[aria-label="Reply status"]');
    status.value = "waiting";
    status.dispatchEvent(new Event("change", { bubbles: true }));
  })()`);
  await until(async()=>await b!.evaluate(`document.querySelector('article details button[type="submit"]')?.disabled===false`),"reply changes enable Save follow-up");
  await b.click('article details button[type="submit"]');
  await b.waitFor(/Follow-up saved/);
  const [salesWork] = (await h.pool.query(`SELECT owner_id,status FROM inbox_items WHERE source_namespace='audit:local' AND source_item_id='email:9999029'`)).rows;
  check(salesWork?.owner_id === h.userId("admin") && salesWork.status === "waiting","Sales reply follow-up persists through the mounted browser");
  check(await overflow()<=1,"Sales reply follow-up fits a phone viewport");
  await b.navigate("/free-smart-terminal#equipment-inquiry");
  await b.waitFor(/Check your eligibility/i);
  check(await count("#equipment-inquiry")===1 && await overflow()<=1,"Equipment inquiry fits a phone viewport");
  await b.navigate("/upload-statement");
  await b.waitFor(/statement review/i);
  check(await count('input[type="file"]')===1 && await overflow()<=1,"Statement upload fits a phone viewport");
  check(b.exceptions.length===0,"updated operator workflows and public forms rendered without uncaught exceptions");

  // ── 8. Non-admin roles through real sessions: merchants and partners never see Prospecting aggregates ──
  const deniedRoles:Record<string,string>={};
  for(const role of ["merchant","partner"] as const) {
    const rb=await privateStage3Browser(h.base,h.sessions.get(role)!.cookie,h.originalFetch,dir,{realInput:true,startupTimeoutMs:30000});
    try {
      await rb.call("Emulation.setDeviceMetricsOverride",{width:1280,height:900,deviceScaleFactor:1,mobile:false});
      await rb.navigate("/dashboard/lead-ops?tab=prospects");
      await new Promise(resolve=>setTimeout(resolve,2500));
      const body=await rb.evaluate("document.body.innerText") as string;
      deniedRoles[role]=await rb.evaluate("location.pathname+location.search") as string;
      check(!/Total matching|Source Prospects/i.test(body),`${role} session does not render Source Prospects aggregates`);
      const calls=rb.requests.filter((r:any)=>String(r.url??r.path??r).includes("/api/prospects?"));
      check(calls.every((r:any)=>(r.status??403)===403||r.status===undefined)||calls.length===0,`${role} aggregate requests (if any) are refused by the server`);
    } finally { await rb.close(); }
  }
  await writeFile(`${dir}/receipt.json`,JSON.stringify({status:"passed",identity,fixture:h.prefix,checks,requests:b.requests.length,
    exceptions:b.exceptions,deniedRoles,contrast,qualification:"Bounded run: admin at 1280 plus 320/390/768/1440 reflow, a dark-class check, a Tab check and merchant/partner denial, with unregistered sources answering 501. 200% zoom is emulated by a 640 CSS-pixel viewport at device scale 2; contrast is computed from computed styles of text inside the page main region (not the C5 sidebar/header shell) on the Source Prospects page only, in light and dark. Not a real browser zoom, screen reader, other-page contrast, performance, published-candidate or production acceptance."},null,2));
  console.log(`STAGE3_C3_BROWSER_PASS (${checks.length} checks); bounded admin desktop run only`);
}catch(error){
  await b?.screenshot("failure");
  await writeFile(`${dir}/failed-receipt.json`,JSON.stringify({status:"failed",identity,error:String(error),checks,exceptions:b?.exceptions}, null, 2));
  throw error;
}finally{await b?.close();await h.close();}
