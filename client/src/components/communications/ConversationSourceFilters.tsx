import {useEffect,useRef,useState} from 'react';
import {useUrlParam} from '@/hooks/use-url-param';
import {crmInboxSources} from '@shared/inbox-worklist';
import {decodeConversationFilter,emptyConversationFilter,type ConversationFilter} from '@/lib/conversation-source-filter';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
export function useConversationSourceFilters(){
 const [encoded,setEncoded]=useUrlParam('crmQueue','',raw=>{const value=decodeConversationFilter(raw);return value?JSON.stringify(value):undefined;});
 const filters=decodeConversationFilter(encoded)??emptyConversationFilter;
 return {filters,active:encoded!=='',apply:(value:ConversationFilter)=>setEncoded(JSON.stringify(value)===JSON.stringify(emptyConversationFilter)?'':JSON.stringify(value)),reset:()=>setEncoded('')};
}
const sourceLabels:Record<string,string>={email_audit:'CRM email receipts',ghl_email:'HighLevel email',ghl_sms:'HighLevel SMS',ghl_chat:'HighLevel chat',ghl_voicemail:'HighLevel voicemail',live_chat:'Website chat'};
export function ConversationSourceFilters({value,onApply,onReset}:{value:ConversationFilter;onApply:(value:ConversationFilter)=>void;onReset:()=>void}){
 const [draft,setDraft]=useState(value);
 const key=JSON.stringify(value);useEffect(()=>setDraft(value),[key]);
 const panel=useRef<HTMLDetailsElement>(null);
 const close=()=>{
  if(!panel.current)return;
  panel.current.open=false;
  panel.current.querySelector('summary')?.focus();
 };
 const active=key!==JSON.stringify(emptyConversationFilter);
 return <details ref={panel} className="rounded-md border" data-testid="conversation-filters">
  <summary className="cursor-pointer min-h-11 px-3 py-3 text-sm font-medium focus-visible:ring-2">
    CRM filters{active&&<span className="ml-2 text-primary">Applied</span>}
  </summary>
  <form className="flex flex-wrap items-end gap-3 border-t p-3" aria-label="CRM source and work filters" onSubmit={event=>{event.preventDefault();const parsed=decodeConversationFilter(JSON.stringify(draft));if(parsed){onApply(parsed);close();}}}>
  <label className="text-sm">CRM source<select className="block min-h-11 rounded-md border bg-background px-2" value={draft.source} onChange={e=>setDraft({...draft,source:e.target.value as typeof draft.source})}><option value="all">All CRM sources</option>{crmInboxSources.map(source=><option key={source} value={source}>{sourceLabels[source]}</option>)}</select></label>
  <label className="text-sm">Assigned work<select className="block min-h-11 rounded-md border bg-background px-2" value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value as typeof draft.owner,department:e.target.value==='team'&&draft.department==='all'?'sales':draft.department})}>{[['all','All owners'],['me','Assigned to me'],['unassigned','Unassigned'],['team','Assigned team queue']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <label className="text-sm">Team<select className="block min-h-11 rounded-md border bg-background px-2" value={draft.department} onChange={e=>setDraft({...draft,department:e.target.value as typeof draft.department,owner:e.target.value==='all'&&draft.owner==='team'?'all':draft.owner})}>{['all','sales','support','onboarding','accounts'].map(team=><option key={team}>{team}</option>)}</select></label>
  <label className="text-sm">Message state<select className="block min-h-11 rounded-md border bg-background px-2" value={draft.filter} onChange={e=>setDraft({...draft,filter:e.target.value as typeof draft.filter})}>{[['all','All messages'],['unread','Unread'],['needs_reply','Needs reply']].map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
  <label className="text-sm">Company<Input className="min-h-11" maxLength={160} value={draft.company} onChange={e=>setDraft({...draft,company:e.target.value})}/></label>
  <Button className="min-h-11" type="submit">Apply CRM filters</Button><Button variant="outline" className="min-h-11" type="button" onClick={()=>{setDraft(emptyConversationFilter);onReset();close();}}>Clear CRM filters</Button>
  <p className="w-full text-xs text-muted-foreground">Applying a filter shows CRM conversations and linked work. Gmail and Sales have separate mailbox searches.</p>
 </form></details>;
}
