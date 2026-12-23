import {ConversationSourceFilters,useConversationSourceFilters} from './ConversationSourceFilters';
import {conversationFilterParams,type ConversationFilter} from '@/lib/conversation-source-filter';
import { useState } from 'react';
import { Link } from 'wouter';
import { useCrmInfiniteQuery } from '@/hooks/use-crm-infinite-query';
import { useAuth } from '@/hooks/use-auth';
import { apiRequest } from '@/lib/queryClient';
import { decodeQueuePage,mergeQueuePages,queueReadState,type QueueMailbox,type QueuePage } from '@/lib/communication-queue';
import { SCOTT_GMAIL_ADDRESS } from '@shared/scott-gmail';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CrmDataState } from '@/components/crm/CrmPresentation';
function useMailbox(mailbox:QueueMailbox,enabled:boolean,q:string,work?:ConversationFilter,unread=false){
  return useCrmInfiniteQuery<QueuePage>({
    queryKey:['communication-queue',mailbox,q,work,unread],enabled,initialPageParam:null as string|null,
    queryFn:async({pageParam,signal})=>{
      const params=new URLSearchParams();
      const path=mailbox==='crm'?'/api/inbox/items':`/api/inbox/${mailbox==='gmail'?'scott-gmail':'sales'}`;
      if(mailbox==='crm'){params.set('limit','60');params.set('channel','all');params.set('filter',unread?'unread':'all');if(q)params.set('q',q);if(work)for(const [key,value] of conversationFilterParams(work))params.set(key,value);if(pageParam)params.set('cursor',String(pageParam));}
      else {params.set(mailbox==='gmail'?'q':'search',q);if(pageParam)params.set(mailbox==='gmail'?'page':'before',String(pageParam));}
      return decodeQueuePage(mailbox,await(await apiRequest('GET',`${path}?${params}`,undefined,undefined,signal)).json());
    },getNextPageParam:page=>page.next??undefined,staleTime:30000,
  });
}
/** Projection only: selecting a native item reuses its existing authorized
 * reader/composer. Messages are never merged across accounts or thread IDs. */
