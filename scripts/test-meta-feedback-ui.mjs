// Render the actual intake control with an isolated query cache and a recording transport.
import {build} from "esbuild";
import {JSDOM} from "jsdom";
import assert from "node:assert/strict";
const dom = new JSDOM("<main></main>", {runScripts:"outside-only",url:"https://example.invalid"});
const {window:w}=dom;
const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),loader:"tsx",contents:`
    import {createRoot} from "react-dom/client";
    import {QueryClient,QueryClientProvider} from "@tanstack/react-query";
    import {MetaFeedback} from "./client/src/components/intake/MetaFeedback";
    const root=createRoot(document.querySelector("main"));
    root.render(<QueryClientProvider client={new QueryClient()}><MetaFeedback id="request"/></QueryClientProvider>);
    window.unmount=()=>root.unmount();
  `},jsx:"automatic",bundle:true,write:false,platform:"browser",
  plugins:[{name:"mock-boundaries",setup(b){
    b.onResolve({filter:/^@\/(hooks\/use-crm-query|lib\/queryClient)$/},({path})=>({path,namespace:"mock"}));
    b.onLoad({filter:/.*/,namespace:"mock"},()=>({contents:`
      export function useCrmQuery(){return {data:{stages:["Contacted","QualifiedLead"],rows:[]},refetch:()=>{}}}
      export async function apiRequest(...args){window.calls.push(args)}
    `}));
  }}],
});
w.calls=[];
w.eval(new TextDecoder().decode(outputFiles[0].contents));
const find=s=>w.document.querySelector(s);
async function until(check) {
  for(let i=0;i<100;i++){if(check())return;await new Promise(r=>setTimeout(r,10));}
  assert.fail("Missing UI transition");
}
await until(()=>find("select"));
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
w.unmount();
w.close();
console.log("PASS explicit CRM review, changing stage clears attestation, one queue request");
