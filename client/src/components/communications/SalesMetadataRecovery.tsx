import {useRef} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {getApiErrorMessage} from '@/lib/ghlTruth';
export function SalesMetadataRecovery({accountId,version}:{accountId:string;version:number}){
 const commandId=useRef(crypto.randomUUID());
 const command=useMutation({mutationFn:async()=>(await apiRequest('POST','/api/communications/sales-recovery',{accountId,expectedVersion:version,commandId:commandId.current,confirm:'RECOVER ALL SALES METADATA'})).json(),onSuccess:async()=>{await queryClient.invalidateQueries({queryKey:['/api/communications/health']});await queryClient.invalidateQueries({queryKey:['/api/inbox/sales/status']});}});
 return <section aria-label="Sales full metadata recovery" className="space-y-2 rounded-md border p-3"><h4 className="text-sm font-semibold">Read older Sales mail again</h4><p className="text-xs text-muted-foreground">Lists every message in the Sales inbox and Junk folders again, 40 at a time. Messages in the mailbox do not change and nothing is sent.</p><Button variant="outline" className="min-h-11" disabled={command.isPending||command.isSuccess} onClick={()=>command.mutate()}>Read all Sales mail again</Button>
 {command.isSuccess&&<p role="status" className="text-sm">Requested. Reply tracking in the Sales inbox shows the progress.</p>}{command.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(command.error,'The request was not confirmed. Refresh and try again.')}</p>}</section>;
}
