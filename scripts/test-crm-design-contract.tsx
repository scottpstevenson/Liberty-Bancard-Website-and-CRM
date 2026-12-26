/** Focused presentation/interaction checks. No database, network or provider calls. */
import assert from "node:assert/strict";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { libertyNavigation, activeDestination, showWorkspaceTabs } from "../client/src/lib/liberty-navigation";
import { legacyAliasUrl } from "../client/src/lib/legacy-aliases";

const expected=["Home","Work","Inbox","Records","Sales","Marketing","Partners","Merchants","Service","Finance","Reports","Resources","Settings"];
assert.deepEqual(libertyNavigation("admin").map(area=>area.name),expected);
assert.deepEqual(libertyNavigation("merchant"),[]);
for(const role of ["admin","manager","agent"]){
  for(const area of libertyNavigation(role)){
    assert.ok(area.items.length);
    for(const item of area.items){
      const [path,search=""]=item.href.split("?");
      assert.equal(activeDestination(role,path,search).area,area.name,role+" "+item.href);
    }
  }
}
assert.ok(!libertyNavigation("agent").some(area=>area.name==="Marketing"));
assert.ok(libertyNavigation("admin").some(area=>area.name==="Service"));
for(const page of ["support-hub","lead-ops","onboarding","intake","merchant-risk","referral-program"])assert.ok(showWorkspaceTabs("/dashboard/"+page),page+" keeps the area row");
for(const page of ["finance","reporting"])assert.ok(!showWorkspaceTabs("/dashboard/"+page),page+" shows its own row of the same pages");
assert.ok(!showWorkspaceTabs("/dashboard/comms-hub"),"the inbox fills the window");
assert.ok(!showWorkspaceTabs("/dashboard/companies/42"));
assert.ok(showWorkspaceTabs("/dashboard/contacts-leads"));
assert.ok(showWorkspaceTabs("/dashboard/tasks-appointments"),"Work renders its tabs in the shell");
const taskAlias=legacyAliasUrl("/dashboard/tasks","?taskId=42&taskState=open&taskOwner=mine","#notes");
assert.ok(taskAlias?.includes("taskId=42"));
assert.equal(activeDestination("admin","/dashboard/tasks-appointments","tab=calendar").area,"Work");

const { JSDOM }=await import("jsdom");
const dom=new JSDOM("<!doctype html><html><body><div id=root></div></body></html>",{url:"http://localhost/dashboard",pretendToBeVisual:true});
for(const name of ["window","document","navigator","HTMLElement","Element","Node","Event","MouseEvent","KeyboardEvent","MutationObserver"]){
 Object.defineProperty(globalThis,name,{configurable:true,value:name==="window"?dom.window:(dom.window as any)[name]});
}
(globalThis as any).React=React;
(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
const { CrmDataTable }=await import("../client/src/components/crm/CrmPresentation");
const root=createRoot(document.getElementById("root")!);
let opened=0, edited=0, selected:(string|number)[]=[], sorted="";
await act(async()=>{root.render(<CrmDataTable rows={[{id:42,name:"A very long company name that remains accessible"}]} caption="Staff directory" density="comfortable" pinIdentity
 selectedIds={[]} onSelectionChange={ids=>{selected=ids}} sortedColumn="name" sortDirection="asc" onSortChange={(_,direction)=>{sorted=direction}}
 onRowClick={()=>{opened++}} testId="directory" columns={[
 {id:"name",label:"Name",sortable:true,render:row=><span>{row.name}</span>},
 {id:"actions",label:"Actions",render:()=> <button onClick={()=>{edited++}}>Edit profile</button>}
 ]}/>)});
assert.equal(document.querySelector('[role="region"]')?.getAttribute("aria-label"),"Staff directory");
assert.equal(document.querySelector("caption")?.textContent,"Staff directory");
assert.equal(document.querySelector('th[data-column="name"]')?.getAttribute("aria-sort"),"ascending");
const click=async(selector:string)=>{await act(async()=>{(document.querySelector(selector) as HTMLElement).click()})};
await click('td[data-column="actions"] button');assert.equal(edited,1);assert.equal(opened,0,"row action cannot also open record");
await click('input[type="checkbox"]');assert.deepEqual(selected,[42]);assert.equal(opened,0);
await click('th[data-column="name"] button');assert.equal(sorted,"desc");
await click('td[data-column="name"] span');assert.equal(opened,1);
const row=document.querySelector('[data-testid="directory-row-42"]')!;
await act(async()=>{row.dispatchEvent(new dom.window.KeyboardEvent("keydown",{key:"Enter",bubbles:true}))});
assert.equal(opened,2,"keyboard opens same canonical record");
await act(async()=>{root.unmount()});dom.window.close();
// Shared colour and dialog rules: the status shades pages use must stay readable in both themes.
const {readFileSync}=await import("node:fs");
const theme=readFileSync("client/src/styles/crm-theme.css","utf8");
const luminance=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
const contrast=(a:string,b:string)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05)};
const shades=(mode:string)=>[...theme.matchAll(/^(.*text-(\w+)-500.*)\{ color: (#[0-9a-f]{6}); \}$/gm)].filter(m=>m[1].startsWith(mode)).map(m=>[m[2],m[3]] as const);
const light=shades("html:not(.dark)"),dark=shades(".dark");
assert.ok(light.length>=8&&dark.length>=16,"both themes cover the status shades");
for(const [name,hex] of light)assert.ok(contrast(hex,"#ffffff")>=4.5,`light ${name} reaches 4.5:1`);
for(const [name,hex] of dark)assert.ok(contrast(hex,"#0f1729")>=4.5,`dark ${name} reaches 4.5:1`);
assert.match(theme,/\.crm-dialog-footer[^{]*\{\s*position: sticky/,"dialog buttons stay at the bottom");
assert.match(theme,/\.dark [^\n]*\[class~="bg-primary"\]\[class~="text-primary-foreground"\] \{ --primary: 215/,"a dark theme heading is not a white slab");
console.log("PASS CRM design: 13 workspaces, role projections, local tab ownership, legacy task context, accessible table and independent actions");
