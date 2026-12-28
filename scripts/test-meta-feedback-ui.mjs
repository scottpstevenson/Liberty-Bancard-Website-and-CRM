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
        const action=args[2].action;
        window.snapshot={...window.snapshot,automation:{...window.snapshot.automation,...(action==="revoke"?{canRevoke:false,stopped:true,sharing:false}:{quality:action})}};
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
const button=text=>[...w.document.querySelectorAll("button")].find(x=>x.textContent===text);
w.snapshot={stages:["Contacted","QualifiedLead"],rows:[],automation:{enabled:true,canClassify:true,quality:"working",volume:"Under $10,000",sharing:false,canRevoke:true}};
await w.refreshRequestLists();
await until(()=>button("Qualified"));
assert.equal(find("select"),null);
assert.equal(find("input"),null);
assert(find("main").textContent.includes("Under $10,000"));
assert(button("Block future reporting"));
assert.equal(button("Still Working").getAttribute("aria-pressed"),"true");
for(const [label,action] of [["Qualified","qualify"],["Disqualified","disqualify"],["Still Working","working"]]){
  button(label).click();
  await until(()=>button(label).getAttribute("aria-pressed")==="true"&&!button(label).disabled);
  assert.deepEqual(JSON.parse(JSON.stringify(w.calls.at(-1))),["POST","/api/admin/meta-feedback/request",{action}]);
  assert(find("main").textContent.includes("Private to Liberty"));
}
assert.equal(w.calls.length,3);
w.snapshot={...w.snapshot,automation:{...w.snapshot.automation,sharing:true},rows:[{stage:"Contacted",state:"pending"}]};
await w.refreshRequestLists();
await until(()=>button("Stop reporting"));
assert.equal(w.interval({state:{data:w.snapshot}}),15_000);
assert(button("Cancel report"));
button("Stop reporting").click();
await until(()=>find("main").textContent.includes("Reporting blocked"));
assert.equal(w.calls.at(-1)[2].action,"revoke");
w.snapshot={...w.snapshot,rows:[{stage:"Contacted",state:"sent"}]};
await w.refreshRequestLists();
await until(()=>find("main").textContent.includes("Received by Meta"));
assert.equal(w.interval({state:{data:w.snapshot}}),false);
assert.equal(w.calls.length,4);
w.unmount();
w.close();
console.log("PASS shared quality control, private classification, volume, revoke and delivery status");
