import {z} from 'zod';
export const nativeWorkFilters=z.object({owner:z.enum(['all','me','unassigned','team']).default('all'),department:z.enum(['all','sales','support','onboarding','accounts']).default('all'),company:z.string().trim().max(160).default(''),companyId:z.coerce.number().int().positive().max(2147483647).optional(),contactId:z.coerce.number().int().positive().max(2147483647).optional(),sender:z.enum(['all','unknown']).default('all'),state:z.enum(['all','unread','needs_reply']).default('all')});
export type NativeWorkFilters=z.infer<typeof nativeWorkFilters>;
export interface NativeMessageWork {contactId:number;contactName?:string;companyIds?:number[];company:string;dealId:number|null;workSourceKey:string|null;ownerId:string|null;department:string|null;status:string|null;lastReplyAt:string|null;lastReplyDirection:string|null;}
export function matchesNativeWork(row:{unread?:boolean;context?:NativeMessageWork|null},filter:NativeWorkFilters,actorId:string){
 const c=row.context;
 if(filter.state==='unread'&&row.unread!==true)return false;
 // Needs reply is retained actionable work with a latest observed inbound
 // thread event; absence of a reply observation is never invented as inbound.
 if(filter.state==='needs_reply'&&(!c?.workSourceKey||!['new','in_progress','escalated'].includes(c.status??'')||c.lastReplyDirection!=='inbound'))return false;
 if(filter.owner==='me'&&(!c?.workSourceKey||c.ownerId!==actorId))return false;
 if(filter.owner==='unassigned'&&(!c?.workSourceKey||c.ownerId!==null))return false;
 if(filter.owner==='team'&&(filter.department==='all'||!c?.workSourceKey||c.department!==filter.department))return false;
 if(filter.department!=='all'&&(!c?.workSourceKey||c.department!==filter.department))return false;
 // Unknown sender means no CRM contact is linked to this exact message.
 if(filter.sender==='unknown'&&c)return false;
 if(filter.contactId&&c?.contactId!==filter.contactId)return false;
 if(filter.companyId&&!c?.companyIds?.includes(filter.companyId))return false;
 if(filter.company&&(!c||!c.company.toLowerCase().includes(filter.company.toLowerCase())))return false;
 return true;
}
