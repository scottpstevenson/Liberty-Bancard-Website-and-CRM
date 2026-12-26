import {useState} from 'react';
import {apiRequest,queryClient} from '@/lib/queryClient';
import {requestProblem} from '@/lib/request-problem';
import {ConfirmDialog} from './ConfirmDialog';
import {AgentImpact} from './AgentImpact';
/** Archive or restore an agent profile, the same pair every other record has. Nothing is deleted, and the version the
 *  person looked at is sent so a stale screen is refused. */
export function AgentStatusDialog({id,name,status,expectedUpdatedAt,onClose,onDone}:{id:number;name:string;status:string|null;expectedUpdatedAt:string|null;onClose:()=>void;onDone:(message:string)=>void}){
 const [busy,setBusy]=useState(false),[problem,setProblem]=useState(''),archive=status!=='inactive';
 async function save(){
  setBusy(true);setProblem('');
  try{
   await apiRequest('PATCH',`/api/agents/${id}`,{status:archive?'inactive':'active',expectedUpdatedAt});
   await queryClient.invalidateQueries({predicate:q=>/^\/api\/(agents|operations\/agents)/.test(String(q.queryKey[0]))});
   onDone(archive?`${name} was archived`:`${name} was restored`);
  }catch(error){setProblem(requestProblem(error,`${name} was not ${archive?'archived':'restored'}. Reload the page, then try again.`))}finally{setBusy(false)}
 }
 return <ConfirmDialog open title={`${archive?'Archive':'Restore'} ${name}?`} testId="dialog-agent-status"
  description={archive?'New leads stop going to this agent. Their commission, payout and activity history is kept, and you can restore them at any time.':'New leads can go to this agent again. Their commission split and territory are as they were.'}
  confirmLabel={archive?'Archive profile':'Restore profile'} destructive={archive} busy={busy} problem={problem} onClose={onClose} onConfirm={()=>void save()}>
  {archive&&<div className="space-y-3 text-sm"><AgentImpact id={id}/><p>Archiving does not turn off their login or move their work. An administrator does both under Access, with “Turn off login”.</p></div>}
 </ConfirmDialog>;
}
