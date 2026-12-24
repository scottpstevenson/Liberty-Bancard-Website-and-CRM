import {useEffect,useState,type RefObject} from 'react';
export type ScrollOverflow={x:boolean;y:boolean};
/** Reports whether a scroll container really has hidden content, so a cue or tab stop never appears for a table that fits. */
export function measureOverflow(node:Pick<HTMLElement,'scrollWidth'|'clientWidth'|'scrollHeight'|'clientHeight'>):ScrollOverflow{
 return {x:node.scrollWidth-node.clientWidth>2,y:node.scrollHeight-node.clientHeight>2};
}
export function useScrollOverflow(ref:RefObject<HTMLElement>):ScrollOverflow{
 const [overflow,setOverflow]=useState<ScrollOverflow>({x:false,y:false});
 useEffect(()=>{
  const node=ref.current;if(!node||typeof ResizeObserver==='undefined')return;
  const measure=()=>setOverflow(old=>{const next=measureOverflow(node);return old.x===next.x&&old.y===next.y?old:next});
  const observer=new ResizeObserver(measure);observer.observe(node);
  node.querySelectorAll('table').forEach(table=>observer.observe(table));measure();
  return()=>observer.disconnect();
 },[ref]);
 return overflow;
}
