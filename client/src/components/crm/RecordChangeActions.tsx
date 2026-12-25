import {useEffect,useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';
import {toast} from '@/hooks/use-toast';
import {useCrmActorIdentity} from '@/hooks/use-crm-query';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {readSaveProblem} from '@/lib/record-save-error';
import {codeText,linkedRecordName,readableCode} from '@/lib/record-text';
import {recordChangeFields,type RecordChangeKind} from '@shared/record-change-fields';
import {Button} from '@/components/ui/button';
import {NO_REASON} from '@shared/trash-note';
import {BulkRecordImpactReview} from './BulkRecordImpactReview';
import {RecordEditDrawer} from './RecordEditDrawer';
import {RecordFieldPatch,patchIncomplete,type PatchFields} from './RecordFieldPatch';
type Preview={fingerprint:string;matched:number;eligible:number;blocked:number;results:Array<{id:number;label:string;eligible:boolean;reason:string|null;before:Record<string,string|null>;after:Record<string,string>;dependencyDetails?:Array<{kind:string;id:number|string;label:string;status:string;blocking:boolean}>}>};
export type MasterAction='trash'|'restore'|'archive'|'activate';
const nouns:Record<RecordChangeKind,[string,string]>={company:['company','companies'],location:['location','locations'],contact:['contact','contacts'],deal:['opportunity','opportunities'],task:['task','tasks'],ticket:['ticket','tickets'],document:['document','documents'],campaign:['campaign','campaigns'],sequence:['sequence','sequences']};
const hints:Partial<Record<RecordChangeKind,string>>={
 location:'This changes the address only. Business matching keeps its own review.',
 deal:'Stage and owner are changed from the opportunity itself.',
 document:'The original file is kept. Restoring a file returns it to pending review.',
 campaign:'Only an unsent draft can change here, and its approval is cleared.',
 sequence:'Pause a sequence before you change it. Restoring one leaves it paused.',
};
const master:Record<MasterAction,{state:string;verb:string;button:string;title:(noun:string)=>string;explain:string}>={
 archive:{state:'archived',verb:'be archived',button:'Archive',title:noun=>`Archive ${noun}`,explain:'It leaves the working lists. Contacts, deals, files and history stay, and you can restore it at any time.'},
 trash:{state:'trashed',verb:'move to Trash',button:'Delete to Trash',title:noun=>`Delete ${noun} to Trash`,explain:'It moves to Trash and stays there until an administrator removes it. Contacts, deals, files and history stay, and you can restore it.'},
 restore:{state:'restore',verb:'be restored',button:'Restore from Trash',title:noun=>`Restore ${noun} from Trash`,explain:'It returns to where it was before Trash. No paused work restarts.'},
 activate:{state:'active',verb:'be restored',button:'Restore',title:noun=>`Restore ${noun}`,explain:'It returns to the working lists. No paused work restarts.'},
};
const nounFor=(kind:RecordChangeKind,count:number)=>nouns[kind][count===1?0:1];
/** One record is named, not counted: "Company archived". */
const noun1=(kind:RecordChangeKind)=>readableCode(nouns[kind][0]);
const management=(role?:string|null)=>role==='admin'||role==='manager';
export const canChangeRecords=(kind:RecordChangeKind,role?:string|null)=>management(role)||['contact','deal','task','ticket'].includes(kind);

/** Change one or more records: choose fields, read exactly what will change, then save. Nothing is written before the last step. */
export function RecordChangeDrawer({kind,ids,open,onOpenChange,masterAction,onChanged}:{kind:RecordChangeKind;ids:number[];open:boolean;onOpenChange:(open:boolean)=>void;masterAction?:MasterAction;onChanged?:()=>void}){
 const {user}=useAuth(),[patch,setPatch]=useState<Record<string,string>>({}),[preview,setPreview]=useState<Preview|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[owners,setOwners]=useState(false);
 const command=useRef(crypto.randomUUID()),generation=useRef(0),selection=JSON.stringify([kind,[...ids].sort((a,b)=>a-b),masterAction]);
 const clear=()=>{generation.current++;setPreview(null);setPatch({});setError('');setBusy(false);setOwners(false);command.current=crypto.randomUUID()};
 useEffect(clear,[selection,open]);
 // Close only when the signed-in account changes. The shared reset also runs on mount, which would shut a drawer that mounts open.
 const identity=useCrmActorIdentity(),opened=useRef(identity);
 useEffect(()=>{if(opened.current===identity)return;opened.current=identity;clear();onOpenChange(false)},[identity]);
 const {retention:_retention,...fields}=recordChangeFields[kind] as PatchFields;
 const step=masterAction?master[masterAction]:null,noun=nounFor(kind,ids.length),many=ids.length===1?noun:`${ids.length} ${noun}`;
 const governed=['contact','deal','task','ticket'].includes(kind)&&management(user?.role);
 // Archive, Trash and Restore can all be undone, so they are checked as soon as the drawer opens and need one confirmation.
 useEffect(()=>{if(open&&masterAction)void run(false)},[open,masterAction,selection]);
 if(governed&&!masterAction&&(owners||ids.length>1))return <BulkRecordImpactReview kind={kind as 'contact'|'deal'|'task'|'ticket'} ids={ids} open={open} onOpenChange={onOpenChange} onChanged={onChanged}/>;
 const edit=(next:()=>void)=>{next();setPreview(null);setError('');command.current=crypto.randomUUID()};
 async function run(confirm:boolean){
  if(!user||busy)return;const version=generation.current;setBusy(true);setError('');
  try{
   const result=await(await apiRequest('POST',`/api/records/local-changes/${confirm?'confirm':'preview'}`,{kind,ids,patch:step?{retention:step.state}:patch,...(step?{reason:NO_REASON}:{}),expectedActorId:user.id,expectedAccountVersion:user.accountVersion,...(confirm?{fingerprint:preview!.fingerprint,commandId:command.current,confirmed:true}:{})})).json();
   if(version!==generation.current)return;
   if(!confirm){setPreview(result);command.current=crypto.randomUUID();return}
   toast({title:`${result.changed===1?noun1(kind):`${result.changed} ${nounFor(kind,result.changed)}`} ${masterAction==='trash'?'moved to Trash':masterAction==='archive'?'archived':masterAction?'restored':'saved'}`});
   onOpenChange(false);onChanged?.();
   await queryClient.invalidateQueries({predicate:q=>/^\/api\/(contacts|deals|tasks|tickets|records|companies|merchant-documents|documents|home|search)/.test(String(q.queryKey[0]))});
  }catch(e){if(version===generation.current)setError(readSaveProblem(e,nouns[kind][0]).message)}finally{if(version===generation.current)setBusy(false)}
 }
 const ready=step?true:!patchIncomplete(fields,patch);
 return <RecordEditDrawer open={open} onOpenChange={onOpenChange} title={step?step.title(many):`Edit ${many}`} description={step?.explain??hints[kind]} testId="record-change-drawer"
  dirty={Object.keys(patch).length>0} saving={busy} savingLabel={preview?undefined:'Checking…'} cancelTestId="cancel-record-change" submitTestId="confirm-record-change"
  onSubmit={()=>void run(!!preview)} submitLabel={step&&!preview?'Check again':!preview?'Review':step?step.button:`Save ${many}`} submitDisabled={!ready||!!preview?.blocked}
  extraActions={preview&&!step&&<Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={()=>edit(()=>{})}>Back</Button>}>
  {error&&<p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{error}</p>}
  {!preview&&!step&&<RecordFieldPatch id="local-change-field" fields={fields} patch={patch} disabled={busy} onChange={next=>edit(()=>setPatch(next))}/>}
  {!preview&&!step&&governed&&<Button type="button" variant="outline" className="min-h-11" onClick={()=>setOwners(true)}>{kind==='contact'?'Change owner or remove a company link':'Change owner'}</Button>}
  {preview&&<><p className="text-sm font-medium">{preview.blocked&&preview.matched===1?`This ${noun} cannot ${step?step.verb:'change'} yet.`:preview.blocked?`${preview.blocked} of ${preview.matched} cannot change, so nothing will be saved.`:step?`Checked. Nothing is stopping ${ids.length===1?'this':'these'}.`:`${preview.eligible} ${nounFor(kind,preview.eligible)} will change.`}</p>
   <ul className="divide-y text-sm">{preview.results.map(row=><li key={row.id} className="space-y-1 py-3"><p className="break-words font-medium">{row.label}</p>
    {row.reason?<p role="alert">{row.reason}</p>:!step&&Object.keys(row.after).map(key=><p key={key} className="break-words"><span className="text-muted-foreground">{fields[key]?.label??key}: </span>{row.before[key]||'Empty'} → {row.after[key]||'Empty'}</p>)}
    <LinkedRecords rows={row.dependencyDetails}/></li>)}</ul></>}
 </RecordEditDrawer>;
}
const linkedKinds:Record<string,string>={opportunities:'deal',deals:'deal',tasks:'task',tickets:'ticket',contacts:'contact',documents:'file',rfis:'information request',applications:'application',enrollments:'email or text series'};
/** Work that stops an archive first, then everything that simply stays. */
function LinkedRecords({rows}:{rows?:Array<{kind:string;id:number|string;label:string;status:string;blocking:boolean}>}){
 if(!rows?.length)return null;
 const line=(row:typeof rows[number])=><li key={row.kind+row.id} className="break-words py-1">{linkedRecordName(row.label)} <span className="text-muted-foreground">({linkedKinds[row.kind]??readableCode(row.kind).toLowerCase()}, {codeText(row.status).toLowerCase()})</span></li>;
 const blocking=rows.filter(row=>row.blocking),kept=rows.filter(row=>!row.blocking);
 return <>{blocking.length>0&&<div><p className="font-medium">Finish or cancel these first</p><ul>{blocking.map(line)}</ul></div>}
  {kept.length>0&&<details><summary className="flex min-h-11 cursor-pointer items-center">Linked records that stay ({kept.length})</summary><ul>{kept.map(line)}</ul></details>}</>;
}
/** Buttons that open the drawer. A row menu can use RecordChangeDrawer directly. */
export function RecordChangeActions({kind,ids,onChanged,allowFilterSelection=false,masterAction,label}:{kind:RecordChangeKind;ids:number[];allowFilterSelection?:boolean;masterAction?:MasterAction;onChanged?:()=>void;label?:string}){
 const {user}=useAuth(),[action,setAction]=useState<MasterAction|'edit'|null>(null);
 useEffect(()=>setAction(null),[JSON.stringify([kind,ids,masterAction])]);
 const manage=management(user?.role),bulk=['contact','deal','task','ticket'].includes(kind)&&manage,masterKind=kind==='company'||kind==='location';
 if(!canChangeRecords(kind,user?.role))return <span className="text-xs text-muted-foreground">A manager can edit or archive this record.</span>;
 const choices:Array<[MasterAction|'edit',string]>=masterAction?[[masterAction,master[masterAction].button]]:kind==='company'?[['archive','Archive'],['trash','Delete to Trash']]:masterKind?[['edit','Edit address'],['archive','Archive'],['trash','Delete to Trash']]:[['edit',label??(allowFilterSelection?'Bulk edit':ids.length===1?'Edit record':'Edit fields')]];
 const filter=allowFilterSelection&&!ids.length;
 return <>{choices.map(([key,text])=><Button key={key} type="button" variant="outline" size="sm" disabled={filter?!bulk:!ids.length||ids.length>(bulk?1000:200)} onClick={()=>setAction(key)}>{text}</Button>)}
  {filter?bulk&&<BulkRecordImpactReview kind={kind as 'contact'|'deal'|'task'|'ticket'} ids={ids} open={action!==null} onOpenChange={open=>{if(!open)setAction(null)}} onChanged={onChanged}/>
   :<RecordChangeDrawer kind={kind} ids={ids} open={action!==null} masterAction={action&&action!=='edit'?action:undefined} onOpenChange={open=>{if(!open)setAction(null)}} onChanged={onChanged}/>}</>;
}
