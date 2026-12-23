import {useState} from 'react';
import {RecoveryActions,type RecoveryOperation} from '@/components/crm/RecoveryActions';
/** Menus request a review; the dialog stays mounted at the page root after the menu closes. */
export function useRecoveryReview(kind:'contact'|'deal',onChanged?:(n:number)=>void){
 const [intent,setIntent]=useState<{token:string;ids:number[];operation:RecoveryOperation}|null>(null);
 return {review:(operation:RecoveryOperation,ids:number[])=>setIntent({token:crypto.randomUUID(),ids,operation}),dialog:intent?<RecoveryActions key={intent.token} kind={kind} ids={intent.ids} initialOperation={intent.operation} hideButtons onDismiss={()=>setIntent(null)} onChanged={onChanged}/>:null};
}
