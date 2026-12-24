import {useState} from 'react';
import {useMutation} from '@tanstack/react-query';
import {useAuth} from '@/hooks/use-auth';
import {apiRequest} from '@/lib/queryClient';
import {getApiErrorMessage} from '@/lib/ghlTruth';
import {formatBusinessDateTime,NOT_RECORDED,plural} from '@shared/crm-format';
import {holdReasonList} from '@shared/sequence-hold-words';
import {Button} from '@/components/ui/button';
interface Facts {historicalEnrollments?:number;nextActionAt?:string|null;lastSentAt?:string|null;eligibleObserved?:number;heldNow?:number|null;waiting?:number;unknown?:number;
 holdReasons?:Record<string,number>;readinessPopulation?:{total:number;observed:number;complete:boolean};}
interface Page {total:number;checked:number;eligible:number;held:number;waiting:number;unknown:number;holdReasons:Record<string,number>;nextAfter:number|null;asOf:string;}
export type ReadinessTotals=Omit<Page,'nextAfter'>;
export function addReadinessPage(sum:ReadinessTotals|null,page:Page):ReadinessTotals{
 const {nextAfter:_,...first}=page;if(!sum)return first;
 const holdReasons={...sum.holdReasons};for(const [reason,count] of Object.entries(page.holdReasons))holdReasons[reason]=(holdReasons[reason]??0)+count;
 return {total:page.total,checked:sum.checked+page.checked,eligible:sum.eligible+page.eligible,held:sum.held+page.held,waiting:sum.waiting+page.waiting,unknown:sum.unknown+page.unknown,holdReasons,asOf:page.asOf};
}
/** Who could be contacted next, and why the rest are held. A check reads only; it never sends or enrols. */
export function SequenceReadiness({sequenceId,facts}:{sequenceId:number;facts?:Facts}){
 const {user}=useAuth(),staff=user?.role==='admin'||user?.role==='manager';
 const [progress,setProgress]=useState<ReadinessTotals|null>(null),[finished,setFinished]=useState(false);
 const check=useMutation({mutationFn:async()=>{
  setProgress(null);setFinished(false);let sum:ReadinessTotals|null=null,after:number|null=null;
  // Small pages, one at a time, so a large sequence never holds the database.
  const path=`/api/communications/sequences/${sequenceId}/readiness`;
  do{const page:Page=await (await apiRequest('GET',after===null?path:path+'?after='+after)).json();
   sum=addReadinessPage(sum,page);after=page.nextAfter;setProgress(sum);}while(after!==null);
  setFinished(true);}});
 const population=facts?.readinessPopulation;
 const value=progress??(population?{total:population.total,checked:population.observed,eligible:facts!.eligibleObserved??0,held:facts!.heldNow??0,waiting:facts!.waiting??0,unknown:facts!.unknown??0,holdReasons:facts!.holdReasons??{},asOf:''}:null);
 const complete=progress?finished:!!population?.complete,reasons=holdReasonList(value?.holdReasons);
 return <div className="mt-2 space-y-1.5 text-sm" data-testid={`sequence-runtime-${sequenceId}`}>
  {!value?<p className="text-muted-foreground">Member readiness could not be read.</p>:value.total===0?<p className="text-muted-foreground">No current members to check.</p>:<>
   <p data-testid={`sequence-readiness-${sequenceId}`}><strong>{value.eligible}</strong> ready now{complete?'':' so far'}, <strong>{value.held}</strong> on hold, <strong>{value.waiting}</strong> waiting for their next step{value.unknown?<>, <strong>{value.unknown}</strong> could not be checked</>:null}.
    <span className="text-muted-foreground"> {complete?`All ${plural(value.total,'member')} checked.`:`Checked ${value.checked} of ${plural(value.total,'member')}.`}</span></p>
   {!!reasons.length&&<ul className="space-y-0.5 text-muted-foreground" aria-label="Why members are on hold">{reasons.map(({label,count})=><li key={label}>{label}: {count}</li>)}</ul>}
  </>}
  <p className="text-xs text-muted-foreground">Next step due: {facts?.nextActionAt?formatBusinessDateTime(facts.nextActionAt):'none scheduled'} · Last email accepted: {facts?.lastSentAt?formatBusinessDateTime(facts.lastSentAt):NOT_RECORDED.toLowerCase()}</p>
  {staff&&!!value?.total&&(!complete||check.isPending)&&<Button variant="outline" className="min-h-11" disabled={check.isPending} onClick={()=>check.mutate()} data-testid={`button-check-members-${sequenceId}`}>{check.isPending?'Checking members…':'Check all members'}</Button>}
  {check.isError&&<p role="alert" className="text-destructive">{getApiErrorMessage(check.error,'The check stopped early. The counts above cover only the members checked so far.')}</p>}
  {value&&value.eligible>0&&<p className="text-xs text-muted-foreground">Ready does not mean sending. Every message is checked again before it goes out.</p>}
 </div>;
}
