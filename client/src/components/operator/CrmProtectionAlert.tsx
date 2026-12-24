import {useMutation,useQueryClient} from '@tanstack/react-query';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useAuth} from '@/hooks/use-auth';
import {apiRequest} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {formatBusinessDateTime} from '@shared/crm-format';
import {Button} from '@/components/ui/button';
interface Protection {state:string;changesPaused:boolean;jobsHeld:boolean;since:string|null;checkedAt:string|null;message:string|null;reason?:string|null;objects?:string[];}
/** Shows nothing while the database safety check passes. Reading keeps working when it does not. */
export function CrmProtectionAlert(){
 const {user}=useAuth(),cache=useQueryClient(),key=['/api/system/protection'];
 const query=useCrmQuery<Protection>({queryKey:key,staleTime:60_000,refetchInterval:120_000});
 const recheck=useMutation({mutationFn:async()=>(await apiRequest('POST','/api/system/protection/recheck')).json(),onSettled:()=>void cache.invalidateQueries({queryKey:key})});
 const value=query.data;
 if(!value?.message)return null;
 return <div role="alert" data-testid="crm-protection-alert" className="space-y-1.5 rounded-lg border border-destructive/50 bg-destructive/5 p-3 text-sm">
  <p className="font-semibold">{value.changesPaused?'CRM changes are paused':value.jobsHeld?'Background jobs are waiting for a restart':'New voicemail may be missing from the Inbox'}</p><p>{value.message}</p>
  {value.since&&<p className="text-muted-foreground">Since {formatBusinessDateTime(value.since)}</p>}
  {user?.role==='admin'&&<><details><summary className="min-h-11 cursor-pointer py-3 font-medium">Details for support</summary><p>{value.reason}</p>{!!value.objects?.length&&<p className="break-all font-mono text-xs">{value.objects.join(', ')}</p>}</details>
   <Button variant="outline" className="min-h-11" disabled={recheck.isPending} onClick={()=>recheck.mutate()} data-testid="button-recheck-protection">{recheck.isPending?'Checking…':'Check again'}</Button>
   {recheck.isError&&<p className="text-destructive">{getApiErrorMessage(recheck.error,'The check could not run. Changes stay paused.')}</p>}</>}
 </div>;
}
