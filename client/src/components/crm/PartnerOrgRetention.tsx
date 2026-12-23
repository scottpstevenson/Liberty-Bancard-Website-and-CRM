import {useRef,useState} from 'react';
import {useOperationsRequest,useOperationsScopeReset} from '@/hooks/use-operations-request';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Textarea} from '@/components/ui/textarea';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
type Impact={name:string;fingerprint:string;before:string;after:string;blocked:boolean;reason:string|null;policy:string;dependencies:Array<{kind:string;id:number;label:string;status:string}>};
export function PartnerOrgRetention({id,name,archived}:{id:number;name:string;archived:boolean}){
 const api=useOperationsRequest(),[open,setOpen]=useState(false),[reason,setReason]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),command=useRef(crypto.randomUUID());
 const action=archived?'restore':'archive',path=`/api/partner-orgs/${id}`;
 const read=useCrmQuery<Impact>({queryKey:[path+'/retention-preview?action='+action],enabled:open,staleTime:0,refetchOnMount:'always'});
 useOperationsScopeReset(()=>{setOpen(false);setReason('');setError('');setBusy(false)});
 async function confirm(){if(!read.data||busy)return;setBusy(true);setError('');try{await api(archived?'POST':'DELETE',path+(archived?'/restore':''),{action,reason,fingerprint:read.data.fingerprint,commandId:command.current,confirmed:true});setOpen(false);setReason('');command.current=crypto.randomUUID();await queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('/api/partner-org')})}catch{setError('Change was not confirmed. Your reason is retained. Review the latest impact before retrying.')}finally{setBusy(false)}}
 return <><Button variant="outline" size="sm" onClick={()=>setOpen(true)}>{archived?'Restore organization':'Archive organization'}</Button><Dialog open={open} onOpenChange={v=>{if(!busy)setOpen(v)}}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{archived?'Restore':'Archive'} {name}</DialogTitle><DialogDescription>Local and reversible. Linked records and provider originals are retained.</DialogDescription></DialogHeader>{read.isError?<div role="alert">Impact unavailable. <Button onClick={()=>void read.refetch()}>Retry impact</Button></div>:!read.data?<p role="status">Loading organization impact…</p>:<><p>{read.data.policy}</p><p>{read.data.name}: {read.data.before} → {read.data.after}</p>{read.data.reason&&<p role="alert">{read.data.reason}</p>}<ul>{read.data.dependencies.map(d=><li key={d.kind+':'+d.id}>{d.label} · {d.kind.replaceAll('_',' ')} #{d.id} · {d.status} · Retained</li>)}</ul><label>Review reason<Textarea minLength={10} maxLength={2000} value={reason} onChange={e=>{setReason(e.target.value);command.current=crypto.randomUUID()}}/></label><Button disabled={busy||read.data.blocked||reason.trim().length<10} onClick={()=>void confirm()}>Confirm {action}</Button></>}{error&&<p role="alert">{error}</p>}<Button variant="outline" disabled={busy} onClick={()=>setOpen(false)}>Cancel</Button></DialogContent></Dialog></>;
}
