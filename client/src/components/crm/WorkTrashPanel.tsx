import { humanErrorMessage } from "@/lib/api-error";
import {formatBusinessDateTime} from '@shared/crm-format';
import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {invalidateWorkFacts} from '@/hooks/use-work-commands';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import type {WorkTrashIntent,WorkTrashPreview} from '@shared/work-trash';
type Item={id:number;authorityFence:number};
type Kind=WorkTrashIntent['kind'];
/** Captures the reviewed versions and UUID. A failed/uncertain reply keeps that intent for explicit retry. */
export function WorkTrashAction({kind,items,restore=false,onComplete,label}:{kind:Kind;items:()=>Item[];restore?:boolean;onComplete?:()=>void;label?:string}){
 const {user}=useAuth(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[reason,setReason]=useState(''),[preview,setPreview]=useState<WorkTrashPreview|null>(null),[done,setDone]=useState(false);
 const captured=useRef<WorkTrashIntent|null>(null),command=useRef<string|null>(null),generation=useRef(0);
 const reset=()=>{generation.current++;setOpen(false);setBusy(false);setError('');setReason('');setPreview(null);setDone(false);captured.current=null;command.current=null;};
 useOperationsScopeReset(reset);
 if(!['admin','manager','agent'].includes(user?.role??''))return null;
 async function review(){const token=generation.current;setBusy(true);setError('');try{
  const chosen=items();if(!chosen.length||chosen.some(r=>!Number.isInteger(r.authorityFence)))throw new Error('These items changed. Refresh the page and choose them again.');
  const b:WorkTrashIntent={kind,operation:restore?'restore':'trash',items:chosen.map(r=>({id:r.id,expectedFence:r.authorityFence})),reason,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion};
  const res=await apiRequest('POST','/api/work-trash/preview',b),result=await res.json();
  if(token!==generation.current)return;captured.current=b;command.current=crypto.randomUUID();setPreview(result);
 }catch(e){if(token===generation.current)setError(humanErrorMessage(e,'We could not check these items. Try again.'))}finally{if(token===generation.current)setBusy(false)}}
 async function confirm(){if(!captured.current||!preview||!command.current)return;const token=generation.current;setBusy(true);setError('');try{
  const response=await apiRequest('POST','/api/work-trash/confirm',{...captured.current,fingerprint:preview.fingerprint,commandId:command.current,confirmed:true});
  const receipt=await response.json();if(!Number.isInteger(receipt?.changed)||!Array.isArray(receipt?.items)||receipt.items.length!==captured.current.items.length)throw new Error('We could not confirm the result. Choose the button again to check. It will not run twice.');
  if(token!==generation.current)return;setDone(true);await invalidateWorkFacts();onComplete?.();
 }catch(e){if(token===generation.current)setError(humanErrorMessage(e,'We could not confirm the result. Choose the button again to check. It will not run twice.'))}finally{if(token===generation.current)setBusy(false)}}
 return <><Button type="button" size="sm" variant="outline" data-testid={'work-'+(restore?'restore':'trash')+'-'+kind} onClick={()=>{reset();setOpen(true)}}>{label??(restore?'Restore':'Delete to Trash')}</Button><Dialog open={open} onOpenChange={v=>{if(!busy){if(!v)reset();else setOpen(true)}}}><DialogContent className="max-h-[85dvh] overflow-y-auto" data-testid="work-trash-dialog"><DialogHeader><DialogTitle className="pr-8">{restore?'Restore from Trash':'Move to Trash'}{preview?.results.length===1?' · '+preview.results[0].label:''}</DialogTitle></DialogHeader>
 <p className="text-sm">{restore?'It goes back with the same status, owner, due date and links.':'It leaves the active lists. Its status, owner, due date and links are kept so it can be restored.'} Linked records and other systems are not changed.</p>
 {done?<p role="status" data-testid="work-trash-saved">{restore?'Restored':'Moved to Trash'}.</p>:<>{!preview?<><label>Reason<Input value={reason} onChange={e=>setReason(e.target.value)} maxLength={500} data-testid="work-trash-reason"/></label><Button disabled={busy||reason.trim().length<3} onClick={()=>void review()} data-testid="work-trash-review">Continue</Button></>:<><p>{preview.eligible} ready{preview.blocked>0&&`, ${preview.blocked} cannot be ${restore?'restored':'moved'}`}</p><ul>{preview.results.map(r=><li key={r.id}>{r.label}: {r.reason||'Ready'}</li>)}</ul><Button disabled={busy||preview.blocked>0} onClick={()=>void confirm()} variant={restore?'default':'destructive'} data-testid="work-trash-confirm">{busy?'Saving…':restore?'Restore':'Move to Trash'}</Button><Button variant="outline" disabled={busy} onClick={()=>{setPreview(null);captured.current=null;command.current=null;setError('')}}>Back</Button></>}</>}
 {error&&<p role="alert" data-testid="work-trash-error">{error}</p>}</DialogContent></Dialog></>;
}
type Trashed=Item&{kind:Kind;label:string;status:string;trashedAt:string;reason:string;deletedBy:string};
/** Coordinator mounts this no-prop panel beside Local Archive. No purge capability exists. */
export function WorkTrashPanel(){
 const {user}=useAuth(),allowed=['admin','manager','agent'].includes(user?.role??''),[filter,setFilter]=useState('all'),[pages,setPages]=useState<string[]>(['']);
 const [search,setSearch]=useState("");
 const params=new URLSearchParams({limit:'50'});if(search.trim())params.set('q',search.trim());if(filter!=='all')params.set('kind',filter);if(pages.at(-1))params.set('after',pages.at(-1)!);
 const q=useCrmQuery<{items:Trashed[];next:string|null}>({queryKey:['/api/work-trash?'+params],enabled:allowed,staleTime:0});
 useOperationsScopeReset(()=>{setFilter('all');setPages([''])});
 if(!allowed)return null;
 const refresh=()=>{void q.refetch()};
 return <section className="space-y-4" aria-label="Local Work Trash" data-testid="work-trash-panel"><h2 className="font-semibold text-lg">Work Trash</h2><p>Items stay here until an administrator removes them. Restoring keeps the status each one had.</p><label className="block">Search deleted work<Input type="search" maxLength={200} value={search} onChange={e=>{setSearch(e.target.value);setPages([''])}}/></label><div className="flex flex-wrap items-center gap-3"><label className="flex items-center gap-2">Type <select className="min-h-11 rounded-md border bg-background px-3 text-base md:text-sm" value={filter} onChange={e=>{setFilter(e.target.value);setPages([''])}}><option value="all">All work</option><option value="task">Tasks</option><option value="ticket">Tickets</option><option value="rfi">RFIs</option></select></label><Button variant="outline" onClick={refresh}>Refresh Trash</Button></div>
 {q.isError?<p role="alert">We could not load Trash. Refresh to try again.</p>:q.isLoading?<p role="status">Loading Trash…</p>:<>{!q.data?.items.length&&<p>{search.trim()||filter!=='all'?'Nothing in Trash matches these filters.':'There are no deleted tasks, tickets or RFIs.'}</p>}<ul className="space-y-3">{q.data?.items.map(row=><li className="rounded border p-3 space-y-2" key={row.kind+row.id} data-testid={'trashed-'+row.kind+'-'+row.id}><p>{({task:'Task',ticket:'Ticket',rfi:'RFI'} as Record<string,string>)[row.kind]}: {row.label}. Status when deleted: {row.status.replace(/_/g,' ')}</p><p>{row.reason} · {row.deletedBy} · {formatBusinessDateTime(row.trashedAt)}</p><WorkTrashAction kind={row.kind} restore items={()=>[row]} onComplete={refresh}/><PermanentDelete kind={row.kind} id={row.id} onChanged={refresh}/></li>)}</ul><nav aria-label="Trash pages" className="flex items-center gap-3 pt-3"><Button variant="outline" disabled={pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>Previous</Button><span>Page {pages.length}</span><Button variant="outline" disabled={!q.data?.next} onClick={()=>q.data?.next&&setPages(p=>[...p,q.data!.next!])}>Next</Button></nav></>}
 </section>;
}
