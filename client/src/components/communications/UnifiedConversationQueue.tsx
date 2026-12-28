import {MailboxReadStatus,type MailboxStatus} from './MailboxReadStatus';
import {ConversationFilterBar,sourceOptions,sourceValue,useConversationSourceFilters,withSource} from './ConversationSourceFilters';
import {emptyConversationFilter,mailboxIncluded,type ConversationFilter} from '@/lib/conversation-source-filter';
import { inboxSourceLabel } from '@/lib/inbox-source-labels';
import { useState } from 'react';
import { useCrmInfiniteQuery } from '@/hooks/use-crm-infinite-query';
import { useAuth } from '@/hooks/use-auth';
import { apiRequest,parseApiRequestError } from '@/lib/queryClient';
import { queueMailboxParams,decodeQueuePage,mergeQueuePages,queueReadState,type QueueMailbox,type QueuePage,type QueueRow } from '@/lib/communication-queue';
import { SCOTT_GMAIL_ADDRESS } from '@shared/scott-gmail';
import { plural } from '@shared/crm-format';
import { oneLinePerPerson,mailPreview,mailSender,mailSubject,inboxSubject } from '@/lib/mail-format';
import { MailList,MailTag,type MailRow } from './MailParts';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { CrmDataState } from '@/components/crm/CrmPresentation';
const channelWords:Record<string,string>={email:'Email',sms:'SMS',ghl_chat:'Web chat',voicemail:'Voicemail',site:'Website chat'};
/** Where a message came in, in one word. */
const placeWords=(row:QueueRow)=>row.mailbox==='gmail'?'Gmail':row.mailbox==='sales'?'Sales':channelWords[row.channel]??'Message';
function queueRow(row:QueueRow):MailRow{
  const sender=mailSender(row.sender),email=row.channel==='email';
  return {id:row.key,href:row.href,sender:row.mailbox==='crm'?row.sender:sender.name,org:row.company,at:row.receivedAt,unread:row.unread===true,automated:sender.automated,person:row.contactId?`contact:${row.contactId}`:null,
    subject:email?(row.mailbox==='crm'?inboxSubject(row.subject):mailSubject(row.subject)):row.subject||channelWords[row.channel]||'Message',
    preview:email?mailPreview(row.subject,row.preview,sender.automated):row.preview||(row.channel==='voicemail'?'No transcript was saved':''),
    tag:email||row.subject?<MailTag>{placeWords(row)}</MailTag>:null};
}
function useMailbox(mailbox:QueueMailbox,enabled:boolean,q:string,work:ConversationFilter){
  return useCrmInfiniteQuery<QueuePage>({
    queryKey:['communication-queue',mailbox,q,work],enabled,initialPageParam:null as string|null,
    queryFn:async({pageParam,signal})=>{
      const params=queueMailboxParams(mailbox,q,work.filter==='unread',work,pageParam?String(pageParam):null);
      const path=mailbox==='crm'?'/api/inbox/items':`/api/inbox/${mailbox==='gmail'?'scott-gmail':'sales'}`;
      return decodeQueuePage(mailbox,await(await apiRequest('GET',`${path}?${params}`,undefined,undefined,signal)).json());
    },getNextPageParam:page=>page.next??undefined,staleTime:30000,
  });
}
/** Projection only: selecting a native item reuses its existing authorized
 * reader/composer. Messages are never merged across accounts or thread IDs. */