export function UnifiedConversationQueue(){
  const {user}=useAuth();
  const work=useConversationSourceFilters();
  const [mailboxChoice,setMailbox]=useState<'all'|QueueMailbox>('all');
  const mailbox=work.active?'crm':mailboxChoice;
  const [input,setInput]=useState(''),[search,setSearch]=useState('');
  const [unread,setUnread]=useState(false);
  const salesAllowed=user?.role==='admin';
  const gmailAllowed=salesAllowed && user?.email?.toLowerCase()===SCOTT_GMAIL_ADDRESS;
  const crm=useMailbox('crm',mailbox==='all'||mailbox==='crm',search,work.filters,unread);
  const gmail=useMailbox('gmail',gmailAllowed&&(mailbox==='all'||mailbox==='gmail'),search);
  const sales=useMailbox('sales',salesAllowed&&(mailbox==='all'||mailbox==='sales'),search);
  const feeds=[{id:'crm',label:'CRM channels',query:crm,allowed:true},
    {id:'gmail',label:SCOTT_GMAIL_ADDRESS,query:gmail,allowed:gmailAllowed},
    {id:'sales',label:'Sales mailbox',query:sales,allowed:salesAllowed}].filter(f=>f.allowed&&(mailbox==='all'||mailbox===f.id));
  // A denied read clears cached snippets immediately. Other failed reads may
  // retain the last successful page, explicitly marked stale below.
  const denied=(error:unknown)=>error instanceof Error && /^(401|403|404)\b/.test(error.message);
  const pages=feeds.filter(f=>!denied(f.query.error)).flatMap(f=>f.query.data?.pages??[]);
  const rows=mergeQueuePages(pages).filter(row=>!unread||row.unread===true);
  const incomplete=pages.some(page=>!page.complete);
  const state=queueReadState({loading:feeds.some(f=>f.query.isLoading),failed:feeds.some(f=>f.query.isError),
    denied:feeds.length>0&&feeds.every(f=>denied(f.query.error)),count:rows.length,filtered:!!search||unread||work.active,
    complete:!incomplete,hasMore:feeds.some(f=>f.query.hasNextPage)});
  return <section aria-label="Unified conversation queue" className="space-y-2 px-3 py-2 md:px-6 md:py-4">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <div className="mr-auto flex items-center gap-2 md:block"><h2 className="text-lg font-semibold">Conversation queue</h2>
        <p className="text-sm text-muted-foreground">{rows.length} loaded</p></div>
      <label className="text-sm"><span className="sr-only md:not-sr-only">Mailbox</span><select aria-label="Queue mailbox" className="md:ml-2 min-h-11 rounded-md border bg-background px-2 max-w-[52vw]" value={mailbox} onChange={e=>{if(e.target.value!=="crm")work.reset();setMailbox(e.target.value as typeof mailbox);}}>
        <option value="all">All mailboxes</option><option value="crm">CRM channels</option>
        {gmailAllowed&&<option value="gmail">Scott’s Gmail</option>}{salesAllowed&&<option value="sales">Sales mailbox</option>}
      </select></label>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" checked={unread} onChange={e=>setUnread(e.target.checked)}/>Unread only</label>
    </div>
    <ConversationSourceFilters value={work.filters} onApply={value=>{setMailbox("crm");work.apply(value);}} onReset={work.reset}/>
    <form className="flex gap-2" onSubmit={e=>{e.preventDefault();setSearch(input.trim());}}>
      <Input aria-label="Search conversation queue" className="min-h-11" value={input} maxLength={160} onChange={e=>setInput(e.target.value)} placeholder="Search conversations"/>
      <Button className="min-h-11" type="submit">Search</Button>
    </form>
    <div className="text-xs text-muted-foreground">
    <p className="py-2 font-medium text-foreground">Mailbox status · {feeds.filter(f=>f.query.isError).length} failed · {feeds.filter(f=>!f.query.isError&&f.query.data?.pages.at(-1)?.complete===false).length} partial</p>
    <p className="mb-2">Search covers retained CRM messages before pagination, Gmail’s mailbox search, and Sales sender/subject search. Load further pages for additional results.</p>
    <div className="flex flex-wrap gap-2" aria-label="Source read status">{feeds.map(({id,label,query})=><div key={id} className="rounded-md border px-3 py-2 text-xs">
      <strong>{label}</strong> · {denied(query.error)?'Access unavailable':query.isError?'Read failed':query.isLoading?'Loading':query.data?.pages.at(-1)?.complete===false?'Partial':'Read successful'}
      <span className="block text-muted-foreground">Source last sync: {query.data?.pages[0]?.lastSyncAt?new Date(query.data.pages[0].lastSyncAt).toLocaleString():'Not observed'}</span>
      {<Button variant="outline" size="sm" className="mt-2 min-h-11" onClick={()=>void query.refetch()}>Retry {label}</Button>}
    </div>)}</div>
    </div>
    {state!=='success'&&<CrmDataState state={state} message={state==='unavailable'?'The mailbox read failed. Open mailbox status to retry to check for messages.':state==='empty'?'No messages in these successfully read mailboxes.':state==='no-match'?'No messages match these filters.':state==='pending'?'No matches in loaded pages. More source pages are available.':state==='degraded'?'Some sources are incomplete. This is a partial worklist.':state==='stale'?'Some mailboxes could not refresh. Results may be incomplete.':undefined}/>}
    {state!=='denied'&&<div className="min-w-0 divide-y rounded-md border" aria-label="Authorized loaded messages">{rows.map(row=><article key={row.key} className="block min-h-12 p-3 hover:bg-muted"><Link href={row.href} className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      <div className="flex flex-wrap items-center gap-2"><span className="font-medium break-all">{row.sender}</span><Badge variant="outline">{row.mailbox} · {row.channel}</Badge>
        <Badge variant="outline">{row.visibility}</Badge>{row.unread===true&&<Badge>Unread</Badge>}<time className="ml-auto text-xs text-muted-foreground">{row.receivedAt?new Date(row.receivedAt).toLocaleString():'Time unavailable'}</time></div>
      <p className="break-words text-sm">{row.subject||'(No subject)'}{row.company?` · ${row.company}`:''}</p>
      <p className="truncate text-xs text-muted-foreground">{row.preview}</p>
    </Link><div className="mt-1 flex flex-wrap gap-3 text-xs text-muted-foreground">{row.deal&&<Link className="underline" href={'/dashboard/pipeline?dealId='+row.deal.id}>Deal: {row.deal.name}</Link>}<span>Last reply: {row.lastReply?`${row.lastReply.direction==='inbound'?'Customer':'Staff'} · ${new Date(row.lastReply.at).toLocaleString()}`:'Not observed'}</span></div></article>)}</div>}
    <div className="flex flex-wrap gap-2">{feeds.filter(f=>f.query.hasNextPage).map(({id,label,query})=><Button key={id} variant="outline" className="min-h-11" disabled={query.isFetchingNextPage} onClick={()=>void query.fetchNextPage()}>{query.isFetchingNextPage?'Loading…':`Load more · ${label}`}</Button>)}</div>
  </section>;
}
