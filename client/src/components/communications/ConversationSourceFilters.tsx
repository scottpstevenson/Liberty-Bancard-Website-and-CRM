import {useEffect,useId,useState,type ReactNode} from 'react';
import {Search,SlidersHorizontal,X} from 'lucide-react';
import {useUrlParam} from '@/hooks/use-url-param';
import {decodeConversationFilter,emptyConversationFilter,encodeConversationFilter,hiddenFilterCount,type ConversationFilter} from '@/lib/conversation-source-filter';
import {inboxSourceLabels} from '@/lib/inbox-source-labels';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Select,SelectContent,SelectItem,SelectTrigger,SelectValue} from '@/components/ui/select';
import {cn} from '@/lib/utils';
import {RecordPicker} from './RecordPicker';
/** The shared filter value. Every communications view reads and writes the same one. */
export function useConversationSourceFilters(){
 const [encoded,setEncoded]=useUrlParam('crmQueue','',raw=>{const value=decodeConversationFilter(raw);return value?encodeConversationFilter(value):undefined;});
 const filters=decodeConversationFilter(encoded)??emptyConversationFilter;
 return {filters,active:encoded!=='',apply:(value:ConversationFilter)=>setEncoded(encodeConversationFilter(value)),reset:()=>setEncoded('')};
}
const teams={all:'All teams',sales:'Sales',support:'Support',onboarding:'Onboarding',accounts:'Accounts'} as const;
const owners={all:'Any owner',me:'Assigned to me',unassigned:'Not assigned',team:'Assigned to a team'} as const;
const states={all:'All messages',unread:'Unread',needs_reply:'Needs reply'} as const;
const senders={all:'All senders',unknown:'Unknown senders only'} as const;
const warmups={hide:'Hidden',show:'Included'} as const;
function Choice({label,value,options,onChange,testId,hideLabel=false,className}:{label:string;value:string;options:Record<string,string>;onChange:(value:string)=>void;testId:string;hideLabel?:boolean;className?:string}){
 const id=useId();
 return <div className={cn('min-w-0',className)}><span id={id} className={hideLabel?'sr-only':'mb-1 block text-sm font-medium'}>{label}</span>
  <Select value={value} onValueChange={onChange}><SelectTrigger aria-labelledby={id} className="min-h-11 w-full bg-background" data-testid={testId}><SelectValue/></SelectTrigger>
   <SelectContent>{Object.entries(options).map(([key,text])=><SelectItem key={key} value={key}>{text}</SelectItem>)}</SelectContent></Select></div>;
}
export type SourceChoice={value:string;options:Record<string,string>;onChange:(value:string)=>void};
/** Search, source and message state stay on one row; everything else is behind Filters. Changes apply at once. */
export function ConversationFilterBar({value,onChange,search,onSearch,searchLabel='Search messages',source,state,salesMailbox=false,searchTestId,instantSearch=false,children}:{
 value:ConversationFilter;onChange:(value:ConversationFilter)=>void;search:string;onSearch:(text:string)=>void;searchLabel?:string;
 source?:SourceChoice;state?:SourceChoice;salesMailbox?:boolean;searchTestId?:string;instantSearch?:boolean;children?:ReactNode;
}){
 const [open,setOpen]=useState(false),[text,setText]=useState(search);const panelId=useId();
 useEffect(()=>setText(search),[search]);
 const count=hiddenFilterCount(value),set=(patch:Partial<ConversationFilter>)=>onChange({...value,...patch});
 const show=state??{value:value.filter,options:states,onChange:(next:string)=>set({filter:next as ConversationFilter['filter']})};
 return <div data-testid="conversation-filters" className="shrink-0">
  <div className="flex flex-wrap items-center gap-2">
   <form role="search" className="relative min-w-0 flex-1 basis-[50%] sm:basis-56" onSubmit={event=>{event.preventDefault();onSearch(text.trim());}}>
    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
    <Input type="search" enterKeyHint="search" aria-label={searchLabel} placeholder={searchLabel} value={text} maxLength={160} className="min-h-11 pl-9 pr-10 text-base md:text-sm [&::-webkit-search-cancel-button]:hidden" data-testid={searchTestId}
     onChange={event=>{setText(event.target.value);if(instantSearch)onSearch(event.target.value);}}/>
    {text&&<button type="button" aria-label="Clear search" className="absolute right-0 top-0 grid size-11 place-items-center text-muted-foreground hover:text-foreground" onClick={()=>{setText('');onSearch('');}}><X className="size-4" aria-hidden="true"/></button>}
   </form>
   {source&&<Choice hideLabel label="Source" className="order-1 min-w-0 flex-1 basis-[45%] sm:order-none sm:max-w-[13rem] sm:basis-32" testId="filter-source" value={source.value} options={source.options} onChange={source.onChange}/>}
   <Choice hideLabel label="Show" className="order-1 min-w-0 flex-1 basis-[45%] sm:order-none sm:max-w-[10rem] sm:basis-28" testId="filter-state" value={show.value} options={show.options} onChange={show.onChange}/>
   <Button type="button" variant="outline" className="min-h-11 shrink-0 gap-2" aria-expanded={open} aria-controls={panelId} onClick={()=>setOpen(!open)} data-testid="button-conversation-filters">
    <SlidersHorizontal className="size-4" aria-hidden="true"/>Filters{count>0&&<span className="grid min-w-5 place-items-center rounded-full bg-primary px-1.5 text-xs text-primary-foreground"><span className="sr-only">, </span>{count}<span className="sr-only"> on</span></span>}</Button>
   {children}
  </div>
  {open&&<div id={panelId} role="group" aria-label="More filters" className="mt-2 grid gap-3 rounded-lg border bg-card p-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="conversation-filter-panel">
   <RecordPicker kind="contact" label="Contact" placeholder="Any contact" testId="filter-contact" value={value.contactId} onSelect={choice=>set({contactId:choice?.id})}/>
   <RecordPicker kind="company" label="Company" placeholder={value.company?`Name contains “${value.company}”`:'Any company'} testId="filter-company" value={value.companyId} onSelect={choice=>set({companyId:choice?.id,company:''})}/>
   <Choice label="Sender" testId="filter-sender" value={value.sender} options={senders} onChange={next=>set({sender:next as ConversationFilter['sender']})}/>
   <Choice label="Owner" testId="filter-owner" value={value.owner} options={owners} onChange={next=>set({owner:next as ConversationFilter['owner'],department:next==='team'&&value.department==='all'?'sales':value.department})}/>
   <Choice label="Team" testId="filter-team" value={value.department} options={teams} onChange={next=>set({department:next as ConversationFilter['department'],owner:next==='all'&&value.owner==='team'?'all':value.owner})}/>
   {salesMailbox&&<Choice label="Warm-up email" testId="filter-warmup" value={value.warmup?'show':'hide'} options={warmups} onChange={next=>set({warmup:next==='show'})}/>}
   <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-3">
    <Button type="button" variant="outline" className="min-h-11" disabled={!count} data-testid="button-clear-filters" onClick={()=>onChange({...emptyConversationFilter,source:value.source,mailbox:value.mailbox,filter:value.filter})}>Clear filters</Button>
    <p className="text-xs text-muted-foreground">Owner and team use the work saved in the CRM. Email with no linked contact has no owner here.</p>
   </div>
  </div>}
 </div>;
}
/** Everything the reader can open, as one source list. */
export function sourceOptions(allowed:{gmail:boolean;sales:boolean}):Record<string,string>{
 return {all:'All sources',crm:'All CRM channels',...inboxSourceLabels,...(allowed.gmail?{gmail:'Scott’s Gmail'}:{}),...(allowed.sales?{sales:'Sales mailbox'}:{})};
}
export const sourceValue=(value:ConversationFilter)=>value.source!=='all'?value.source:value.mailbox;
export function withSource(value:ConversationFilter,next:string):ConversationFilter{
 return ['all','crm','gmail','sales'].includes(next)?{...value,source:'all',mailbox:next as ConversationFilter['mailbox']}:{...value,source:next as ConversationFilter['source'],mailbox:'all'};
}
