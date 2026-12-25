import { useEffect, useId, useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Choice = {id:string|number; title:string; detail:string};
export function TaskPicker({label,kind,value,choose,placeholder}:{label:string;placeholder?:string;kind:"owner"|"deal"|"contact"|"ticket";value:string;choose:(id:string)=>void}) {
  const inputId=useId();
  const [text,setText]=useState("");
  const [term,setTerm]=useState("");
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<{value:string;label:string}|null>(null);
  useEffect(()=>{const timer=setTimeout(()=>setTerm(text.trim()),230);return ()=>clearTimeout(timer)},[text]);
  const query=useCrmQuery<Choice[]>({queryKey:["/api/task-options?"+new URLSearchParams({kind,q:value&&selected?.value!==value?value:term})],enabled:open||!!value&&selected?.value!==value});
  return <div className="space-y-2 min-w-0">
    <label className="text-sm font-medium" htmlFor={inputId}>{label}</label>
    {value ? <Button data-testid={`task-${kind}-selection`} id={inputId} type="button" variant="outline" className="w-full" onClick={()=>{choose("");setText("");setOpen(true)}}>
      <span className="truncate">{selected?.value===value?selected.label:query.data?.find(row=>String(row.id)===value)?.title||"Name not available"}</span> ×</Button> :
    <Input data-testid={`task-${kind}-search`} id={inputId} autoComplete="off" value={text} placeholder={placeholder??"Find "+kind}
      onFocus={()=>setOpen(true)} onChange={e=>{setText(e.target.value);setOpen(true)}}
      onKeyDown={e=>{if(e.key==="Escape"&&open){e.stopPropagation();setOpen(false)}}}/>}
    {open&&!value&&<div className="rounded-md border max-h-48 overflow-auto bg-popover p-1 text-sm">
      {query.isError?<button type="button" className="min-h-11 w-full px-2 text-left underline lg:min-h-9" onClick={()=>query.refetch()}>The list could not be loaded. Try again</button>:
        term!==text.trim()||query.isLoading?<p className="p-2 text-muted-foreground">Searching…</p>:!query.data?.length?<p className="p-2 text-muted-foreground">No match you can choose. Try another name.</p>:
        query.data.map(row=><button type="button" className="block w-full rounded text-left p-2 hover:bg-muted focus-visible:ring-2" key={row.id} data-testid={`task-${kind}-option-${row.id}`}
          onClick={()=>{setSelected({value:String(row.id),label:row.title||"No name recorded"});choose(String(row.id));setOpen(false)}}>
          <strong className="font-medium">{row.title}</strong><span className="block text-xs break-words text-muted-foreground">{row.detail}{kind==="ticket"&&" #"+row.id}</span>
        </button>)}
      <button type="button" className="block min-h-11 p-2 underline lg:min-h-0" onClick={()=>{setText("");setOpen(false)}}>Close</button>
    </div>}
  </div>;
}
