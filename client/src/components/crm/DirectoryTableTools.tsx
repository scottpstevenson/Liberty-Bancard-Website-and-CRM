import type {ReactNode} from "react";
import {SlidersHorizontal} from "lucide-react";
import {plural} from "@shared/crm-format";
import {useUrlParam} from "@/hooks/use-url-param";
import {Button} from "@/components/ui/button";
import {Input} from "@/components/ui/input";
const directorySortLabels:Record<string,string>={name:"Name",email:"Email",joined:"Date joined",last_active:"Last active",territory:"Territory"};
export const directorySelectClass="min-h-11 rounded-md border bg-background px-3 text-base sm:text-sm";
export function useDirectoryState(prefix:string){
 const [search,setSearch]=useUrlParam(prefix+'_q','',v=>v.length<=180?v:undefined),[sort,setSort]=useUrlParam(prefix+'_sort','name',v=>['name','email','joined','last_active','territory'].includes(v)?v:undefined),[page,setPage]=useUrlParam(prefix+'_page',1,v=>/^[1-9]\d{0,4}$/.test(v)?Number(v):undefined),[density,setDensity]=useUrlParam(prefix+'_density','comfortable',v=>['comfortable','compact'].includes(v)?v:undefined),[hidden,setHidden]=useUrlParam(prefix+'_hidden','',v=>/^([2-8],)*[2-8]$/.test(v)||v===''?v:undefined);
 return {search,setSearch:(v:string)=>{setSearch(v);setPage(1)},sort,setSort:(v:string)=>{setSort(v);setPage(1)},page,setPage,density,setDensity,hidden,setHidden,params:new URLSearchParams({q:search,sort,page:String(page)})};
}
type State=ReturnType<typeof useDirectoryState>;
/** Search and the page's key filters on one row. Order, spacing and columns wait behind Filters. */
export function DirectoryTableTools({state,tableId,columns,sorts,searchLabel,children}:{state:State;tableId:string;columns:string[];sorts:string[];searchLabel:string;children?:ReactNode}){
 const hidden=state.hidden.split(',').filter(n=>Number(n)>=2&&Number(n)<columns.length);
 const active=(state.sort!=='name'?1:0)+(state.density!=='comfortable'?1:0)+(hidden.length?1:0);
 return <div className="relative flex flex-wrap items-center gap-2" aria-label="Directory table controls">
  <Input type="search" aria-label={searchLabel} placeholder={searchLabel} className="min-h-11 w-full text-base sm:w-64 sm:text-sm" value={state.search} onChange={e=>state.setSearch(e.target.value)} maxLength={180}/>
  {children}
  <details className="lg:relative" onKeyDown={e=>{if(e.key==='Escape'){e.currentTarget.open=false;(e.currentTarget.firstElementChild as HTMLElement).focus()}}} onBlur={e=>{if(e.relatedTarget&&!e.currentTarget.contains(e.relatedTarget as Node))e.currentTarget.open=false}}>
   <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md border px-3 text-sm font-medium [&::-webkit-details-marker]:hidden"><SlidersHorizontal className="h-4 w-4" aria-hidden="true"/>Filters{active>0&&` (${active})`}</summary>
   <div className="absolute inset-x-0 z-20 mt-1 sm:left-auto sm:w-72 lg:left-0 lg:right-auto space-y-3 rounded-md border bg-popover p-4 text-sm text-popover-foreground shadow-md">
    <label className="block space-y-1"><span>Sort by</span><select className={directorySelectClass+" block w-full"} value={state.sort} onChange={e=>state.setSort(e.target.value)}>{sorts.map(s=><option key={s} value={s}>{directorySortLabels[s]??s}</option>)}</select></label>
    <label className="block space-y-1"><span>Density</span><select className={directorySelectClass+" block w-full"} value={state.density} onChange={e=>state.setDensity(e.target.value)}><option value="comfortable">Comfortable</option><option value="compact">Compact</option></select></label>
    <fieldset className="hidden md:block"><legend className="mb-1">Visible columns</legend>{columns.map((name,index)=>index===0||index===columns.length-1?null:<label className="flex min-h-9 items-center gap-2" key={name}><input type="checkbox" checked={!hidden.includes(String(index+1))} onChange={e=>state.setHidden((e.target.checked?hidden.filter(x=>x!==String(index+1)):[...hidden,String(index+1)]).join(','))}/>{name}</label>)}</fieldset>
    {active>0&&<Button type="button" variant="outline" className="w-full" onClick={()=>{state.setSort('name');state.setDensity('comfortable');state.setHidden('')}}>Reset</Button>}
   </div>
  </details>
  <style>{(hidden.length?`@media (min-width:768px){${hidden.map(n=>`table[data-testid="${tableId}"] > thead > tr > th:nth-child(${Number(n)}),table[data-testid="${tableId}"] > tbody > tr > td:nth-child(${Number(n)}){display:none}`).join('')}}`:'')+`@media (min-width:768px){table[data-testid="${tableId}"] > tbody > tr > td{padding-block:${state.density==='compact'?0:5}px !important}}`}</style>
 </div>;
}
/** Below the table: how many match, and the pages. */
export function DirectoryPager({state,total,busy=false}:{state:State;total:number;busy?:boolean}){
 const pages=Math.max(1,Math.ceil(total/50));
 return <nav className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground" aria-label="Pages">
  <p>{plural(total,'matching record')}{pages>1&&` · page ${state.page} of ${pages}`}</p>
  {(pages>1||state.page>1)&&<div className="flex gap-2"><Button variant="outline" disabled={busy||state.page<=1} onClick={()=>state.setPage(state.page-1)}>Previous page</Button><Button variant="outline" disabled={busy||state.page>=pages} onClick={()=>state.setPage(state.page+1)}>Next page</Button></div>}
 </nav>;
}
