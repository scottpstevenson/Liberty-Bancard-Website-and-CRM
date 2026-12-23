import {z} from 'zod';
import {worklistQuery} from '@shared/inbox-worklist';
// Keep one strict schema: worklist's strict guard sees only its own keys.
export function decodeConversationFilter(raw:string){
 try{
  if(raw.length>2048)return undefined;
  const input=raw?JSON.parse(raw):{};
  if(!input||typeof input!=='object'||Array.isArray(input))return undefined;
  const {filter='all',...work}=input;
  const parsed=worklistQuery.parse(work);
  return {...parsed,filter:z.enum(['all','unread','needs_reply']).parse(filter)};
 }catch{return undefined;}
}
export const emptyConversationFilter=decodeConversationFilter('')!;
export type ConversationFilter=typeof emptyConversationFilter;
export function conversationFilterParams(value:ConversationFilter){
 const p=new URLSearchParams({source:value.source,owner:value.owner,department:value.department,company:value.company,filter:value.filter});
 if(value.companyId)p.set('companyId',String(value.companyId));return p;
}
