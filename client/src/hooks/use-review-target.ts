import { useEffect, useRef } from "react";
import { useSearch } from "wouter";

/** A review link can open only a record in the current user's successful list.
 * Consume each link once so that a background refresh cannot reopen a closed card. */
export function useReviewTarget(key:string, rows:readonly {id:number}[]|undefined, open:(id:number)=>void, selector:(id:number)=>string) {
  const search=useSearch();
  const target=new URLSearchParams(search).get(key);
  const applied=useRef<string|null>(null);
  const id=target && /^[1-9]\d{0,9}$/.test(target) ? Number(target) : null;
  const visible=id!==null && rows?.some(row=>row.id===id);
  useEffect(()=>{
    if(!target||!visible||!id){applied.current=null;return;}
    if(applied.current===target)return;
    applied.current=target;
    open(id);
    const frame=requestAnimationFrame(()=>{
      const card=document.querySelector<HTMLElement>(selector(id));
      if(!card)return;
      card.tabIndex=-1;
      card.focus({preventScroll:true});
      card.scrollIntoView({block:"center"});
    });
    return ()=>cancelAnimationFrame(frame);
  },[target,id,visible]); // Consume the current navigation, never a list refetch.
  return !!target && !!rows && !visible;
}
