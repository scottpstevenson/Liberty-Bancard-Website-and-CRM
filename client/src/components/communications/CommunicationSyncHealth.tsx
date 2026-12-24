import {SalesMetadataRecovery} from './SalesMetadataRecovery';
import {NativeMailboxRecovery} from './NativeMailboxRecovery';
import {formatAge,formatBusinessDateTime,NOT_RECORDED,plural} from '@shared/crm-format';
import {safeProcessorError} from "@shared/processor-card-metadata";
import {CommunicationReviewActions} from "./CommunicationReviewActions";
import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useCrmQuery } from '@/hooks/use-crm-query';
import { apiRequest,queryClient } from '@/lib/queryClient';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { CrmDataState } from '@/components/crm/CrmPresentation';
import { getApiErrorMessage } from '@/lib/ghlTruth';
interface Account {source:string;accountId:string;direction:string;permissions:string[];state:string;cursorPresent:boolean;
  cursorExpiresAt:string|null;lastReadAt:string|null;lastWriteAt:string|null;lastError:string|null;
  pending:number;oldestPendingAt?:string|null;failed:number;deadLetters:number;excluded:number;repairs:number;version:number;}
interface Review {id:string;kind:string;record_key:string;reason:string;state:string;version:number;}
const key=['/api/communications/health'];
const sources:Record<string,string>={gmail:'Gmail',sales:'Sales mailbox',ghl:'HighLevel',site_chat:'Website chat',sfp:'Sales campaigns',form:'Website forms',call:'Phone calls'};
/** Saved by the CRM the moment they happen, so there is no reading schedule to fall behind. */
const pushed=new Set(['form','site_chat']);
const states:Record<string,string>={active:'On',paused:'Paused',needs_resync:'Needs a new sync',failed:'Failed'};
const words=(value:string)=>{const text=value.replaceAll('_',' ');return text?text[0].toUpperCase()+text.slice(1):'';};
const when=(value:string|null|undefined)=>value?`${formatAge(value)} ago (${formatBusinessDateTime(value)})`:NOT_RECORDED;
/** Beyond this a source counts as late. The figure is shown so staff can judge for themselves. */
export const SYNC_LATE_MINUTES=60;
export function syncDelay(account:Pick<Account,'source'|'direction'|'state'|'lastReadAt'|'lastWriteAt'|'pending'|'oldestPendingAt'>,now=Date.now()):{late:boolean;lines:string[]}{
  const lines:string[]=[],old=(at:string|null|undefined)=>!!at&&now-Date.parse(at)>SYNC_LATE_MINUTES*60_000;
  const last=account.direction==='write'?account.lastWriteAt:account.lastReadAt;
  const read=account.state!=='paused'&&!pushed.has(account.source);
  if(read&&!last)lines.push(account.direction==='write'?'Nothing has been saved yet.':'New messages have never been read.');
  else if(read&&old(last))lines.push(`${account.direction==='write'?'Nothing has been saved':'New messages have not been read'} for ${formatAge(last,new Date(now))}.`);
  if(account.pending>0&&old(account.oldestPendingAt))lines.push(`${plural(account.pending,'message')} still to be copied into the CRM. The oldest has waited ${formatAge(account.oldestPendingAt!,new Date(now))}.`);
  return {late:lines.length>0,lines};
}
function AccountRepairs({account}:{account:Account}){
  const [reason,setReason]=useState('');
  const [request,setRequest]=useState<{payload:string;id:string}|null>(null);
  const query=useCrmQuery<{items:Review[];limit:number}>({
    queryKey:['/api/communications/reviews',account.source,account.accountId],
    queryFn:async({signal})=>(await apiRequest('GET','/api/communications/reviews?'+new URLSearchParams({source:account.source,accountId:account.accountId}),undefined,undefined,signal)).json(),
  });
  const projections=useCrmQuery<{items:Array<{id:string;provider_event_id:string;provider_message_id:string;native_thread_id:string|null;kind:string;state:string;attempts:number;last_error:string|null}>;limit:number}>({
    queryKey:['/api/communications/projections',account.source,account.accountId],
    queryFn:async({signal})=>(await apiRequest('GET','/api/communications/projections?'+new URLSearchParams({source:account.source,accountId:account.accountId}),undefined,undefined,signal)).json(),
  });
  const command=useMutation({
    mutationFn:async(input:{operation:string;targetId?:string;targetVersion?:number})=>{
      const payload={...input,source:account.source,accountId:account.accountId,expectedVersion:account.version,reason:reason.trim()};
      const serialized=JSON.stringify(payload),id=request?.payload===serialized?request.id:crypto.randomUUID();
      setRequest({payload:serialized,id});
      return (await apiRequest('POST','/api/communications/recovery',{...payload,commandId:id})).json();
    },onSuccess:async()=>{await Promise.all([queryClient.invalidateQueries({queryKey:key}),query.refetch(),projections.refetch()]);},
  });
  return <div className="space-y-3 border-t pt-3">{account.source==='sales'&&<SalesMetadataRecovery accountId={account.accountId} version={account.version}/>}
    {account.source==='gmail'&&<NativeMailboxRecovery accountId={account.accountId}/>}<CommunicationReviewActions source={account.source} accountId={account.accountId} version={account.version}/>
    <label className="block text-sm">Reason for this change<Input className="mt-1 min-h-11" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
    <Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:account.state==='paused'?'resume_local_projection':'pause'})}>
      {account.state==='paused'?'Resume copying messages':'Pause copying messages'}
    </Button>
    <p className="text-xs text-muted-foreground">This only changes how saved messages are copied into the CRM. It does not send anything or change the mailbox.</p>
    {command.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(command.error,'The change was not saved. Refresh and try again.')}</p>}
    {command.isSuccess&&<p role="status" className="text-sm">Saved. Nothing was sent.</p>}
    <h4 className="text-sm font-semibold">Messages that did not copy</h4>
    {projections.isLoading?<CrmDataState state="loading"/>:projections.isError?<CrmDataState state="unavailable" onRetry={()=>void projections.refetch()}/>:<ul className="divide-y">{projections.data?.items.map(item=><li key={item.id} className="space-y-1 py-2 text-sm">
      <p>{words(item.kind)} · {words(item.state)} · {plural(item.attempts,'failed try','failed tries')}</p>
      {item.last_error&&<p className="text-xs text-destructive">{safeProcessorError(item.last_error)}</p>}
      {['failed','dead_letter'].includes(item.state)&&<Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:'retry_projection',targetId:item.id})}>Try again</Button>}
    </li>)}</ul>}
    <h4 className="text-sm font-semibold">Items to review</h4>
    {query.isLoading?<CrmDataState state="loading"/>:query.isError?<CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>:!query.data?.items.length?<CrmDataState state="empty" message="Nothing to review."/>:
      <ul className="divide-y">{query.data.items.map(item=><li key={item.id} className="space-y-2 py-3 text-sm">
        <p><Badge variant="outline">{words(item.kind)}</Badge> {words(item.reason)}</p>
        <p className="text-xs text-muted-foreground">{words(item.state)}</p>
        <Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:item.state==='archived'?'restore_review':'archive_review',targetId:item.id,targetVersion:item.version})}>{item.state==='archived'?'Restore':'Archive'}</Button>
      </li>)}</ul>}
    {query.data&&query.data.items.length===query.data.limit&&<p className="text-xs text-muted-foreground">Showing the first {query.data.limit}. More appear as you finish these.</p>}
  </div>;
}
/** Mount in Settings → Integrations; existing app/router ownership stays with
 * the coordinator. Native account permissions remain admin-only. */
