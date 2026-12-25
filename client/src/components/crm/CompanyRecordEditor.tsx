import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {toast} from '@/hooks/use-toast';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {readSaveProblem,type SaveProblem} from '@/lib/record-save-error';
import {Button} from '@/components/ui/button';
import {Input} from '@/components/ui/input';
import {Label} from '@/components/ui/label';
import {Textarea} from '@/components/ui/textarea';
import {FieldConflictChoice,RecordEditDrawer,SaveProblemNotice} from './RecordEditDrawer';
const labels={legalName:'Legal business name',dba:'DBA',vertical:'Industry',volumeRange:'Monthly volume',currentProvider:'Current processor',website:'Website',address:'Address',notes:'Notes'};
type Key=keyof typeof labels;const keys=Object.keys(labels) as Key[];
type Fields={[K in Key]:string|null};
export type EditableCompany=Fields&{id:number;editVersion:number;localState?:string};
const form=(company:EditableCompany)=>Object.fromEntries(keys.map(key=>[key,company[key]??''])) as Record<Key,string>;
export function CompanyRecordEditor({company}:{company:EditableCompany}){
 const [open,setOpen]=useState(false),[draft,setDraft]=useState(()=>form(company)),[base,setBase]=useState(()=>form(company)),[version,setVersion]=useState(company.editVersion);
 const [problem,setProblem]=useState<SaveProblem|null>(null),[conflicts,setConflicts]=useState<Array<{key:string;label:string;mine:string;saved:string}>>([]),[choices,setChoices]=useState<Record<string,'mine'|'saved'>>({}),[status,setStatus]=useState('');
 const edited=keys.filter(key=>draft[key]!==base[key]),named=!!draft.legalName.trim(),away=company.localState==='archived'||company.localState==='trashed';
 const start=()=>{setDraft(form(company));setBase(form(company));setVersion(company.editVersion);setProblem(null);setConflicts([]);setChoices({});setOpen(true)};
 const send=async(fields:Partial<Record<Key,string>>,expectedVersion:number)=>{await apiRequest('PUT',`/api/companies/${company.id}`,{...fields,expectedVersion})};
 const save=useMutation({mutationFn:async()=>{
   // Send only what was edited, so nobody else's change to another field is written over.
   const fields=Object.fromEntries(edited.filter(key=>choices[key]!=='saved').map(key=>[key,draft[key]])) as Partial<Record<Key,string>>;
   if(!Object.keys(fields).length)return true;
   try{await send(fields,version);return true}catch(error){
    if(readSaveProblem(error).status!==409)throw error;
    const latest=await(await apiRequest('GET',`/api/companies/${company.id}`)).json() as EditableCompany;
    if(latest.editVersion===version)throw error;
    const now=form(latest),moved=(Object.keys(fields) as Key[]).filter(key=>now[key]!==base[key]&&now[key]!==draft[key]);
    if(moved.length){setBase(current=>({...current,...Object.fromEntries(moved.map(key=>[key,now[key]]))}));setVersion(latest.editVersion);setChoices({});setConflicts(moved.map(key=>({key,label:labels[key],mine:draft[key],saved:now[key]})));return false}
    // Another part of the record moved on; the fields being edited did not.
    await send(fields,latest.editVersion);return true;
   }},
  onSuccess:saved=>{if(!saved)return;setStatus('Company details saved.');setOpen(false);toast({title:'Company details saved'});void queryClient.invalidateQueries({predicate:q=>/^\/api\/(companies|records\/companies)/.test(String(q.queryKey[0]))})},
  onError:error=>setProblem(readSaveProblem(error,'company'))});
 return <><span role="status" aria-live="polite" className="sr-only" data-testid="company-save-status">{status}</span><Button variant="outline" data-testid="edit-company-details" className="min-h-11" disabled={away} title={away?'Restore this company before editing it':undefined} onClick={start}>Edit details</Button>
  <RecordEditDrawer open={open} onOpenChange={setOpen} wide title="Edit company details" dirty={edited.length>0} saving={save.isPending} submitLabel="Save" submitDisabled={!edited.length||!named||conflicts.some(item=>!choices[item.key])} submitTestId="save-company-details" cancelTestId="cancel-company-details" onSubmit={()=>{setProblem(null);save.mutate()}}>
   <FieldConflictChoice conflicts={conflicts} choices={choices} onChoose={(key,choice)=>setChoices(current=>({...current,[key]:choice}))}/>
   <SaveProblemNotice problem={problem}/>
   <div className="grid gap-4 sm:grid-cols-2">{keys.map(key=>{const id=`company-edit-${key}`,shared={id,value:draft[key],disabled:save.isPending,onChange:(event:{target:{value:string}})=>setDraft(current=>({...current,[key]:event.target.value}))};
    return <div key={key} className={['legalName','address','notes'].includes(key)?'space-y-1.5 sm:col-span-2':'space-y-1.5'}><Label htmlFor={id}>{labels[key]}{key==='legalName'&&<span aria-hidden="true" className="text-destructive"> *</span>}</Label>
     {key==='notes'?<Textarea {...shared} rows={4} maxLength={4000}/>:<Input {...shared} maxLength={key==='address'?500:250} required={key==='legalName'} aria-invalid={key==='legalName'&&!named} aria-describedby={key==='legalName'&&!named?'company-name-required':undefined}/>}
     {key==='legalName'&&!named&&<p id="company-name-required" role="alert" className="text-sm text-destructive">Legal business name is required.</p>}</div>})}</div>
  </RecordEditDrawer></>;
}
