import {useEffect,useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {Dialog,DialogContent,DialogHeader,DialogTitle,DialogDescription} from '@/components/ui/dialog';
import {Label} from '@/components/ui/label';
import {Input} from '@/components/ui/input';
import {Textarea} from '@/components/ui/textarea';
const labels={legalName:'Legal business name',dba:'DBA',vertical:'Industry',address:'Address',website:'Website',volumeRange:'Stated volume range',currentProvider:'Current processor',notes:'Relationship notes'};
type Fields={ [K in keyof typeof labels]:string|null };
export type EditableCompany=Fields&{id:number;editVersion:number;localState?:string};
const form=(company:EditableCompany)=>Object.fromEntries(Object.keys(labels).map(k=>[k,company[k as keyof Fields]??''])) as Record<keyof Fields,string>;
export function CompanyRecordEditor({company}:{company:EditableCompany}){
 const opener=useRef<HTMLButtonElement>(null);
 const [open,setOpen]=useState(false),[draft,setDraft]=useState(()=>form(company)),[baseline,setBaseline]=useState(()=>form(company)),[version,setVersion]=useState(company.editVersion),[latest,setLatest]=useState<EditableCompany|null>(null),[problem,setProblem]=useState(''),[status,setStatus]=useState('');
 const dirty=JSON.stringify(draft)!==JSON.stringify(baseline);
 useEffect(()=>{if(!open||!dirty)return;const before=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue='';};window.addEventListener('beforeunload',before);return()=>window.removeEventListener('beforeunload',before);},[open,dirty]);
 const close=()=>{if(dirty&&!window.confirm('Discard unsaved company edits?'))return;setOpen(false);setProblem('');setLatest(null);};
 const save=useMutation({mutationFn:async()=>{const res=await apiRequest('PUT',`/api/companies/${company.id}`,{...draft,expectedVersion:version});return res.json();},
  onSuccess:()=>{setStatus('Company details saved.');setOpen(false);setLatest(null);setProblem('');void queryClient.invalidateQueries({queryKey:[`/api/companies/${company.id}`]});void queryClient.invalidateQueries({queryKey:['/api/records/companies']});},
  onError:async(e:Error)=>{setProblem('Company details could not be saved. Your draft is retained; review the latest saved version before retrying.');try{const res=await apiRequest('GET',`/api/companies/${company.id}`);const current=await res.json();if(current.editVersion!==version)setLatest(current);}catch{/* Retain draft; never turn a failed current read into an empty record. */}}});
 return <><span role="status" aria-live="polite" data-testid="company-save-status">{status}</span><Button ref={opener} data-testid="edit-company-details" variant="outline" disabled={company.localState==='archived'} title={company.localState==='archived'?'Restore the local company master before editing details':undefined} onClick={()=>{setDraft(form(company));setBaseline(form(company));setVersion(company.editVersion);setProblem('');setLatest(null);setOpen(true);}}>Edit details</Button>
 <Dialog open={open} onOpenChange={value=>value?setOpen(true):close()}><DialogContent onCloseAutoFocus={event=>{event.preventDefault();opener.current?.focus()}} className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"><DialogHeader><DialogTitle>Edit company details</DialogTitle><DialogDescription>Changes apply to this relationship workspace. Review the saved version before reapplying concurrent edits.</DialogDescription></DialogHeader>
 <form onSubmit={e=>{e.preventDefault();if(dirty&&!latest)save.mutate();}} className="space-y-4">
 <fieldset disabled={save.isPending} className="grid gap-4 sm:grid-cols-2"><legend className="font-medium mb-3">Identity and relationship properties</legend>
 {(Object.keys(labels) as (keyof Fields)[]).map(key=><div key={key} className={key==='notes'?'sm:col-span-2':''}><Label htmlFor={`company-edit-${key}`}>{labels[key]}</Label>{key==='notes'?<Textarea id={`company-edit-${key}`} value={draft[key]} maxLength={4000} onChange={e=>setDraft(v=>({...v,[key]:e.target.value}))}/>:<Input id={`company-edit-${key}`} value={draft[key]} aria-invalid={key==='legalName'&&!draft.legalName.trim()} aria-describedby={key==='legalName'&&!draft.legalName.trim()?'company-name-required':undefined} required={key==='legalName'} maxLength={key==='address'?500:250} onChange={e=>setDraft(v=>({...v,[key]:e.target.value}))}/>}</div>)}
 </fieldset>
 {!draft.legalName.trim()&&<p id="company-name-required" role="alert" className="text-sm text-destructive">Legal business name is required.</p>}
 {save.isPending&&<p role="status" aria-live="polite">Saving company details…</p>}
 {problem&&<p role="alert" className="text-sm text-destructive">{problem}</p>}
 {latest&&<section className="rounded border border-amber-500 p-3 space-y-3"><h3 className="font-semibold">Review concurrent changes</h3><p className="text-sm">Your draft is retained. Compare changed fields before explicitly reapplying it.</p><dl className="text-sm space-y-2">{(Object.keys(labels) as (keyof Fields)[]).filter(key=>(latest[key]??'')!==baseline[key]||draft[key]!==baseline[key]).map(key=><div key={key}><dt className="font-medium">{labels[key]}</dt><dd>Saved: {latest[key]||'Empty'}</dd><dd>Your draft: {draft[key]||'Empty'}</dd></div>)}</dl><Button type="button" variant="outline" onClick={()=>{setDraft(Object.fromEntries((Object.keys(labels) as (keyof Fields)[]).map(key=>[key,draft[key]!==baseline[key]?draft[key]:(latest[key]??'')])) as Record<keyof Fields,string>);setVersion(latest.editVersion);setBaseline(form(latest));setLatest(null);setProblem('Your changed fields were reapplied. Unedited fields use the current saved values. Review, then save.');}}>Reapply my draft to this version</Button><Button type="button" variant="ghost" onClick={()=>{setDraft(form(latest));setBaseline(form(latest));setVersion(latest.editVersion);setLatest(null);setProblem('');}}>Use saved details</Button></section>}
 <div className="flex gap-2 justify-end"><Button data-testid="cancel-company-details" type="button" variant="outline" disabled={save.isPending} onClick={close}>Cancel</Button><Button data-testid="save-company-details" type="submit" disabled={!dirty||save.isPending||!!latest||!draft.legalName.trim()}>{save.isPending?'Saving…':'Save changes'}</Button></div>
 </form></DialogContent></Dialog></>;
}
