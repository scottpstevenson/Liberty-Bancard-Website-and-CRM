export const contactProfileFields=[
 {key:'firstName',label:'First name',type:'text',max:250},{key:'lastName',label:'Last name',type:'text',max:250},
 {key:'companyName',label:'Display company name',type:'text',max:250},{key:'title',label:'Job title',type:'text',max:250},
 {key:'email',label:'Email',type:'email',max:254},{key:'phone',label:'Phone',type:'tel',max:80},
 {key:'vertical',label:'Industry',type:'text',max:120},{key:'monthlyVolume',label:'Reported monthly volume',type:'text',max:80},
 {key:'currentProvider',label:'Current processor',type:'text',max:250},{key:'preferredChannel',label:'Preferred contact method',type:'text',max:50},
 {key:'leadSource',label:'Lead source label',type:'text',max:250},{key:'referralSource',label:'Referral source',type:'text',max:250},
 {key:'city',label:'City',type:'text',max:120},{key:'state',label:'State',type:'text',max:80},
 {key:'website',label:'Website',type:'url',max:1000},{key:'notes',label:'Internal notes',type:'textarea',max:10000},
] as const;
export type ContactProfileKey=typeof contactProfileFields[number]['key'];
export type EditableContactProfile={id:number;editVersion:number;archivedAt?:string|Date|null}&Partial<Record<ContactProfileKey,unknown>>;
export const contactProfileDraft=(contact:Partial<Record<ContactProfileKey,unknown>>)=>Object.fromEntries(contactProfileFields.map(f=>[f.key,String(contact[f.key]??'')])) as Record<ContactProfileKey,string>;
export function contactProfilePatch(contact:EditableContactProfile,draft:Record<ContactProfileKey,string>){
 return Object.fromEntries(contactProfileFields.filter(f=>String(contact[f.key]??'')!==draft[f.key]).map(f=>[f.key,draft[f.key]||(['firstName','lastName','phone'].includes(f.key)?'':null)]));
}
