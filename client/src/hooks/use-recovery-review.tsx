import {useState} from 'react';
import {rememberOpener} from '@/lib/return-focus';
import {RecoveryActions,type RecoveryOperation} from '@/components/crm/RecoveryActions';
/** Menus request a review; the dialog stays mounted at the page root after the menu closes. */
export function useRecoveryReview(kind:'contact'|'deal',onChanged?:(n:number)=>void){
 const [intent,setIntent]=useState<{token:string;ids:number[];operation:RecoveryOperation;returnFocus:(event:Event)=>void}|null>(null);
 return {review:(operation:RecoveryOperation,ids:number[])=>setIntent({token:crypto.randomUUID(),ids,operation,returnFocus:rememberOpener()}),dialog:intent?<RecoveryActions key={intent.token} kind={kind} ids={intent.ids} initialOperation={intent.operation} hideButtons returnFocus={intent.returnFocus} onDismiss={()=>setIntent(null)} onChanged={onChanged}/>:null};
}
