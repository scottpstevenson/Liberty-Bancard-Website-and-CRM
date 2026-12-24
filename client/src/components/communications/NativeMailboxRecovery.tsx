import {useMutation} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {CrmDataState} from '@/components/crm/CrmPresentation';
export function NativeMailboxRecovery({accountId}:{accountId:string}){
 const query=useCrmQuery<{readerState:string;state:string;version:number;scanned:number;lastError:string|null}>({queryKey:['/api/communications/gmail-recovery',accountId],queryFn:async({signal})=>(await apiRequest('GET','/api/communications/gmail-recovery?'+new URLSearchParams({accountId}),undefined,undefined,signal)).json()});
 const recover=useMutation({mutationFn:async()=>{if(!query.data||query.isError)throw Error('Refresh mailbox recovery first');return(await apiRequest('POST','/api/communications/gmail-recovery',{accountId,expectedVersion:query.data.version})).json();},onSettled:async()=>{await query.refetch();await queryClient.invalidateQueries({queryKey:['/api/communications/health']});}});
 if(query.isLoading)return <CrmDataState state="loading"/>;
 if(query.isError)return <CrmDataState state="unavailable" onRetry={()=>void query.refetch()}/>;
 return <section aria-label="Native mailbox recovery" className="space-y-2 rounded-md border p-3"><h4 className="font-semibold text-sm">Native mailbox metadata recovery</h4>
  <p className="text-sm">Reader: {query.data?.readerState??'Not observed'} · Recovery: {query.data?.state} · {query.data?.scanned??0} metadata records scanned</p>
  <p className="text-xs text-muted-foreground">Recover an expired history cursor in bounded pages, including Spam and Trash. Message bodies and mailbox flags stay unchanged. Sending remains held until incremental history catches up and ordinary release checks pass.</p>
  <Button variant="outline" className="min-h-11" disabled={query.data?.readerState!=='needs_resync'||recover.isPending} onClick={()=>recover.mutate()}>{recover.isPending?'Recovering metadata…':'Recover next metadata page'}</Button>
  {query.data?.lastError&&<p className="text-xs">{query.data.lastError}</p>}
  {recover.isError&&<p role="alert" className="text-sm text-destructive">Recovery did not finish. Refresh the status, then resume the retained page.</p>}
 </section>;
}
