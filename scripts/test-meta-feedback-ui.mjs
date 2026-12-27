// Render the actual intake control with an isolated query cache and a recording transport.
import {build} from "esbuild";
import {JSDOM} from "jsdom";
import assert from "node:assert/strict";
const dom = new JSDOM("<main></main>", {runScripts:"outside-only",url:"https://example.invalid"});
const {window:w}=dom;
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {QueryClientProvider} from "@tanstack/react-query";
    import {queryClient} from "@/lib/queryClient";
    import {refreshRequestLists} from "./client/src/components/crm/NewRequestDecision";
    window.refreshRequestLists=refreshRequestLists;
    import {MetaFeedback} from "./client/src/components/intake/MetaFeedback";
    const root=createRoot(document.querySelector("main"));
    root.render(<QueryClientProvider client={queryClient}><MetaFeedback id="request"/></QueryClientProvider>);
    window.unmount=()=>root.unmount();
  `},jsx:"automatic",bundle:true,write:false,platform:"browser",
  plugins:[{name:"mock-boundaries",setup(b){
    b.onResolve({filter:/^@\/(hooks\/use-crm-query|lib\/queryClient)$/},({path})=>({path,namespace:"mock"}));
    b.onLoad({filter:/.*/,namespace:"mock"},()=>({resolveDir:process.cwd(),contents:`
      import {QueryClient,useQuery} from "@tanstack/react-query";
      export const queryClient = new QueryClient();
      export function useCrmQuery(options){
        window.interval = options.refetchInterval;
        return useQuery({...options,queryFn:async()=>window.snapshot});
      }
      export async function apiRequest(...args){
        window.calls.push(args);
        window.snapshot={stages:["Contacted","QualifiedLead"],rows:[{stage:"QualifiedLead",state:"pending"}]};
      }
      export function parseApiRequestError(){return null;}
    `}));
  }}],
});
w.snapshot={stages:[],rows:[],blocked:"approval_required"};
w.calls=[];
w.eval(new TextDecoder().decode(outputFiles[0].contents));
const find=s=>w.document.querySelector(s);
async function until(check) {
  for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}
  assert.fail("Missing UI transition");
}
await until(()=>find('[role="status"]')?.textContent.includes("need approval"));
assert.equal(find("select"),null);
w.snapshot={stages:["Contacted","QualifiedLead"],rows:[],deliveryPaused:true};
await w.refreshRequestLists();
await until(()=>find("select"));
assert(find('[role="status"]').textContent.includes("paused"));
const choose=value=>{
  find("select").value=value;
  find("select").dispatchEvent(new w.Event("change",{bubbles:true}));
};
choose("Contacted");
await until(()=>find("input"));
assert(find("button").disabled);
find('[type="checkbox"]').click();
choose("QualifiedLead");
await until(()=>!find('[type="checkbox"]').checked);
const time=find('[type="datetime-local"]');
const moment=new Date(Date.now()-600000);
const local=new Date(+moment-moment.getTimezoneOffset()*60000).toISOString().slice(0,16);
Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype,"value").set.call(time,local);
time.dispatchEvent(new w.Event("input",{bubbles:true}));
find('[type="checkbox"]').click();
await until(()=>!find("button").disabled);
assert.equal(w.calls.length,0);
find("button").click();
await until(()=>w.calls.length===1);
assert.deepEqual(JSON.parse(JSON.stringify(w.calls[0])),["POST","/api/admin/meta-feedback/request",
  {stage:"QualifiedLead",occurred:new Date(local).toISOString(),verified:true,cancel:false}]);
await until(()=>find("main").textContent.includes("pending"));
assert.equal(w.interval({state:{data:w.snapshot}}),15_000);
w.snapshot={...w.snapshot,rows:[{stage:"QualifiedLead",state:"sent"}]};
await w.refreshRequestLists();
await until(()=>find("main").textContent.includes("sent"));
assert.equal(w.interval({state:{data:w.snapshot}}),false);
assert.equal(w.calls.length,1);
w.snapshot={stages:["Contacted","QualifiedLead"],rows:[],automation:{enabled:true,sharing:true,qualified:false,canRevoke:true}};
await w.refreshRequestLists();
const button=text=>[...w.document.querySelectorAll("button")].find(x=>x.textContent===text);
await until(()=>button("Mark qualified"));
assert(button("Stop automatic reporting"));
assert.equal(find("details").open,false);
button("Mark qualified").click();
await until(()=>w.calls.length===2);
assert.deepEqual(JSON.parse(JSON.stringify(w.calls[1])),["POST","/api/admin/meta-feedback/request",{action:"qualify"}]);
w.unmount();
w.close();
console.log("PASS approval refresh, paused status, explicit CRM review, attestation reset, one queue request and terminal polling stop");
