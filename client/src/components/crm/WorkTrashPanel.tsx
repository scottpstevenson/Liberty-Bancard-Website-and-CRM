import { humanErrorMessage } from "@/lib/api-error";
import {formatBusinessDateTime} from '@shared/crm-format';
import {PermanentDelete} from "@/components/crm/PermanentDelete";
import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {apiRequest} from '@/lib/queryClient';
import {rememberOpener} from '@/lib/return-focus';
import {invalidateWorkFacts} from '@/hooks/use-work-commands';
import {toast} from '@/hooks/use-toast';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {TrashFilters,trashField} from './TrashFilters';
import {Dialog,DialogContent,DialogDescription,DialogFooter,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {NO_REASON,writtenReason} from '@shared/trash-note';
import type {WorkTrashIntent,WorkTrashPreview} from '@shared/work-trash';
type Item={id:number;authorityFence:number};
type Kind=WorkTrashIntent['kind'];
/** Captures the reviewed versions and UUID. A failed/uncertain reply keeps that intent for explicit retry. */
export function WorkTrashAction({kind,items,restore=false,onComplete,label}:{kind:Kind;items:()=>Item[];restore?:boolean;onComplete?:()=>void;label?:string}){
 const {user}=useAuth(),[open,setOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<WorkTrashPreview|null>(null),[done,setDone]=useState(false);
 const captured=useRef<WorkTrashIntent|null>(null),command=useRef<string|null>(null),generation=useRef(0),giveBackFocus=useRef<(event:Event)=>void>();
 const reset=()=>{generation.current++;setOpen(false);setBusy(false);setError('');setPreview(null);setDone(false);captured.current=null;command.current=null;};
 useOperationsScopeReset(reset);
 // Opening the dialog runs the check, so one button is all that is left to press.
 useEffect(()=>{if(open)void review()},[open]);
 if(!['admin','manager','agent'].includes(user?.role??''))return null;
 async function review(){const token=generation.current;setBusy(true);setError('');try{
  const chosen=items();if(!chosen.length||chosen.some(r=>!Number.isInteger(r.authorityFence)))throw new Error('These items changed. Refresh the page and choose them again.');
  const b:WorkTrashIntent={kind,operation:restore?'restore':'trash',items:chosen.map(r=>({id:r.id,expectedFence:r.authorityFence})),reason:NO_REASON,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion};
  const res=await apiRequest('POST','/api/work-trash/preview',b),result=await res.json();
  if(token!==generation.current)return;captured.current=b;command.current=crypto.randomUUID();setPreview(result);
 }catch(e){if(token===generation.current)setError(humanErrorMessage(e,'We could not check these items. Try again.'))}finally{if(token===generation.current)setBusy(false)}}
 async function confirm(){if(!captured.current||!preview||!command.current)return;const token=generation.current;setBusy(true);setError('');try{
  const response=await apiRequest('POST','/api/work-trash/confirm',{...captured.current,fingerprint:preview.fingerprint,commandId:command.current,confirmed:true});
  const receipt=await response.json();if(!Number.isInteger(receipt?.changed)||!Array.isArray(receipt?.items)||receipt.items.length!==captured.current.items.length)throw new Error('We could not confirm the result. Choose the button again to check. It will not run twice.');
  if(token!==generation.current)return;setDone(true);toast({title:captured.current!.operation==='restore'?'Restored':'Moved to Trash',description:captured.current!.operation==='restore'?undefined:'You can restore it from Trash.'});await invalidateWorkFacts();if(token===generation.current)reset();onComplete?.();
 }catch(e){if(token===generation.current)setError(humanErrorMessage(e,'We could not confirm the result. Choose the button again to check. It will not run twice.'))}finally{if(token===generation.current)setBusy(false)}}
 const noun=({task:'task',ticket:'ticket',rfi:'information request'} as const)[kind],count=preview?.results.length??0,name=count===1?preview!.results[0].label:null;
 const heading=restore?(count>1?`Restore ${count} ${noun}s?`:`Restore this ${noun}?`):count>1?`Delete ${count} ${noun}s?`:`Delete this ${noun}?`;
 return <><Button type="button" size="sm" variant="outline" className="min-h-11 lg:min-h-9" data-testid={'work-'+(restore?'restore':'trash')+'-'+kind} onClick={()=>{reset();giveBackFocus.current=rememberOpener();setOpen(true)}}>{label??(restore?'Restore':'Delete')}</Button><Dialog open={open} onOpenChange={v=>{if(!busy||!command.current){if(!v)reset()}}}><DialogContent onCloseAutoFocus={e=>giveBackFocus.current?.(e)} className="max-h-[85dvh] max-w-md overflow-y-auto" data-testid="work-trash-dialog"><DialogHeader><DialogTitle className="pr-8">{done?(restore?'Restored':'Moved to Trash'):heading}</DialogTitle>
 <DialogDescription>{name&&<strong className="block break-words font-medium text-foreground">{name}</strong>}{restore?'It goes back with the same status, owner and due date.':`${count>1?'They move':'It moves'} to Trash. You can restore ${count>1?'them':'it'} from there.`}</DialogDescription></DialogHeader>
 {done?<p role="status" className="sr-only" data-testid="work-trash-saved">{restore?'Restored':'Moved to Trash'}.</p>:<>
 {preview&&preview.blocked>0&&<ul role="alert" className="space-y-1 text-sm">{preview.results.filter(r=>r.reason).map(r=><li key={r.id}>{r.label}: {r.reason}</li>)}</ul>}
 {error&&<p role="alert" className="text-sm" data-testid="work-trash-error">{error}</p>}
 <DialogFooter className="gap-2"><Button variant="outline" className="min-h-11 lg:min-h-9" disabled={busy&&!!command.current} onClick={reset} data-testid="work-trash-cancel">Cancel</Button>
 {preview||!error?<Button className="min-h-11 lg:min-h-9" disabled={busy||!preview||preview.blocked>0} onClick={()=>void confirm()} variant={restore?'default':'destructive'} data-testid="work-trash-confirm">{!preview?'Checking…':busy?'Saving…':restore?'Restore':'Delete'}</Button>
  :<Button className="min-h-11 lg:min-h-9" disabled={busy} onClick={()=>void review()} data-testid="work-trash-retry">Try again</Button>}</DialogFooter></>}</DialogContent></Dialog></>;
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
 return <section className="space-y-4" aria-label="Deleted tasks, tickets and information requests" data-testid="work-trash-panel"><h2 className="font-semibold text-lg">Tasks, tickets and requests</h2><TrashFilters testId="work-trash-filters" count={Number(filter!=="all")} search={<label>Search<Input className="mt-1 min-h-11 font-normal" type="search" maxLength={200} value={search} onChange={e=>{setSearch(e.target.value);setPages([''])}}/></label>}><label className="text-sm font-medium">Type<select className={trashField} value={filter} onChange={e=>{setFilter(e.target.value);setPages([''])}}><option value="all">All work</option><option value="task">Tasks</option><option value="ticket">Tickets</option><option value="rfi">Information requests</option></select></label></TrashFilters>
 {q.isError?<p role="alert">We could not load Trash. <Button variant="outline" onClick={refresh}>Try again</Button></p>:q.isLoading?<p role="status">Loading Trash…</p>:<>{!q.data?.items.length&&<p className="py-6 text-muted-foreground">{search.trim()||filter!=='all'?'Nothing in Trash matches these filters.':'There are no deleted tasks, tickets or information requests.'}</p>}{!!q.data?.items.length&&<ul className="divide-y rounded-lg border bg-card">{q.data.items.map(row=><li className="flex flex-wrap items-center justify-between gap-3 p-4" key={row.kind+row.id} data-testid={'trashed-'+row.kind+'-'+row.id}><div className="min-w-0 break-words"><p className="text-sm text-muted-foreground">{({task:'Task',ticket:'Ticket',rfi:'Information request'} as Record<string,string>)[row.kind]}</p><h3 className="font-semibold">{row.label}</h3><p className="text-sm text-muted-foreground">Deleted {formatBusinessDateTime(row.trashedAt)} by {row.deletedBy}. {writtenReason(row.reason)&&row.reason+'. '}It was {row.status==='pending'?'open':row.status.replace(/_/g,' ')}.</p></div><div className="flex flex-wrap gap-2"><WorkTrashAction kind={row.kind} restore items={()=>[row]} onComplete={refresh}/><PermanentDelete kind={row.kind} id={row.id} onChanged={refresh}/></div></li>)}</ul>}{(pages.length>1||q.data?.next)&&<nav aria-label="Trash pages" className="flex items-center gap-3 pt-3"><Button variant="outline" disabled={pages.length===1} onClick={()=>setPages(p=>p.slice(0,-1))}>Previous</Button><span>Page {pages.length}</span><Button variant="outline" disabled={!q.data?.next} onClick={()=>q.data?.next&&setPages(p=>[...p,q.data!.next!])}>Next</Button></nav>}</>}
 </section>;
}
