import { z } from 'zod';
export type QueueMailbox='crm'|'gmail'|'sales';
export interface QueueRow {key:string;nativeId:string;mailbox:QueueMailbox;channel:string;subject:string;
  sender:string;company:string|null;receivedAt:string|null;unread:boolean|null;href:string;preview:string;}
export interface QueuePage {items:QueueRow[];next:string|null;complete:boolean;failures:string[];}
const crmRow=z.object({id:z.string().min(1),channel:z.string(),contactName:z.string(),companyName:z.string().optional(),
  receivedAt:z.string(),isRead:z.boolean().nullable(),subject:z.string().optional(),preview:z.string().optional()});
const nativeRow=z.object({id:z.string().min(1),from:z.string().nullable(),subject:z.string(),receivedAt:z.string().nullable(),
  unread:z.boolean(),snippet:z.string().optional()});
export function decodeQueuePage(mailbox:QueueMailbox,body:unknown):QueuePage{
  if(mailbox==='crm'){
    const page=z.object({items:z.array(crmRow),nextCursor:z.string().nullable(),complete:z.boolean(),
      sourceStatus:z.array(z.object({source:z.string(),status:z.enum(['ok','failed','not_configured'])}))}).parse(body);
    return {items:page.items.map(row=>({key:JSON.stringify([mailbox,row.id]),nativeId:row.id,mailbox,channel:row.channel,
      subject:row.subject??'',sender:row.contactName,company:row.companyName??null,receivedAt:row.receivedAt,
      unread:row.isRead===null?null:!row.isRead,preview:row.preview??'',
      href:'/dashboard/comms-hub?'+new URLSearchParams({thread:row.id,channel:'all',filter:'all'})})),
      next:page.nextCursor,complete:page.complete,failures:page.sourceStatus.filter(s=>s.status!=='ok').map(s=>s.source)};
  }
  const page=z.object({items:z.array(nativeRow),nextPage:z.string().nullable()}).parse(body);
  return {items:page.items.map(row=>({key:JSON.stringify([mailbox,row.id]),nativeId:row.id,mailbox,channel:'email',
    subject:row.subject,sender:row.from??'Sender unavailable',company:null,receivedAt:row.receivedAt,unread:row.unread,
    preview:row.snippet??'',href:'/dashboard/comms-hub?'+new URLSearchParams({view:mailbox,[mailbox==='gmail'?'gmailMessage':'salesMessage']:row.id})})),
    next:page.nextPage,complete:true,failures:[]};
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