export function CommunicationSyncHealth(){
  const query=useCrmQuery<{accounts:Account[];asOf:string}>({queryKey:key});
  if(query.isLoading)return <CrmDataState state="loading" message="Loading sync status…"/>;
  if(query.isError)return <CrmDataState state="unavailable" message="Sync status could not be loaded." onRetry={()=>void query.refetch()}/>;
  const accounts=query.data?.accounts??[],late=accounts.filter(account=>syncDelay(account).late),name=(account:Account)=>sources[account.source]??words(account.source);
  return <section className="space-y-4" aria-label="Communication integration health">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">Message sync</h2>
      <Button variant="outline" className="min-h-11" disabled={query.isFetching} onClick={()=>void query.refetch()} data-testid="refresh-communication-health">Refresh sync status</Button></div>
    {!!accounts.length&&<p role="status" className="text-sm" data-testid="sync-late-summary">{late.length?`${plural(late.length,'account')} running late: ${late.map(name).join(', ')}.`:`Nothing is late.`}</p>}
    {!accounts.length&&<CrmDataState state="empty" message="No message accounts are connected yet."/>}
    {accounts.map(account=>{const delay=syncDelay(account);return <article key={JSON.stringify([account.source,account.accountId])} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="min-w-0 break-words font-semibold" title={account.accountId}>{sources[account.source]??words(account.source)}{account.accountId.includes("@")&&` · ${account.accountId}`}</h3><Badge variant="outline">{states[account.state]??words(account.state)}</Badge>
        {account.direction==='read'&&!pushed.has(account.source)&&<span role="status" data-testid="mailbox-checkpoint-status">
          <Badge variant={account.lastError?'destructive':'outline'}>{account.lastError?'Read needs attention':account.lastReadAt?'Last read succeeded':'Never read'}</Badge>
        </span>}{delay.late&&<Badge variant="destructive">{account.lastReadAt||account.lastWriteAt?'Late':'Not started'}</Badge>}</div>
      {delay.late&&<ul className="text-sm text-destructive" data-testid="sync-delay">{delay.lines.map(line=><li key={line}>{line}</li>)}</ul>}
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-muted-foreground">Last read</dt><dd>{pushed.has(account.source)?'Saved as it happens':when(account.lastReadAt)}</dd></div>
        <div><dt className="text-muted-foreground">Last change saved</dt><dd>{when(account.lastWriteAt)}</dd></div>
        <div><dt className="text-muted-foreground">Waiting to copy</dt><dd>{account.pending?`${account.pending}${account.oldestPendingAt?`, oldest ${formatAge(account.oldestPendingAt)}`:''}`:'None'}</dd></div>
        <div><dt className="text-muted-foreground">Did not copy</dt><dd>{account.failed+account.deadLetters||'None'}</dd></div>
        <div><dt className="text-muted-foreground">Items to review</dt><dd>{account.repairs||'None'}</dd></div>
        <div><dt className="text-muted-foreground">Connection renews</dt><dd>{account.cursorExpiresAt?formatBusinessDateTime(account.cursorExpiresAt):'—'}</dd></div>
      </dl>
      {account.lastError&&<p role="alert" className="text-sm text-destructive">Last error: {safeProcessorError(account.lastError)}</p>}
      <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Fix or pause this account</summary><AccountRepairs account={account}/></details>
    </article>;})}
  </section>;
}
