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
 return <section aria-label="Native mailbox recovery" className="space-y-2 rounded-md border p-3"><h4 className="font-semibold text-sm">Read older Gmail again</h4>
  <p className="text-sm">{query.data?.readerState==='needs_resync'?'Gmail needs a new read.':'Gmail is up to date.'} {query.data?.scanned??0} messages read again so far.</p>
  <p className="text-xs text-muted-foreground">Use this when Gmail stops sharing recent changes. It reads a page at a time, including Spam and Trash. Messages in Gmail do not change and nothing is sent.</p>
  <Button variant="outline" className="min-h-11" disabled={query.data?.readerState!=='needs_resync'||recover.isPending} onClick={()=>recover.mutate()}>{recover.isPending?'Reading…':'Read the next page'}</Button>
  {query.data?.lastError&&<p className="text-xs">{query.data.lastError}</p>}
  {recover.isError&&<p role="alert" className="text-sm text-destructive">The read did not finish. Refresh, then continue.</p>}
 </section>;
}
