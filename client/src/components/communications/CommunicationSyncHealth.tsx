import {SalesMetadataRecovery} from './SalesMetadataRecovery';
import {NativeMailboxRecovery} from './NativeMailboxRecovery';
import {IntegrationCardEvidence} from "@/components/crm/IntegrationCardEvidence";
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
  pending:number;failed:number;deadLetters:number;excluded:number;repairs:number;version:number;}
interface Review {id:string;kind:string;record_key:string;reason:string;state:string;version:number;}
const key=['/api/communications/health'];
const time=(value:string|null)=>value?new Date(value).toLocaleString():'Not observed';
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
    <label className="block text-sm">Reason for local recovery<Input className="mt-1 min-h-11" value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label>
    <Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:account.state==='paused'?'resume_local_projection':'pause'})}>
      {account.state==='paused'?'Resume local projections':'Pause local projections'}
    </Button>
    <p className="text-xs text-muted-foreground">These controls change local projections and review state. Provider readers, record sync, campaign releases and sending keep their separate controls.</p>
    {command.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(command.error,'Recovery could not be saved. Refresh this account and retry.')}</p>}
    {command.isSuccess&&<p role="status" className="text-sm">Local command recorded. No provider effects.</p>}
    <h4 className="text-sm font-semibold">Retained receipt & replay preview</h4>
    {projections.isLoading?<CrmDataState state="loading"/>:projections.isError?<CrmDataState state="unavailable" onRetry={()=>void projections.refetch()}/>:<ul className="divide-y">{projections.data?.items.map(item=><li key={item.id} className="space-y-1 py-2 text-sm">
      <p>{item.kind} · {item.state} · {item.attempts} failed attempts</p><p className="break-all font-mono text-xs">Message {item.provider_message_id} · thread {item.native_thread_id??'not recorded'}</p>
      {item.last_error&&<p className="text-xs text-destructive">{item.last_error}</p>}
      {['failed','dead_letter'].includes(item.state)&&<Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:'retry_projection',targetId:item.id})}>Retry this local projection</Button>}
    </li>)}</ul>}
    <h4 className="text-sm font-semibold">Identity, field conflict & uncertain-send reviews</h4>
    {query.isLoading?<CrmDataState state="loading"/>:query.isError?<CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>:!query.data?.items.length?<CrmDataState state="empty" message="No local review items for this account."/>:
      <ul className="divide-y">{query.data.items.map(item=><li key={item.id} className="space-y-2 py-3 text-sm">
        <p><Badge variant="outline">{item.kind}</Badge> {item.reason}</p><p className="break-all font-mono text-xs">{item.record_key}</p>
        <p className="text-xs text-muted-foreground">{item.state} · version {item.version}</p>
        <Button variant="outline" className="min-h-11" disabled={reason.trim().length<3||command.isPending} onClick={()=>command.mutate({operation:item.state==='archived'?'restore_review':'archive_review',targetId:item.id,targetVersion:item.version})}>{item.state==='archived'?'Restore review':'Archive locally'}</Button>
      </li>)}</ul>}
    {query.data&&query.data.items.length===query.data.limit&&<p className="text-xs text-muted-foreground">Showing the first {query.data.limit} reviews. This is a bounded worklist.</p>}
  </div>;
}
/** Mount in Settings → Integrations; existing app/router ownership stays with
 * the coordinator. Native account permissions remain admin-only. */
export function CommunicationSyncHealth(){
  const query=useCrmQuery<{accounts:Account[];asOf:string}>({queryKey:key});
  if(query.isLoading)return <CrmDataState state="loading" message="Reading integration health…"/>;
  if(query.isError)return <CrmDataState state="unavailable" message="Integration health could not be read." onRetry={()=>void query.refetch()}/>;
  return <section className="space-y-4" aria-label="Communication integration health">
    <div><h2 className="text-lg font-semibold">Communication sync & recovery</h2>
      <Button variant="outline" className="my-2 min-h-11" disabled={query.isFetching} onClick={()=>void query.refetch()} data-testid="refresh-communication-health">Refresh sync status</Button><p className="text-sm text-muted-foreground">Observed {time(query.data?.asOf??null)}. Local projection state is separate from provider connectivity and sending.</p></div>
    {!query.data?.accounts.length&&<CrmDataState state="empty" message="No accounts have been registered with the local recovery store. Existing native provider readers are unchanged."/>}
    {query.data?.accounts.map(account=><article key={JSON.stringify([account.source,account.accountId])} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{account.source} · {account.accountId}</h3><Badge variant="outline">Local {account.state}</Badge><Badge variant="outline">{account.direction}</Badge>
        {account.direction==='read'&&<span role="status" data-testid="mailbox-checkpoint-status">
          <Badge variant={account.lastError?'destructive':'outline'}>{account.lastError?'Read needs attention':account.lastReadAt?'Last read succeeded':'No successful read recorded'}</Badge>
        </span>}</div>
      <IntegrationCardEvidence kind={account.source} observedAt={query.data?.asOf} lastSuccess={[account.lastReadAt,account.lastWriteAt].filter((v):v is string=>!!v).sort().at(-1)} lastError={account.lastError}/>
      <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
        <div><dt className="text-muted-foreground">Permissions observed</dt><dd>{account.permissions.join(', ')||'Not recorded'}</dd></div>
        <div><dt className="text-muted-foreground">Checkpoint / expiry</dt><dd>{account.cursorPresent?'Present':'Not recorded'} / {time(account.cursorExpiresAt)}</dd></div>
        <div><dt className="text-muted-foreground">Last successful read</dt><dd>{time(account.lastReadAt)}</dd></div>
        <div><dt className="text-muted-foreground">Last successful write</dt><dd>{time(account.lastWriteAt)}</dd></div>
        <div><dt className="text-muted-foreground">Local effects</dt><dd>{account.pending} pending · {account.failed} failed · {account.deadLetters} dead letters</dd></div>
        <div><dt className="text-muted-foreground">Excluded / review</dt><dd>{account.excluded} excluded · {account.repairs} open reviews</dd></div>
      </dl>
      {account.lastError&&<p role="alert" className="text-sm text-destructive">Last error: {safeProcessorError(account.lastError)}</p>}
      <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Review local recovery</summary><AccountRepairs account={account}/></details>
    </article>)}
  </section>;
}
