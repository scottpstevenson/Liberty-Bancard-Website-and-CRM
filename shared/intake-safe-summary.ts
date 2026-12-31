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
/** Only submitted business/qualification fields are retained. Raw bodies, identities/tax/payment secrets and documents are never copied. */
export function safeSubmittedIntakeContext(raw:unknown):Record<string,string>{
 const p=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Record<string,unknown>:{};
 const pick=(...keys:string[])=>keys.map(key=>p[key]).find(v=>['string','number','boolean'].includes(typeof v)&&String(v).trim()!=='');
 const attribution=p.attribution&&typeof p.attribution==='object'?p.attribution as Record<string,unknown>:{};
 const equipment=Array.isArray(p.items)?p.items.slice(0,20).flatMap(item=>{
  if(!item||typeof item!=='object')return [];
  const i=item as Record<string,unknown>,name=safeIntakeText(i.name??i.productName??i.model,100);
  return name?[name+(typeof i.quantity==='number'&&i.quantity>0?` × ${Math.min(999,i.quantity)}`:'')]:[];
 }).join(', '):null;
 const data:Record<string,unknown>={
  submittedName:pick('submittedName','fullName','contactName','name')??[pick('firstName','ownerFirstName'),pick('lastName','ownerLastName')].filter(Boolean).join(' '),
  businessName:pick('businessName','legalBusinessName','companyName','company'),email:pick('email','contactEmail','ownerEmail','businessEmail'),
  role:pick('role','profession','title'),phone:pick('submittedPhone','phone','mobile','contactPhone','ownerPhone','businessPhone'),
  dba:pick('dba','doingBusinessAs'),location:pick('location','businessAddress')??[pick('businessCity','city'),pick('businessState','state')].filter(Boolean).join(', '),
  topic:pick('topic','issueType','softwareName'),intent:pick('intent'),goal:pick('goal'),businessType:pick('businessType','terminalIndustry','vertical','industry'),
  currentProvider:pick('currentProvider','currentProcessor'),volumeBand:pick('volumeBand'),
  statedMonthlyVolume:pick('statedMonthlyVolume','estimatedMonthlyVolume','monthlyVolume','volume'),averageTicket:pick('averageTicket','estimatedAvgTicket','avgTicket'),
  acceptingCards:pick('acceptingCards'),currentlyLeasing:pick('currentlyLeasing'),equipment:pick('equipment','terminalType','equipmentType')??equipment,
  urgency:pick('urgency','priority'),referralSource:pick('referralSource','referralCode')??attribution.referralCode,
  background:pick('background'),professionOther:pick('professionOther'),referralNetwork:pick('referralNetwork'),expectedIntroductions:pick('expectedIntroductions'),region:pick('region'),experience:pick('experience'),prospectingApproach:pick('prospectingApproach'),leadSourceInterest:pick('leadSourceInterest'),
  contactPreference:pick('contactPreference','preferredContactMethod'),note:pick('note','message','context','notes'),
 };
 return {schema:'intake-safe-alert-v1',...Object.fromEntries(Object.entries(data).map(([key,value])=>[key,safeIntakeText(value,key==='note'?2000:250)]).filter(([,value])=>value))};
}
/** Safe context for routes without their own frozen source contract. Existing inquiry contracts keep their owner. */
export function publicIntakeAlertContext(category:string,type:string,raw:unknown){
 if(category!=='website_form'||['general_inquiry','equipment_inquiry','privacy_request'].includes(type))return null;
 const value=safeSubmittedIntakeContext(raw);return Object.keys(value).length>1?value:null;
}
export function submittedIntakeAnswers(raw:unknown):SubmittedAnswer[] {
 const p=safeSubmittedIntakeContext(raw) as Record<string,string>;
 const fields:[string,unknown][]=[
  ['Requester',p.submittedName],['Business',p.businessName],['Role',p.role],['Phone',p.phone],['DBA',p.dba],['Location',p.location],
  ['Topic',generalIntentLabel(p.intent)??p.topic],['Industry',p.businessType],['Current processor',p.currentProvider],
  ['Stated monthly volume (estimate)',volumeBandLabel(p.volumeBand)??p.statedMonthlyVolume],['Stated average ticket (estimate)',p.averageTicket],
  ['Accepting cards',p.acceptingCards],['Current lease',leaseAnswerLabel(p.currentlyLeasing)],['Equipment',p.equipment],['Urgency',p.urgency],
  ['Referral source',p.referralSource],['Contact preference',p.contactPreference],['Background',p.background],['Other profession',p.professionOther],['Referral network',p.referralNetwork],['Expected introductions (estimate)',p.expectedIntroductions],['Service region',p.region],['Experience',p.experience],['Prospecting approach',p.prospectingApproach],['Lead-source interest',p.leadSourceInterest],['Original message',p.note],
 ];
 return fields.map(([label,value])=>({label,value:safeIntakeText(value,label==='Original message'?2000:250)})).filter(f=>f.value);
}
