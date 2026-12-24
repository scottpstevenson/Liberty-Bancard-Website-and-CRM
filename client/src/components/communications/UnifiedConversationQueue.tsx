import {MailboxReadStatus,type MailboxStatus} from './MailboxReadStatus';
import {ConversationFilterBar,sourceOptions,sourceValue,useConversationSourceFilters,withSource} from './ConversationSourceFilters';
import {emptyConversationFilter,mailboxIncluded,type ConversationFilter} from '@/lib/conversation-source-filter';
import { inboxSourceLabel } from '@/lib/inbox-source-labels';
import { useState } from 'react';
import { Link } from 'wouter';
import { useCrmInfiniteQuery } from '@/hooks/use-crm-infinite-query';
import { useAuth } from '@/hooks/use-auth';
import { apiRequest } from '@/lib/queryClient';
import { queueMailboxParams,decodeQueuePage,mergeQueuePages,queueReadState,type QueueMailbox,type QueuePage } from '@/lib/communication-queue';
import { SCOTT_GMAIL_ADDRESS } from '@shared/scott-gmail';
import { formatBusinessDateTime,formatAge,plural } from '@shared/crm-format';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { CrmDataState } from '@/components/crm/CrmPresentation';
import { cn } from '@/lib/utils';
const channelWords:Record<string,string>={email:'Email',sms:'SMS',ghl_chat:'Web chat',voicemail:'Voicemail',site:'Website chat'};
const mailboxWords:Record<QueueMailbox,string>={crm:'CRM',gmail:'Gmail',sales:'Sales'};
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
  const pages=feeds.filter(f=>!denied(f.query.error)).flatMap(f=>f.query.data?.pages??[]);
  const rows=mergeQueuePages(pages).filter(row=>filters.filter!=='unread'||row.unread===true);
  const hasMore=feeds.some(f=>f.query.hasNextPage);
  const statuses:MailboxStatus[]=feeds.flatMap(({id,label,query}):MailboxStatus[]=>{
    const page=query.data?.pages.at(-1),state=denied(query.error)?'You do not have access':query.isError?'Not available':query.isLoading?'Loading':'OK';
    if(id!=='crm'||query.isError||!page)return [{id,label,state,failed:query.isError,partial:false,lastSyncAt:page?.lastSyncAt??null}];
    return page.sources.map(source=>({id:source.source,label:inboxSourceLabel(source.source),failed:source.state==='unavailable'||source.state==='not_connected',partial:false,
      state:source.state==='unavailable'?'Not available':source.state==='not_connected'?'Not connected':'OK',loading:source.state==='loading'?{percent:source.percent}:null,
      lastSyncAt:source.lastSyncAt,newestMessageAt:source.newestMessageAt,local:source.source==='email_audit'||source.source==='live_chat'}));
  });
  const sourceFailed=statuses.some(s=>s.failed),historyLoading=statuses.some(s=>s.loading);
  const state=queueReadState({loading:feeds.some(f=>f.query.isLoading),failed:feeds.some(f=>f.query.isError),
    denied:feeds.length>0&&feeds.every(f=>denied(f.query.error)),count:rows.length,filtered:!!search||work.active,
    complete:!sourceFailed&&!historyLoading,hasMore});
  const showWarmup=salesAllowed&&wants('sales');
  return <section aria-label="Unified conversation queue" className="mx-auto w-full max-w-[100rem] space-y-2 px-3 py-3 md:px-6">
    <h2 className="sr-only">All conversations</h2>
    <ConversationFilterBar value={filters} onChange={work.apply} search={search} onSearch={setSearch} searchLabel="Search conversations" salesMailbox={showWarmup}
      source={{value:sourceValue(filters),options:sourceOptions({gmail:gmailAllowed,sales:salesAllowed}),onChange:next=>work.apply(withSource(filters,next))}}/>
    <MailboxReadStatus sources={statuses} onRetry={()=>{for(const feed of feeds)void feed.query.refetch();}}/>
    {!feeds.length?<CrmDataState state="no-match" message="You do not have access to this mailbox. Choose another source."/>
    :state!=='success'&&!(rows.length>0&&['stale','degraded'].includes(state))&&<CrmDataState state={state} onRetry={state==='unavailable'?()=>{for(const feed of feeds)void feed.query.refetch();}:undefined}
      message={state==='unavailable'?'Messages could not be loaded. Try again.':state==='empty'?'No messages yet.':state==='no-match'?'No messages match these filters.':state==='pending'?'No matches in the loaded messages. Load more to look further back.':state==='degraded'?(historyLoading?'No matches so far. Older messages are still loading.':'Some sources are not available, so this list may be missing messages.'):state==='loading'?'Loading messages…':undefined}/>}
    {state!=='denied'&&rows.length>0&&<ul className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card" aria-label="Authorized loaded messages">{rows.map(row=><li key={row.key}><article className={cn('relative grid min-h-12 gap-x-4 gap-y-0.5 px-3 py-2.5 hover:bg-muted/60 focus-within:bg-muted/60 md:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)_auto] md:items-baseline',row.unread===true&&'bg-primary/[0.03]')}>
      <div className="flex min-w-0 items-center gap-2 pr-20 md:pr-0">{row.unread===true&&<span className="size-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Unread. </span></span>}
        <Link href={row.href} className={cn('min-w-0 truncate text-sm after:absolute after:inset-0 focus-visible:outline-none after:rounded-sm focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:outline-primary',row.unread===true?'font-semibold':'font-medium')}>{row.sender}</Link></div>
      <div className="min-w-0"><p className="truncate text-sm">{row.subject&&<span className={cn(row.unread===true&&'font-semibold')}>{row.subject}</span>}{row.subject&&row.preview&&<span className="text-muted-foreground"> · </span>}<span className="text-muted-foreground">{row.preview||(row.subject?'':row.channel==='email'?'(No subject)':row.channel==='voicemail'?'Voicemail with no transcript':'No text')}</span></p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground"><Badge variant="outline" className="font-normal">{mailboxWords[row.mailbox]} · {channelWords[row.channel]??'Message'}</Badge>{row.company&&<span className="max-w-60 truncate">{row.company}</span>}
          {row.deal&&<Link className="relative z-10 underline underline-offset-2" href={'/dashboard/pipeline?id='+row.deal.id}>{row.deal.name}</Link>}{row.lastReply&&<span>Last reply {row.lastReply.direction==='inbound'?'from the customer':'from us'}, {formatAge(row.lastReply.at)} ago</span>}{row.visibility==='Restricted'&&<span>Private</span>}</p></div>
      <time className="absolute right-3 top-2.5 whitespace-nowrap text-xs text-muted-foreground md:static" dateTime={row.receivedAt??undefined} title={formatBusinessDateTime(row.receivedAt)}>{row.receivedAt?`${formatAge(row.receivedAt)} ago`:'Not recorded'}</time>
    </article></li>)}</ul>}
    <div className="flex flex-wrap items-center gap-2">{rows.length>0&&<p className="mr-auto text-xs text-muted-foreground" data-testid="queue-loaded-count">{plural(rows.length,'message')} loaded{hasMore?', newest first':''}</p>}
      {work.active&&rows.length===0&&state==='no-match'&&<Button variant="outline" className="min-h-11" onClick={()=>work.apply(emptyConversationFilter)}>Clear all filters</Button>}
      {feeds.filter(f=>f.query.hasNextPage).map(({id,label,query})=><Button key={id} variant="outline" className="min-h-11" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>{query.isFetchingNextPage?'Loading…':feeds.length>1?`Load more from ${label}`:'Load more'}</Button>)}</div>
  </section>;
}
