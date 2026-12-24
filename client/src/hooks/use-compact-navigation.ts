import {useSyncExternalStore} from 'react';
/** Phones use the bottom dock. Tablets and short landscape screens have the width for a labelled side rail instead. */
export const DOCK_QUERY='(max-width: 767px) and (min-height: 501px), (max-width: 767px) and (orientation: portrait)';
export const COMPACT_QUERY='(max-width: 1023px)';
export type CompactNavigation='dock'|'rail'|null;
const read=():CompactNavigation=>typeof window==='undefined'||!window.matchMedia||!window.matchMedia(COMPACT_QUERY).matches?null:window.matchMedia(DOCK_QUERY).matches?'dock':'rail';
const subscribe=(notify:()=>void)=>{if(!window.matchMedia)return()=>{};const lists=[DOCK_QUERY,COMPACT_QUERY].map(q=>window.matchMedia(q));lists.forEach(l=>l.addEventListener('change',notify));return()=>lists.forEach(l=>l.removeEventListener('change',notify))};
export function useCompactNavigation():CompactNavigation{return useSyncExternalStore(subscribe,read,()=>null)}
