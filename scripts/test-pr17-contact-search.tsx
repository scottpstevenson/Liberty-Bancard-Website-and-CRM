import assert from "node:assert/strict";
import React,{act,useState} from "react";
import {JSDOM} from "jsdom";

const dom=new JSDOM('<div id="root"></div>',{url:"http://localhost/dashboard/contacts?offset=50&search=Original#identity",pretendToBeVisual:true});
for(const key of ["window","document","location","history","navigator","HTMLElement","Element","Node","Event","MouseEvent","CustomEvent","HTMLInputElement"])
  Object.defineProperty(globalThis,key,{configurable:true,value:key==="window"?dom.window:(dom.window as any)[key]});
Object.assign(globalThis,{React,IS_REACT_ACT_ENVIRONMENT:true,dispatchEvent:window.dispatchEvent.bind(window),addEventListener:window.addEventListener.bind(window),removeEventListener:window.removeEventListener.bind(window)});
const {createRoot}=await import("react-dom/client");
const {useLocation,useSearch}=await import("wouter");
const {ContactSearchInput}=await import("../client/src/components/crm/ContactSearchInput");
const root=createRoot(document.getElementById("root")!);
let pageRenders=0;
function Page(){
  pageRenders++;
  const [path,navigate]=useLocation(),search=useSearch();
  const [reset,setReset]=useState(0);
  const term=new URLSearchParams(search).get("search")??"";
  return <><ContactSearchInput key={reset} searchTerm={term} peoplePath={path} search={search}/>
    <button onClick={()=>{setReset(n=>n+1);navigate(path+"?search=Harbor&status=active#identity")}}>Saved view</button></>;
}
const input=()=>document.querySelector("input")!;
const type=async(value:string)=>act(async()=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value")!.set!.call(input(),value);
  input().dispatchEvent(new Event("input",{bubbles:true}));
});
const wait=async(ms:number)=>act(async()=>{await new Promise(resolve=>setTimeout(resolve,ms));});
const traverse=async(direction:"back"|"forward")=>act(async()=>{
  const moved=new Promise(resolve=>window.addEventListener("popstate",resolve,{once:true}));
  history[direction]();
  await moved;
});
try{
  await act(async()=>root.render(<Page/>));
  assert.equal(input().value,"Original");
  const count=pageRenders;
  await type("Har");await type("Harbor");
  assert.equal(pageRenders,count,"local typing should not render the contacts list");
  assert.equal(input().value,"Harbor");assert.equal(location.search,"?offset=50&search=Original");
  await act(async()=>history.replaceState(null,"","?offset=50&search=Original&sort=recent#identity"));
  await wait(350);
  assert.equal(location.search,"?search=Harbor&sort=recent");assert.equal(location.hash,"#identity");assert.equal(history.length,1);
  await type("pending");
  await act(async()=>document.querySelector("button")!.click());
  await wait(350);
  assert.equal(input().value,"Harbor");assert.equal(location.search,"?search=Harbor&status=active");
  await type("same term pending");await traverse("back");await wait(350);
  assert.equal(input().value,"Harbor");assert.equal(location.search,"?search=Harbor&sort=recent");
  await traverse("forward");
  await act(async()=>history.pushState(null,"","?search=Newer#identity"));
  assert.equal(input().value,"Newer");
  await type("not committed");await traverse("back");await wait(350);
  assert.equal(input().value,"Harbor");assert.equal(location.search,"?search=Harbor&status=active");
  await traverse("forward");await wait(350);
  assert.equal(input().value,"Newer");assert.equal(location.search,"?search=Newer");
  console.log("PASS local draft isolation, debounce, latest sort, reset offset, fragment, saved view, Back and Forward");
}finally{await act(async()=>root.unmount());dom.window.close();}
