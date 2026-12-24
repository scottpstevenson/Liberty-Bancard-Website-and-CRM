import {useCallback,useSyncExternalStore} from 'react';
/** Named developer setting, kept in this browser only and off for everyone until it is turned on in Settings, Integrations.
 * It shows the retained legacy entrances and release pages. It grants no access: every page still checks its own role. */
export const DEVELOPER_TOOLS_KEY='liberty_developer_tools';
const CHANGED='liberty:developer-tools';
const read=()=>{try{return localStorage.getItem(DEVELOPER_TOOLS_KEY)==='on'}catch{return false}};
const subscribe=(notify:()=>void)=>{window.addEventListener(CHANGED,notify);window.addEventListener('storage',notify);return()=>{window.removeEventListener(CHANGED,notify);window.removeEventListener('storage',notify)}};
export function useDeveloperTools():[boolean,(on:boolean)=>void]{
 const on=useSyncExternalStore(subscribe,read,()=>false);
 const set=useCallback((next:boolean)=>{if(next)localStorage.setItem(DEVELOPER_TOOLS_KEY,'on');else localStorage.removeItem(DEVELOPER_TOOLS_KEY);window.dispatchEvent(new Event(CHANGED))},[]);
 return [on,set];
}
