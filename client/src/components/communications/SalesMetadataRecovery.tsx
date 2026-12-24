import {useRef} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {getApiErrorMessage} from '@/lib/ghlTruth';
export function SalesMetadataRecovery({accountId,version}:{accountId:string;version:number}){
 const commandId=useRef(crypto.randomUUID());
 const command=useMutation({mutationFn:async()=>(await apiRequest('POST','/api/communications/sales-recovery',{accountId,expectedVersion:version,commandId:commandId.current,confirm:'RECOVER ALL SALES METADATA'})).json(),onSuccess:async()=>{await queryClient.invalidateQueries({queryKey:['/api/communications/health']});await queryClient.invalidateQueries({queryKey:['/api/inbox/sales/status']});}});
 return <section aria-label="Sales full metadata recovery" className="space-y-2 rounded-md border p-3"><h4 className="text-sm font-semibold">Sales historical metadata recovery</h4><p className="text-xs text-muted-foreground">Request a full metadata scan of the configured Sales inbox and Junk folders. The read-only reader retains receipts in pages of 40 and reports catching up until complete. This does not authorize sending or change mailbox messages.</p><Button variant="outline" className="min-h-11" disabled={command.isPending||command.isSuccess} onClick={()=>command.mutate()}>Request full Sales metadata recovery</Button>
 {command.isSuccess&&<p role="status" className="text-sm">Recovery request retained. Check native reply tracking for progress.</p>}{command.isError&&<p role="alert" className="text-sm text-destructive">{getApiErrorMessage(command.error,'Recovery request could not be confirmed. Refresh and retry the retained command.')}</p>}</section>;
}
