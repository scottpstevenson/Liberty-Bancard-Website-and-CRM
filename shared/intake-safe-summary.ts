import {generalIntentLabel,volumeBandLabel,leaseAnswerLabel} from "./public-inquiry";
export type SubmittedAnswer={label:string;value:string};
export function safeIntakeText(value:unknown,max=800):string {
 if(typeof value!=="string" && typeof value!=="number" && typeof value!=="boolean") return "";
 return String(value).replace(/[\u0000-\u001f\u007f]/g," ")
  .replace(/\b(?:\d[ -]*?){13,19}\b/g,"[protected number]")
  .replace(/\b(?:\d{3}-\d{2}-\d{4}|\d{2}-\d{7}|\d{9})\b/g,"[protected identifier]")
  .replace(/((?:password|secret|api[_ -]?key|access[_ -]?token|routing[_ -]?number|account[_ -]?number|tax[_ -]?id|ssn)\s*(?::|=|\bis\b)\s*)\S+/gi,"$1[protected]")
  .trim().slice(0,max);
}
/** Strict allowlist over frozen submitted context, never a dump of attribution, documents or credentials. */
export function submittedIntakeAnswers(raw:unknown):SubmittedAnswer[] {
 if(!raw || typeof raw!=="object" || Array.isArray(raw)) return [];
 const p=raw as Record<string,unknown>;
 const fields:[string,unknown][]=[
  ["Requester",p.submittedName],["Business",p.businessName],["Role",p.role],["Phone",p.phone],["DBA",p.dba],["Location",p.location],
  ["Topic",generalIntentLabel(typeof p.intent==="string"?p.intent:undefined) ?? p.topic],
  ["Industry",p.businessType ?? p.terminalIndustry],["Current processor",p.currentProvider],
  ["Stated monthly volume (estimate)",volumeBandLabel(typeof p.volumeBand==="string"?p.volumeBand:undefined) ?? p.statedMonthlyVolume],
  ["Stated average ticket (estimate)",p.averageTicket],["Accepting cards",p.acceptingCards],
  ["Current lease",leaseAnswerLabel(typeof p.currentlyLeasing==="string"?p.currentlyLeasing:undefined)],
  ["Equipment",p.equipment],["Urgency",p.urgency],["Referral source",p.referralSource],["Contact preference",p.contactPreference],
  ["Original message",p.note ?? p.message],
 ];
 return fields.map(([label,value])=>({label,value:safeIntakeText(value,label==="Original message"?2000:250)})).filter(f=>f.value);
}
