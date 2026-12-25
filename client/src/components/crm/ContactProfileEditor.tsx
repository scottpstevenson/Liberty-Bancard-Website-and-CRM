import {useEffect,useId,useRef,useState} from 'react';
import {useAuth} from '@/hooks/use-auth';import {useCrmActorIdentity} from '@/hooks/use-crm-query';
import {toast} from '@/hooks/use-toast';import {apiRequest,queryClient} from '@/lib/queryClient';
import {readSaveProblem,type SaveProblem} from '@/lib/record-save-error';
import {contactProfileFields,contactProfileDraft,contactProfilePatch,type ContactProfileKey,type EditableContactProfile} from '@shared/contact-profile-fields';
import {Button} from '@/components/ui/button';import {Input} from '@/components/ui/input';import {Label} from '@/components/ui/label';import {Textarea} from '@/components/ui/textarea';
import {FieldConflictChoice,RecordEditDrawer,SaveProblemNotice} from './RecordEditDrawer';
const labelOf=(key:string)=>contactProfileFields.find(field=>field.key===key)?.label??key;
/** The list shows a tidied industry; a save is compared with the industry actually stored. */
const stored=(contact:EditableContactProfile&{rawVertical?:unknown},key:ContactProfileKey)=>(key==='vertical'&&'rawVertical' in contact?contact.rawVertical:contact[key])??null;
/** One profile editor across Contacts, contact detail, Pipeline and mobile. It keeps the values it opened with, so a background
 * read never changes a draft and a save is refused only when someone changed a field that is being edited. */
export function ContactProfileEditor({contact,open,onOpenChange,onSaved}:{contact:EditableContactProfile;open:boolean;onOpenChange:(open:boolean)=>void;onSaved?:()=>void}){
 const {user}=useAuth(),actor=useCrmActorIdentity(),id=useId(),generation=useRef(0);
 const [base,setBase]=useState<EditableContactProfile>(contact),[draft,setDraft]=useState(()=>contactProfileDraft(contact)),[busy,setBusy]=useState(false);
 const [problem,setProblem]=useState<SaveProblem|null>(null),[choices,setChoices]=useState<Record<string,'mine'|'saved'>>({});
 const patch=contactProfilePatch(base,draft),changed=Object.keys(patch).length>0;
 const load=(next:EditableContactProfile)=>{setBase(next);setDraft(contactProfileDraft(next));setProblem(null);setChoices({})};
 useEffect(()=>{generation.current++;if(open){load(contact);setBusy(false)}},[open,contact.id,actor]);
 const draftActor=useRef(actor);useEffect(()=>{if(draftActor.current!==actor){draftActor.current=actor;generation.current++;onOpenChange(false);setProblem(null);setBusy(false)}},[actor]);
 const conflicts=(problem?.conflicts??[]).filter(conflict=>conflict.field in patch).map(conflict=>({key:conflict.field,label:labelOf(conflict.field),mine:draft[conflict.field as ContactProfileKey],saved:String(conflict.current??'')}));
 const undecided=conflicts.some(conflict=>!choices[conflict.key]);
 async function save(){
  if(!user||busy||!Number.isInteger(base.editVersion))return;const version=generation.current;
  // Choosing the saved value drops that field from the save; keeping mine saves over the value that was just shown.
  const sent=Object.fromEntries(Object.entries(patch).filter(([key])=>choices[key]!=='saved'));
  const latest=Object.fromEntries((problem?.conflicts??[]).map(conflict=>[conflict.field,conflict.current]));
  if(!Object.keys(sent).length){onOpenChange(false);onSaved?.();void refresh();return}
  setBusy(true);
  try{
   const result=await(await apiRequest('PUT',`/api/contacts/${base.id}`,{...sent,expectedVersion:problem?.currentVersion??base.editVersion,
    expectedValues:Object.fromEntries(Object.keys(sent).map(key=>[key,key in latest?latest[key]:stored(base,key as ContactProfileKey)])),
    expectedActorId:user.id,expectedAccountVersion:user.accountVersion})).json();
   if(version!==generation.current)return;if(result?.id!==base.id)throw Error('Confirmation unavailable');
   onOpenChange(false);onSaved?.();toast({title:'Contact saved'});await refresh();
  }catch(error){if(version===generation.current){setProblem(readSaveProblem(error,'contact'));setChoices({})}}
  finally{if(version===generation.current)setBusy(false)}
 }
 const refresh=()=>queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith('/api/contacts')||String(q.queryKey[0]).startsWith('/api/search')});
 async function reload(){
  if(busy||changed&&!window.confirm('Discard your changes and load the saved contact?'))return;const version=generation.current;setBusy(true);
  try{const latest=await(await apiRequest('GET',`/api/contacts/${contact.id}`)).json();if(version===generation.current&&latest.id===contact.id)load(latest)}
  catch(error){if(version===generation.current)setProblem(readSaveProblem(error,'contact'))}
  finally{if(version===generation.current)setBusy(false)}
 }
 const locked=!Number.isInteger(base.editVersion)||!!base.archivedAt;
 return <RecordEditDrawer open={open} onOpenChange={onOpenChange} wide title="Edit contact" description="Owner, companies, consent and deals are changed from their own sections of the contact page."
  dirty={changed} saving={busy} onSubmit={()=>void save()} submitLabel="Save" submitDisabled={!changed||locked||undecided} submitTestId="button-save-edit" cancelTestId="button-cancel-edit">
  {locked&&<p role="alert" className="text-sm">Restore this contact before editing it.</p>}
  <FieldConflictChoice conflicts={conflicts} choices={choices} onChoose={(key,choice)=>setChoices(current=>({...current,[key]:choice}))}/>
  {!conflicts.length&&<SaveProblemNotice problem={problem}>{problem?.status===409&&<><p>Your changes are still here.</p><Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={()=>void reload()}>Load saved contact</Button></>}</SaveProblemNotice>}
  <div className="grid gap-4 sm:grid-cols-2">{contactProfileFields.map(field=>{const inputId=`${id}-${field.key}`,shared={id:inputId,maxLength:field.max,disabled:busy,value:draft[field.key],onChange:(event:{target:{value:string}})=>setDraft(current=>({...current,[field.key]:event.target.value}))};
   return <div key={field.key} className={field.type==='textarea'?'space-y-1.5 sm:col-span-2':'space-y-1.5'}><Label htmlFor={inputId}>{field.label}</Label>
    {field.type==='textarea'?<Textarea {...shared} rows={4}/>:<Input {...shared} data-testid={'input-edit-'+field.key.toLowerCase()} type={field.type} inputMode={field.type==='tel'?'tel':field.type==='email'?'email':undefined}/>}</div>})}</div>
 </RecordEditDrawer>;
}
