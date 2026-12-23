import {useCrmQuery} from './use-crm-query';
export function useRecoveryStates(kind:'contact'|'deal',ids:number[],enabled:boolean){
 const selected=[...new Set(ids)].sort((a,b)=>a-b).slice(0,500);
 return useCrmQuery<{states:Record<string,'active'|'archive'|'trash'>}>({queryKey:[`/api/operations/recovery/states?kind=${kind}&ids=${selected.join(',')}`],enabled:enabled&&selected.length>0,staleTime:0,retry:false}).data?.states??{};
}
export const retentionLabel=(state:string|undefined)=>state==='trash'?'In Trash':state==='archive'?'Archived':'Retained';
