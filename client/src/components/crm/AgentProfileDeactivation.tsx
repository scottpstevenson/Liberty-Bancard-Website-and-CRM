import {useState} from 'react';import {Link} from 'wouter';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {Button} from '@/components/ui/button';
export function AgentProfileDeactivation({id,name,status,expectedUpdatedAt,onDone}:{id:number;name:string;status:string|null;expectedUpdatedAt:string|null;onDone?:()=>void}){
 const [review,setReview]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useOperationsScopeReset(()=>{setReview(false);setBusy(false);setError('')});
 async function deactivate(){setBusy(true);setError('');try{await apiRequest('PATCH',`/api/agents/${id}`,{status:'inactive',expectedUpdatedAt});await queryClient.invalidateQueries({queryKey:['/api/agents']});setReview(false);onDone?.()}catch{setError('Profile deactivation was not confirmed. Reload the profile and review before retrying.')}finally{setBusy(false)}}
 return <div className="space-y-2 rounded border p-3"><Button type="button" variant="outline" disabled={status==='inactive'||busy} onClick={()=>setReview(true)}>Deactivate rep profile</Button>{review&&<><p>Deactivate {name}? The rep profile and financial history stay retained. This does not deactivate a linked login.</p><Link className="underline" href="/dashboard/user-management">Review login deactivation and work handoff</Link><div className="flex gap-2"><Button type="button" variant="outline" disabled={busy} onClick={()=>setReview(false)}>Keep profile active</Button><Button type="button" variant="destructive" disabled={busy} onClick={()=>void deactivate()}>Confirm profile deactivation</Button></div></>}{error&&<p role="alert">{error}</p>}</div>;
}