export function UnifiedConversationQueue(){
  const {user}=useAuth();
  const work=useConversationSourceFilters();
  const [search,setSearch]=useState('');
  const salesAllowed=user?.role==='admin';
  const gmailAllowed=salesAllowed && user?.email?.toLowerCase()===SCOTT_GMAIL_ADDRESS;
  const {filters}=work,wants=(mailbox:QueueMailbox)=>mailboxIncluded(filters,mailbox);
  const crm=useMailbox('crm',wants('crm'),search,filters);
  const gmail=useMailbox('gmail',gmailAllowed&&wants('gmail'),search,filters);
  const sales=useMailbox('sales',salesAllowed&&wants('sales'),search,filters);
  const feeds=[{id:'crm' as const,label:'CRM channels',query:crm,allowed:true},
    {id:'gmail' as const,label:'Scott’s Gmail',query:gmail,allowed:gmailAllowed},
    {id:'sales' as const,label:'Sales mailbox',query:sales,allowed:salesAllowed}].filter(f=>f.allowed&&wants(f.id));
  // A denied read clears cached snippets immediately. Other failed reads may
  // retain the last successful page, explicitly marked stale below.
  const denied=(error:unknown)=>error instanceof Error && /^(401|403|404)\b/.test(error.message);
  // A mailbox nobody has connected is a setting, not a failure: trying again changes nothing.
  const off=(error:unknown)=>error instanceof Error && parseApiRequestError(error).code==='sales_mailbox_not_connected';
  const pages=feeds.filter(f=>!denied(f.query.error)).flatMap(f=>f.query.data?.pages??[]);
  const rows=mergeQueuePages(pages).filter(row=>filters.filter!=='unread'||row.unread===true);
  const people=oneLinePerPerson(rows.map(queueRow));
  const hasMore=feeds.some(f=>f.query.hasNextPage);
  const statuses:MailboxStatus[]=feeds.flatMap(({id,label,query}):MailboxStatus[]=>{
    const page=query.data?.pages.at(-1),state=off(query.error)?'Not connected':denied(query.error)?'You do not have access':query.isError?'Not available':query.isLoading?'Loading':'OK';
    if(id!=='crm'||query.isError||!page)return [{id,label,state,failed:query.isError&&!off(query.error),partial:false,lastSyncAt:page?.lastSyncAt??null}];
    return page.sources.map(source=>({id:source.source,label:inboxSourceLabel(source.source),failed:source.state==='unavailable'||source.state==='not_connected',partial:false,
      state:source.state==='unavailable'?'Not available':source.state==='not_connected'?'Not connected':'OK',loading:source.state==='loading'?{percent:source.percent}:null,
      lastSyncAt:source.lastSyncAt,newestMessageAt:source.newestMessageAt,local:source.source==='email_audit'||source.source==='live_chat'}));
  });
  const notConnected=feeds.length>0&&feeds.every(f=>off(f.query.error));
  const sourceFailed=statuses.some(s=>s.failed),historyLoading=statuses.some(s=>s.loading);
  const state=queueReadState({loading:feeds.some(f=>f.query.isLoading),failed:feeds.some(f=>f.query.isError&&!off(f.query.error)),
    denied:feeds.length>0&&feeds.every(f=>denied(f.query.error)),count:rows.length,filtered:!!search||work.active,
    complete:!sourceFailed&&!historyLoading,hasMore});
  const showWarmup=salesAllowed&&wants('sales');
  return <section aria-label="Unified conversation queue" className="crm-page space-y-2 !pt-2 pb-4">
    <h2 className="sr-only">All conversations</h2>
    <ConversationFilterBar value={filters} onChange={work.apply} search={search} onSearch={setSearch} searchLabel="Search conversations" salesMailbox={showWarmup}
      source={{value:sourceValue(filters),options:sourceOptions({gmail:gmailAllowed,sales:salesAllowed}),onChange:next=>work.apply(withSource(filters,next))}}>
      <Button variant="ghost" className="size-11 shrink-0 p-0 md:size-10" aria-label="Refresh messages" title="Refresh messages" disabled={feeds.some(f=>f.query.isFetching)} onClick={()=>{for(const feed of feeds)void feed.query.refetch();}}>
        <RefreshCw className={feeds.some(f=>f.query.isFetching)?'motion-safe:animate-spin':undefined} aria-hidden="true"/></Button>
    </ConversationFilterBar>
    <MailboxReadStatus sources={statuses} onRetry={()=>{for(const feed of feeds)void feed.query.refetch();}}/>
    {!feeds.length?<CrmDataState state="no-match" message="You do not have access to this mailbox. Choose another source."/>
    :notConnected?<CrmDataState state="empty" message="The Sales mailbox is not connected yet, so there is nothing to show from it. Choose another source to see the rest of your messages."/>
    :state!=='success'&&!(rows.length>0&&['stale','degraded'].includes(state))&&<CrmDataState state={state} onRetry={state==='unavailable'?()=>{for(const feed of feeds)void feed.query.refetch();}:undefined}
      message={state==='unavailable'?'Messages could not be loaded. Try again.':state==='empty'?'No messages yet.':state==='no-match'?'No messages match these filters.':state==='pending'?'No matches in the loaded messages. Load more to look further back.':state==='degraded'?(historyLoading?'No matches. Some older messages are not in the CRM yet, so this may not be everything.':'Some sources are not available, so this list may be missing messages.'):state==='loading'?'Loading messages…':undefined}/>}
    {state!=='denied'&&rows.length>0&&<div className="overflow-hidden border-y bg-card max-md:-mx-3 md:rounded-lg md:border-x"><MailList wide label="Messages" rows={people}/></div>}
    <div className="flex flex-wrap items-center gap-2">{rows.length>0&&<p className="mr-auto text-xs text-muted-foreground" data-testid="queue-loaded-count">{people.length<rows.length&&`${plural(people.length,'conversation')}, `}{plural(rows.length,'message')} loaded{hasMore?', newest first':''}</p>}
      {work.active&&rows.length===0&&state==='no-match'&&<Button variant="outline" className="min-h-11" onClick={()=>work.apply(emptyConversationFilter)}>Clear all filters</Button>}
      {feeds.filter(f=>f.query.hasNextPage).map(({id,label,query})=><Button key={id} variant="outline" className="min-h-11" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>{query.isFetchingNextPage?'Loading…':feeds.length>1?`Load more from ${label}`:'Load more'}</Button>)}</div>
  </section>;
}
