import {Link} from "wouter";
import {useEffect,useState} from 'react';
import {Button} from '@/components/ui/button';
import {useUrlParam} from '@/hooks/use-url-param';
import {nativeWorkFilters,type NativeMessageWork,type NativeWorkFilters} from '@shared/native-mailbox-work';
import {InternalConversationWork} from './InternalConversationWork';
import {Input} from '@/components/ui/input';
function decode(raw:string){try{return nativeWorkFilters.strict().parse(raw?JSON.parse(raw):{});}catch{return undefined;}}
export function useNativeMailboxWorkFilters(mailbox:'gmail'|'sales'){
 const [raw,set]=useUrlParam(mailbox+'Work','',raw=>decode(raw)?raw:undefined);
 const value=decode(raw)??nativeWorkFilters.parse({});
 return {value,set:(value:NativeWorkFilters)=>set(JSON.stringify(value)),params:Object.fromEntries(Object.entries(value))};
}
export function NativeMailboxWorkFilters({value,onChange}:{value:NativeWorkFilters;onChange:(v:NativeWorkFilters)=>void}){
 const [draft,setDraft]=useState(value);const key=JSON.stringify(value);useEffect(()=>setDraft(value),[key]);
 return <details className="rounded-md border px-3 text-sm"><summary className="cursor-pointer min-h-11 py-3">Mailbox work filters</summary><form className="flex flex-wrap gap-3 pb-3" onSubmit={event=>{event.preventDefault();onChange(draft);}}>
  <label>Assigned work<select aria-label="Native mailbox assigned work" className="block min-h-11 border rounded bg-background" value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value as NativeWorkFilters['owner'],department:e.target.value==='team'&&draft.department==='all'?'sales':draft.department})}>{[['all','All owners'],['me','Assigned to me'],['unassigned','Unassigned retained work'],['team','Assigned team']].map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
  <label>Team<select aria-label="Native mailbox team" className="block min-h-11 border rounded bg-background" value={draft.department} onChange={e=>setDraft({...draft,department:e.target.value as NativeWorkFilters['department'],owner:e.target.value==='all'&&draft.owner==='team'?'all':draft.owner})}>{['all','sales','support','onboarding','accounts'].map(v=><option key={v}>{v}</option>)}</select></label>
  <label>Message state<select aria-label="Native mailbox message state" className="block min-h-11 border rounded bg-background" value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value as NativeWorkFilters['state']})}><option value="all">All messages</option><option value="unread">Unread</option><option value="needs_reply">Needs reply in retained work</option></select></label>
  <label>Linked company<Input maxLength={160} value={draft.company} onChange={e=>setDraft({...draft,company:e.target.value})}/></label>
  <p className="w-full text-xs text-muted-foreground">Work and company filters require exact retained message links. Unlinked messages stay available under All owners. Needs reply uses the latest observed native thread event and actionable work; provider history may still be catching up.</p>
 <Button type="submit" className="min-h-11">Apply mailbox filters</Button><Button type="button" variant="outline" className="min-h-11" onClick={()=>{const empty=nativeWorkFilters.parse({});setDraft(empty);onChange(empty);}}>Clear mailbox filters</Button></form></details>;
}
export function NativeMessageRecordContext({context}:{context?:NativeMessageWork|null}){
 if(!context)return <p className="text-xs text-muted-foreground">No exact retained CRM message link. Company and work context are not inferred from the sender.</p>;
 return <section aria-label="Linked message context" className="space-y-2 rounded-md border p-3 text-sm"><p><Link className="underline" href={'/dashboard/contacts/'+context.contactId}>Contact {context.contactId}</Link>{context.company&&' · '+context.company}{context.dealId&&<> · <Link className="underline" href={'/dashboard/pipeline?id='+context.dealId}>Deal {context.dealId}</Link></>}</p>
  <p>Last observed reply: {context.lastReplyDirection??'Not observed'} · {context.lastReplyAt?new Date(context.lastReplyAt).toLocaleString():'Not observed'}</p>
  {context.workSourceKey?<InternalConversationWork sourceKey={context.workSourceKey} showReplyIdentity={false}/>:<p className="text-xs text-muted-foreground">No retained work item for this message.</p>}
 </section>;
}
