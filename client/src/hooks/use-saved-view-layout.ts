import {useCallback,useSyncExternalStore} from 'react';
import {normalizeViewLayout} from '@shared/crm-records-contracts';
import {defaultSavedLayout,type SavedLayout} from '@shared/saved-view-presentation';
import {useCrmActorIdentity} from './use-crm-query';
const snapshots=new Map<string,SavedLayout>(),listeners=new Set<()=>void>();
const key=(entity:string,actor:string)=>JSON.stringify([actor,entity]);
export function publishSavedViewLayout(entityType:string,actor:string,raw:unknown){
 const layout=normalizeViewLayout(entityType,raw).layout;
 snapshots.set(key(entityType,actor),layout);listeners.forEach(fn=>fn());
 window.dispatchEvent(new CustomEvent('crm:saved-view-layout',{detail:{entityType,layout}}));
}
export function useSavedViewLayout(entityType:string){
 const actor=useCrmActorIdentity();
 const subscribe=useCallback((fn:()=>void)=>{listeners.add(fn);return()=>{listeners.delete(fn);};},[]);
 const get=useCallback(()=>snapshots.get(key(entityType,actor))??defaultSavedLayout,[entityType,actor]);
 return useSyncExternalStore(subscribe,get,()=>defaultSavedLayout);
}
