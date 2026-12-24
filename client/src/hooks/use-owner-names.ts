import {useMemo} from 'react';
import {useCrmQuery} from './use-crm-query';
import {apiRequest} from '@/lib/queryClient';
type Staff={id:string;name:string;email:string};
/** Staff names for owner columns. Until the list answers, or for someone who has left, the recorded address is shown as is. */
export function useOwnerNames(){
 const staff=useCrmQuery<Staff[]>({queryKey:['/api/records/staff','names'],staleTime:300000,queryFn:async({signal})=>(await apiRequest('GET','/api/records/staff?q=&reviewers=false',undefined,undefined,signal)).json()});
 return useMemo(()=>{const names=new Map<string,string>();if(Array.isArray(staff.data))for(const person of staff.data){if(!person.name)continue;names.set(person.id,person.name);names.set(person.email.toLowerCase(),person.name)}
  return (owner:string)=>names.get(owner)??names.get(owner.toLowerCase())??owner},[staff.data]);
}
