import {conversationFilterParams,nativeFilterParams,type ConversationFilter} from './conversation-source-filter';
import { z } from 'zod';
export type QueueMailbox='crm'|'gmail'|'sales';
export interface QueueRow {key:string;nativeId:string;mailbox:QueueMailbox;channel:string;subject:string;
  sender:string;company:string|null;receivedAt:string|null;unread:boolean|null;href:string;preview:string;deal:{id:number;name:string}|null;lastReply:{at:string;direction:string}|null;visibility:'Team'|'Restricted';/** The contact a CRM message belongs to. */contactId?:number|null;}
/** One source as last read. "loading" means older messages are still being copied, so a short or empty list is not the whole story. */
export interface QueueSource {source:string;state:'ok'|'loading'|'unavailable'|'not_connected';percent:number|null;lastSyncAt:string|null;newestMessageAt:string|null;}
export interface QueuePage {items:QueueRow[];next:string|null;complete:boolean;failures:string[];lastSyncAt:string|null;sources:QueueSource[];}
export const sourceHistory=z.object({state:z.enum(['not_started','loading','done']),percent:z.number().min(0).max(100).nullable()}).passthrough();
const sourceState=z.object({source:z.string(),status:z.enum(['ok','incomplete','failed','not_configured']),lastSyncAt:z.string().nullable().optional(),newestMessageAt:z.string().nullable().optional(),history:sourceHistory.optional()});
export function readSource(raw:z.infer<typeof sourceState>):QueueSource{
  return {source:raw.source,state:raw.status==='failed'?'unavailable':raw.status==='not_configured'?'not_connected':raw.status==='incomplete'?'loading':'ok',
    percent:raw.status==='incomplete'?raw.history?.percent??null:null,lastSyncAt:raw.lastSyncAt??null,newestMessageAt:raw.newestMessageAt??null};
}
const reply=z.object({at:z.string(),direction:z.string()});
const deal=z.object({id:z.number(),name:z.string()});
const crmRow=z.object({id:z.string().min(1),contactId:z.number().nullable().optional(),channel:z.string(),contactName:z.string(),senderName:z.string().nullable().optional(),senderAddress:z.string().nullable().optional(),companyName:z.string().optional(),
  receivedAt:z.string(),isRead:z.boolean().nullable(),subject:z.string().optional(),preview:z.string().optional(),deal:deal.nullable().optional(),lastReply:reply.nullable().optional(),visibility:z.enum(['Team','Restricted']).optional()});
const nativeRow=z.object({id:z.string().min(1),from:z.string().nullable(),fromName:z.string().nullable().optional(),subject:z.string(),receivedAt:z.string().nullable(),
  unread:z.boolean(),snippet:z.string().optional(),context:z.object({company:z.string().nullable().optional(),dealId:z.number().nullable().optional(),lastReplyAt:z.string().nullable().optional(),lastReplyDirection:z.string().nullable().optional()}).nullable().optional()});
export function decodeQueuePage(mailbox:QueueMailbox,body:unknown):QueuePage{
  if(mailbox==='crm'){
    const page=z.object({items:z.array(crmRow),nextCursor:z.string().nullable(),complete:z.boolean(),
      sourceStatus:z.array(sourceState)}).parse(body);
    const sources=page.sourceStatus.map(readSource);
    return {items:page.items.map(row=>({key:JSON.stringify([mailbox,row.id]),nativeId:row.id,mailbox,contactId:row.contactId??null,channel:row.channel,
      subject:row.subject??'',sender:row.senderName||row.senderAddress||row.contactName,company:row.companyName??null,receivedAt:row.receivedAt,
      unread:row.isRead===null?null:!row.isRead,preview:row.preview??'',deal:row.deal??null,lastReply:row.lastReply??null,visibility:row.visibility??'Team',
      href:'/dashboard/comms-hub?'+new URLSearchParams({thread:row.id,channel:'all',filter:'all'})})),
      next:page.nextCursor,complete:page.complete,failures:sources.filter(s=>s.state==='unavailable'||s.state==='not_connected').map(s=>s.source),sources,lastSyncAt:oldestCheckpoint(page.sourceStatus.map(s=>s.lastSyncAt??null))};
  }
  const page=z.object({items:z.array(nativeRow),nextPage:z.string().nullable(),lastSyncAt:z.string().nullable().optional()}).parse(body);
  return {items:page.items.map(row=>({key:JSON.stringify([mailbox,row.id]),nativeId:row.id,mailbox,channel:'email',
    subject:row.subject,sender:row.fromName?`${row.fromName} <${row.from??''}>`:row.from??'Sender unavailable',company:row.context?.company||null,receivedAt:row.receivedAt,unread:row.unread,
    preview:row.snippet??'',deal:row.context?.dealId?{id:row.context.dealId,name:'Linked opportunity'}:null,lastReply:row.context?.lastReplyAt&&row.context.lastReplyDirection?{at:row.context.lastReplyAt,direction:row.context.lastReplyDirection}:null,visibility:'Restricted' as const,href:'/dashboard/comms-hub?'+new URLSearchParams({view:mailbox,[mailbox==='gmail'?'gmailMessage':'salesMessage']:row.id})})),
    next:page.nextPage,complete:true,failures:[],sources:[],lastSyncAt:page.lastSyncAt??null};
}
export function mergeQueuePages(pages:QueuePage[]){
  return [...new Map(pages.flatMap(p=>p.items).map(row=>[row.key,row])).values()].sort((a,b)=>
    (b.receivedAt?Date.parse(b.receivedAt)||0:0)-(a.receivedAt?Date.parse(a.receivedAt)||0:0)||a.key.localeCompare(b.key));
}
export function queueReadState(input:{loading:boolean;failed:boolean;denied:boolean;count:number;filtered:boolean;complete:boolean;hasMore:boolean}){
  if(input.denied)return 'denied';
  if(input.loading)return 'loading';
  if(input.failed)return input.count?'stale':'unavailable';
  if(!input.complete)return 'degraded';
  if(input.count)return 'success';
  if(input.hasMore)return 'pending';
  return input.filtered?'no-match':'empty';
}

// Unknown checkpoints stay unknown; never substitute the browser fetch clock.
function oldestCheckpoint(values:Array<string|null>):string|null {
 if(!values.length||values.some(value=>!value||!Number.isFinite(Date.parse(value))))return null;
 return values.reduce((oldest,value)=>Date.parse(value!)<Date.parse(oldest!)?value:oldest)!;
}

export function queueMailboxParams(mailbox:QueueMailbox,q:string,unread:boolean,work?:ConversationFilter,cursor?:string|null){
 const params=new URLSearchParams();
 if(mailbox==='crm'){params.set('limit','60');params.set('channel','all');params.set('filter',unread?'unread':'all');if(q)params.set('q',q);if(work)for(const [key,value] of conversationFilterParams(work))params.set(key,value);if(unread&&params.get('filter')==='all')params.set('filter','unread');if(cursor)params.set('cursor',cursor);}
 else{params.set(mailbox==='gmail'?'q':'search',q);if(work)for(const [key,value] of nativeFilterParams(work))params.set(key,value);if(unread)params.set('state','unread');if(mailbox==='sales')params.set('category',work?.warmup?'all':'mail');if(cursor)params.set(mailbox==='gmail'?'page':'before',cursor);}
 return params;
}
