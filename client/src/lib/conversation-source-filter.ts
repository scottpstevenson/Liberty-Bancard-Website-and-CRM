import {z} from 'zod';
import {worklistQuery} from '@shared/inbox-worklist';
/** One filter set for the CRM channels, Scott's Gmail and the Sales mailbox. The choice is kept in one address-bar value, so
 * it stays when the reader moves between them. */
// Keep one strict schema: worklist's strict guard sees only its own keys.
export function decodeConversationFilter(raw:string){
 try{
  if(raw.length>2048)return undefined;
  const input=raw?JSON.parse(raw):{};
  if(!input||typeof input!=='object'||Array.isArray(input))return undefined;
  const {filter='all',mailbox='all',warmup=false,...work}=input;
  const parsed=worklistQuery.parse(work);
  return {...parsed,filter:z.enum(['all','unread','needs_reply']).parse(filter),mailbox:z.enum(['all','crm','gmail','sales']).parse(mailbox),warmup:z.boolean().parse(warmup)};
 }catch{return undefined;}
}
export const emptyConversationFilter=decodeConversationFilter('')!;
export type ConversationFilter=typeof emptyConversationFilter;
export function conversationFilterParams(value:ConversationFilter){
 const p=new URLSearchParams({source:value.source,owner:value.owner,department:value.department,company:value.company,filter:value.filter});
 if(value.companyId)p.set('companyId',String(value.companyId));
 if(value.contactId)p.set('contactId',String(value.contactId));
 if(value.sender!=='all')p.set('sender',value.sender);
 return p;
}
/** The same choices, in the words the Gmail and Sales readers use. */
export function nativeFilterParams(value:ConversationFilter){
 const p=new URLSearchParams({owner:value.owner,department:value.department,company:value.company,state:value.filter});
 if(value.companyId)p.set('companyId',String(value.companyId));
 if(value.contactId)p.set('contactId',String(value.contactId));
 if(value.sender!=='all')p.set('sender',value.sender);
 return p;
}
/** Mailboxes that can hold a match. A CRM channel choice rules out the two native mailboxes. */
export const mailboxIncluded=(value:ConversationFilter,mailbox:'crm'|'gmail'|'sales')=>
 value.source!=='all'?mailbox==='crm':value.mailbox==='all'||value.mailbox===mailbox;
/** Choices behind the Filters button. Search, source and message state have their own controls. */
export const hiddenFilterCount=(value:ConversationFilter)=>
 [value.owner!=='all',value.department!=='all',!!value.contactId,!!value.companyId||!!value.company,value.sender!=='all',value.warmup].filter(Boolean).length;
export const encodeConversationFilter=(value:ConversationFilter)=>{
 const kept=Object.fromEntries(Object.entries(value).filter(([key,v])=>v!==undefined&&v!==(emptyConversationFilter as Record<string,unknown>)[key]));
 return Object.keys(kept).length?JSON.stringify(kept):'';
};
