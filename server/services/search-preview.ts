import {sql,type SQL} from 'drizzle-orm';
/** IDs and normalized emails are lookup keys, never displayed names. Ambiguity stays explicit. */
export const searchOwnerName=(value:SQL)=>sql<string|null>`(SELECT CASE WHEN count(*)=1 THEN max(nullif(trim(concat_ws(' ',preview_owner.first_name,preview_owner.last_name)),'')) END FROM users preview_owner WHERE preview_owner.id::text=${value} OR lower(trim(preview_owner.email))=lower(trim(${value})))`;
export function searchPreviewFacts(ownerName:string|null|undefined,hasOwner:boolean,label:string,at:Date|string|null|undefined){
 const date=at?new Date(at):null,stamp=date&&!Number.isNaN(date.getTime())?date.toISOString():null;
 const owner=ownerName?.trim()||null;
 return {ownerName:owner,lastAction:{label,at:stamp},summary:[owner?'Owner '+owner:hasOwner?'Owner name unavailable':'Owner not recorded',stamp?label+' '+new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',dateStyle:'medium',timeStyle:'short'}).format(date!)+' ET':label+' · time not recorded'].join(' · ')};
}
