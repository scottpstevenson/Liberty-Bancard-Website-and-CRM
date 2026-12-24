import {useEffect,useRef,useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {toast} from '@/hooks/use-toast';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {readSaveProblem,type SaveProblem} from '@/lib/record-save-error';
import {RecordEditDrawer,SaveProblemNotice} from './RecordEditDrawer';
import {RecordsStaffPicker} from './RecordsStaffPicker';
export type OwnedCompany={id:number;legalName:string;ownerId:string|null;ownerName:string|null;editVersion:number};
/** Set or change one company's owner. Managers only; the server checks the version, records who changed it and repeats nothing on a retry. */
export function CompanyOwnerDrawer({company,open,onOpenChange,onSaved}:{company:OwnedCompany;open:boolean;onOpenChange:(open:boolean)=>void;onSaved?:()=>void}){
 const {user}=useAuth(),command=useRef(crypto.randomUUID()),[owner,setOwner]=useState(''),[version,setVersion]=useState(company.editVersion),[problem,setProblem]=useState<SaveProblem|null>(null);
 useEffect(()=>{if(open){command.current=crypto.randomUUID();setOwner('');setVersion(company.editVersion);setProblem(null)}},[open,company.id]);
 const save=useMutation({
  mutationFn:async()=>(await apiRequest('POST',`/api/records/companies/${company.id}/owner`,{ownerId:owner,expectedVersion:version,commandId:command.current,expectedActorId:user!.id,expectedAccountVersion:user!.accountVersion})).json() as Promise<{ownerName:string;changed:boolean}>,
  onSuccess:result=>{toast({title:`${result.ownerName} owns ${company.legalName}`});onOpenChange(false);onSaved?.();void queryClient.invalidateQueries({predicate:q=>/^\/api\/(companies|records\/companies)/.test(String(q.queryKey[0]))})},
  onError:async error=>{
   const next=readSaveProblem(error,'company');setProblem(next);
   // Another change raised the version. Read it again so a second, deliberate save can go through.
   if(next.status===409)try{const latest=await(await apiRequest('GET',`/api/companies/${company.id}`)).json();setVersion(latest.editVersion);command.current=crypto.randomUUID();setProblem({...next,message:`This company changed while you were choosing. Its owner is ${latest.stewardName??'not set'}. Save again to use your choice.`})}catch{/* keep the first message */}
  },
 });
 return <RecordEditDrawer open={open} onOpenChange={onOpenChange} title={company.ownerId?'Change owner':'Set owner'} description={`${company.legalName}. Current owner: ${company.ownerName??'none'}.`} testId="company-owner-drawer"
  dirty={!!owner} saving={save.isPending} submitLabel="Save owner" submitDisabled={!owner||owner===company.ownerId} submitTestId="save-company-owner" cancelTestId="cancel-company-owner" onSubmit={()=>save.mutate()}>
  <SaveProblemNotice problem={problem}/>
  <RecordsStaffPicker label="New owner" value={owner} onChange={value=>{setOwner(value);setProblem(null);command.current=crypto.randomUUID()}}/>
  <p className="text-sm text-muted-foreground">The owner can open this company. Contacts and deals keep their own owners.</p>
 </RecordEditDrawer>;
}
