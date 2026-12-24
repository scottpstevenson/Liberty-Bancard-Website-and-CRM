import {z} from 'zod';
export const crmInboxSources=['email_audit','ghl_email','ghl_sms','ghl_chat','ghl_voicemail','live_chat'] as const;
export const worklistQuery=z.object({source:z.enum(['all',...crmInboxSources]).default('all'),owner:z.enum(['all','me','unassigned','team']).default('all'),
 department:z.enum(['all','sales','support','onboarding','accounts']).default('all'),company:z.string().trim().max(160).default(''),
 companyId:z.coerce.number().int().positive().max(2147483647).optional(),contactId:z.coerce.number().int().positive().max(2147483647).optional(),
 sender:z.enum(['all','unknown']).default('all')}).strict().refine(q=>q.owner!=='team'||q.department!=='all',{message:'Choose the team department.'});
export type WorklistQuery=z.infer<typeof worklistQuery>;
export function parseWorklistQuery(raw:Record<string,unknown>){
 const keys=['source','owner','department','company','companyId','contactId','sender'] as const;
 return worklistQuery.parse(Object.fromEntries(keys.filter(key=>raw[key]!==undefined).map(key=>[key,raw[key]])));
}
export function projectionSource(item:{id:string;channel:string}){
 return item.channel==='site'?'live_chat':item.channel==='email'?(item.id.startsWith('audit:local::')?'email_audit':'ghl_email'):
  item.channel==='sms'?'ghl_sms':item.channel==='ghl_chat'?'ghl_chat':item.channel==='voicemail'?'ghl_voicemail':null;
}
export function matchesWorklist(item:{id:string;channel:string;contactId:number|null;companyName:string;work?:{ownerId:string|null;department:string|null}},
 query:WorklistQuery,actorId:string,companyContactIds?:ReadonlySet<number>){
 if(query.source!=='all'&&projectionSource(item)!==query.source)return false;
 if(query.owner==='me'&&item.work?.ownerId!==actorId)return false;
 if(query.owner==='unassigned'&&(!item.work||item.work.ownerId!==null))return false;
 if(query.owner==='team'&&(!item.work||item.work.department!==query.department))return false;
 if(query.department!=='all'&&item.work?.department!==query.department)return false;
 if(query.company&&!item.companyName.toLowerCase().includes(query.company.toLowerCase()))return false;
 if(query.contactId&&item.contactId!==query.contactId)return false;
 if(query.sender==='unknown'&&item.contactId!==null)return false;
 if(query.companyId&&(!item.contactId||!companyContactIds?.has(item.contactId)))return false;
 return true;
}
