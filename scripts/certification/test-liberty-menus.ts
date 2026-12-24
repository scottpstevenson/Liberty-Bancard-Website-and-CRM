import assert from "node:assert/strict";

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
if(process.argv[2]) assert.ok(["agent","manager","admin"].includes(process.argv[2]));
const h=await stage3BHttpFixture(async app=>{
  (await import("../../server/routes/tickets-tasks")).registerTicketsTasksRoutes(app);
  (await import("../../server/routes/templates-settings")).registerTemplatesSettingsRoutes(app);
  (await import("../../server/routes/admin")).registerAdminRoutes(app);
  (await import("../../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../../server/routes/merchants")).registerMerchantsRoutes(app);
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
  (await import("../../server/routes/residuals")).registerResidualsRoutes(app);
  (await import("../../server/routes/statement-review")).registerStatementReviewRoutes(app);
  (await import("../../server/routes/toolkit")).registerToolkitRoutes(app);
  (await import("../../server/routes/workflows")).registerWorkflowsRoutes(app);
  (await import("../../server/routes/prospects")).registerProspectsRoutes(app);
  (await import("../../server/routes/lead-ops")).registerLeadOpsRoutes(app);
  (await import("../../server/routes/crm-operations")).registerCrmOperationsRoutes(app);
  (await import("../../server/routes/contact-deletion")).registerContactDeletionRoutes(app);
  (await import("../../server/routes/my-day")).registerMyDayRoutes(app);
  app.use("/api",(_req,res)=>res.status(501).json({message:"Reader unavailable in isolated walkthrough"}));
  const root=path.resolve("dist/public");
  app.use((await import("express")).static(root));
  app.use((_req,res)=>res.sendFile("index.html",{root}));
},undefined,{backgroundProfile:"off"});
let browser:Awaited<ReturnType<typeof privateStage3Browser>>|undefined;
try{
    const content = 'Array.from(document.querySelector("main")?.children??[]).filter(e=>!e.classList.contains("liberty-alerts")).map(e=>e.innerText).join(" ").trim()';
    for(const role of (process.argv[2] ? [process.argv[2]] : ["manager","agent"])){
      const b=browser=await privateStage3Browser(h.base,h.sessions.get(role)!.cookie,h.originalFetch,".local/role-"+role,{realInput:true,startupTimeoutMs:30000});
      await b.call("Emulation.setEmulatedMedia",{features:[{name:"prefers-color-scheme",value:role==="admin"?"light":"dark"}]});
      await b.call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
      const nav=libertyNavigation(role);
            const failures:string[]=[];
            for (const area of nav) for (const item of area.items) {
              await b.navigate(item.href);
              let summary="";
              for(let retry=0;retry<24;retry++){
                await new Promise(resolve=>setTimeout(resolve,200));
                summary=await b.evaluate(content);
                if(summary.length>5 && !/^loading/i.test(summary)) break;
              }
              const selected=await b.evaluate('document.querySelector(".liberty-area[data-selected=true] a")?.innerText.trim()');
              const current=await b.evaluate('location.pathname+location.search');
              console.log("TOOL",area.name,item.label,current,selected,summary.slice(0,55).replaceAll("\n"," "));
              if(item.href==="/assets" && /^\/assets\/?$/.test(current) && summary.includes("Back to Resources")) continue;
              const target=new URL(item.href,"http://localhost"), actual=new URL(current,"http://localhost");
              if(target.pathname!==actual.pathname || Array.from(target.searchParams).some(([key,value])=>actual.searchParams.get(key)!==value)) failures.push(item.label+" route "+current);
              if(!selected?.startsWith(area.name)||!summary||/Something went wrong|Unexpected Application Error|Page Not Found|Access denied|Privacy requests unavailable|Failed to load sequence report|Could not load your dashboard/i.test(summary)) failures.push(item.label);
            }

      console.log("ROLE RESULT",role,JSON.stringify(failures),JSON.stringify(b.exceptions));
      assert.deepEqual(failures,[]);assert.deepEqual(b.exceptions,[]);
      await b.close();browser=undefined;
    }
    assert.equal(h.externalCalls(),0);
}finally{await browser?.close();await h.close()}
