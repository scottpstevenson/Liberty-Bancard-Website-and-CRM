import { useEffect, useId, useRef, useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { X } from "lucide-react";

type Choice = {id:string|number; title:string; detail:string};
export function TaskPicker({label,kind,value,choose,placeholder,currentName,inline=false}:{label:string;/** Keeps the list in the page instead of over it, for a small window with nothing below it. */inline?:boolean;placeholder?:string;/** The name the page already shows for this value, for when the person may not choose it themselves. */currentName?:string;kind:"owner"|"deal"|"contact"|"ticket";value:string;choose:(id:string)=>void}) {
  const inputId=useId();
  const [text,setText]=useState("");
  const [term,setTerm]=useState("");
  const [open,setOpen]=useState(false);
  const [selected,setSelected]=useState<{value:string;label:string}|null>(null);
  useEffect(()=>{const timer=setTimeout(()=>setTerm(text.trim()),230);return ()=>clearTimeout(timer)},[text]);
  const query=useCrmQuery<Choice[]>({queryKey:["/api/task-options?"+new URLSearchParams({kind,q:value&&selected?.value!==value?value:term})],enabled:open||!!value&&selected?.value!==value});
  // Typed words choose nobody. Until a row is picked the box says so, and a form can find it by data-unpicked and refuse to save.
  const unpicked=!value&&!!text.trim();
  const [left,setLeft]=useState(false);
  const warn=unpicked&&left;
  const pick=(row:Choice)=>{setSelected({value:String(row.id),label:row.title||"No name recorded"});choose(String(row.id));setOpen(false)};
  const step=(from:HTMLElement,by:1|-1)=>{
    const box=from.closest("[data-task-picker]");
    const stops=[box?.querySelector<HTMLElement>("input"),...(box?.querySelectorAll<HTMLElement>("[data-task-option]")??[])].filter((item):item is HTMLElement=>!!item);
    stops[Math.min(stops.length-1,Math.max(0,stops.indexOf(from)+by))]?.focus();
  };
  const root=useRef<HTMLDivElement>(null);
  // Escape closes this list first. A dialog around it listens on the document, so this has to be heard before that.
  useEffect(()=>{
    if(!open)return;
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=="Escape"||!root.current?.contains(document.activeElement))return;
      event.stopImmediatePropagation();event.preventDefault();
      root.current.querySelector<HTMLElement>("input")?.focus();setOpen(false);setLeft(true);
    };
    window.addEventListener("keydown",escape,true);
    // The list lies over the page, so pressing anywhere else puts it away, after that press has landed.
    let timer:ReturnType<typeof setTimeout>|undefined;
    const outside=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))timer=setTimeout(()=>{setOpen(false);setLeft(true)},200)};
    window.addEventListener("pointerdown",outside,true);
    return()=>{window.removeEventListener("keydown",escape,true);window.removeEventListener("pointerdown",outside,true);clearTimeout(timer)};
  },[open]);
  // Near the bottom of a window the list would open out of sight.
  const list=useRef<HTMLDivElement>(null);
  useEffect(()=>{if(open)list.current?.scrollIntoView?.({block:"nearest"})},[open,query.data]);
  return <div ref={root} className="relative space-y-2 min-w-0" data-task-picker onBlur={e=>{
    const box=e.currentTarget;
    // The list is drawn over the page and opens only on a click, a key or typing, so a form never changes height around it.
    // Later than the click that took the focus away, so closing the list never moves the button being pressed.
    if(e.relatedTarget&&!box.contains(e.relatedTarget))setTimeout(()=>{if(box.isConnected&&!box.contains(document.activeElement)){setOpen(false);setLeft(true)}},200);
  }}>
    <label className="text-sm font-medium" htmlFor={inputId}>{label}</label>
    {value ? <Button data-testid={`task-${kind}-selection`} id={inputId} type="button" variant="outline" className="w-full justify-between font-normal" onClick={()=>{choose("");setText("");setOpen(true);requestAnimationFrame(()=>root.current?.querySelector("input")?.focus())}}>
      <span className="truncate">{selected?.value===value?selected.label:query.data?.find(row=>String(row.id)===value)?.title||currentName||"Name not available"}</span><X className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true"/><span className="sr-only">Clear</span></Button> :
    <Input data-testid={`task-${kind}-search`} id={inputId} autoComplete="off" value={text} data-unpicked={unpicked||undefined} aria-invalid={warn||undefined} aria-describedby={warn?inputId+"-hint":undefined} placeholder={placeholder??"Find "+kind}
      onClick={()=>setOpen(true)} onChange={e=>{setText(e.target.value);setOpen(true);setLeft(false)}}
      onKeyDown={e=>{
        if(e.key==="ArrowDown"){e.preventDefault();if(open)step(e.currentTarget,1);else setOpen(true)}
        if(e.key==="Enter"){e.preventDefault();if(open&&term===text.trim()&&query.data?.length===1)pick(query.data[0]);else setOpen(true)}
      }}/>}
    {warn&&<p id={inputId+"-hint"} role="alert" className="text-sm text-destructive">Nothing is chosen yet. Pick one from the list, or clear this box.</p>}
    {open&&!value&&<div ref={list} className={"max-h-48 overflow-auto rounded-md border bg-popover p-1 text-sm "+(inline?"":"absolute inset-x-0 top-full z-20 !mt-1 shadow-md")}>
      {query.isError?<button type="button" className="min-h-11 w-full px-2 text-left underline lg:min-h-9" onClick={()=>query.refetch()}>The list could not be loaded. Try again</button>:
        term!==text.trim()||query.isLoading?<p className="p-2 text-muted-foreground">Searching…</p>:!query.data?.length?<p className="p-2 text-muted-foreground">No match you can choose. Try another name.</p>:
        query.data.map(row=><button type="button" className="block w-full rounded text-left p-2 hover:bg-muted focus-visible:ring-2" key={row.id} data-task-option data-testid={`task-${kind}-option-${row.id}`}
          onKeyDown={e=>{if(e.key==="ArrowDown"||e.key==="ArrowUp"){e.preventDefault();step(e.currentTarget,e.key==="ArrowDown"?1:-1)}}}
          onClick={()=>pick(row)}>
          <strong className="font-medium">{row.title}</strong><span className="block text-xs break-words text-muted-foreground">{row.detail}{kind==="ticket"&&" #"+row.id}</span>
        </button>)}
      <button type="button" className="block min-h-11 p-2 underline lg:min-h-0" onClick={()=>{setText("");setOpen(false)}}>Close</button>
    </div>}
  </div>;
}
