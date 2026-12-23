import {useEffect} from 'react';
import {useUrlParam} from './use-url-param';
/** Portal navigation is URL state only; it grants no server or record access. */
export function usePortalTab<T extends string>(allowed:readonly T[],fallback:T){
 const [tab,setTab]=useUrlParam<T>('portalTab',fallback,raw=>allowed.includes(raw as T)?raw as T:undefined);
 useEffect(()=>{const sync=()=>{const hash=window.location.hash.slice(1);if(allowed.includes(hash as T)){setTab(hash as T);const u=new URL(window.location.href);u.hash='';window.history.replaceState(window.history.state,'',u.pathname+u.search)}};sync();window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync)},[setTab,allowed.join('|')]);
 return [tab,setTab] as const;
}
