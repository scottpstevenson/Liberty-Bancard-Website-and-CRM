export type FinanceJourney={
 asOf:string;timezone:'UTC';periodTimezone:'not_recorded';source:string;providerEffects:false;
 line:{id:number;batchId:string;source:string;sourceKey:string;period:string;currency:string;amountCents:string;mid:string;revision:number;replacesId:number|null;supersededById:number|null;batchRecordedAt:string};
 match:{state:'matched'|'ready'|'unknown'|'ambiguous'|'superseded';fingerprint:string;candidates:Array<{registryId:number;contactId:number;companyId:number|null;dealId:number|null;name:string|null}>;resolution:string};
 receipt:{id:string;reviewedAt:string;reviewedBy:string;reviewerName:string|null;contactId:number;companyId:number|null;dealId:number|null;kind:'local_import_review';paymentReceipt:'not_observed'}|null;
 companyPeriod:{companyId:number;companyName:string;period:string;amounts:Array<{currency:string;amountCents:string}>;lines:Array<{lineId:number;source:string;sourceKey:string;revision:number;replacesId:number|null;currency:string;amountCents:string;dealId:number|null}>;basis:string}|null;
 obligations:{state:'observed'|'not_recorded'|'relationship_unknown';rows:Array<{id:number;agentUserId:string;agentName:string|null;period:string;grossResidual:string;agentShare:string;partnerShare:string;status:string;paidAt:string|null}>;currency:'unknown';allocationScope:string;earned:'not_verified';payable:'not_verified';cash:'not_observed';resolution:string};
};
export function financeAmount(cents:string){const n=BigInt(cents),a=n<0n?-n:n;return (n<0n?'−':'')+(a/100n).toLocaleString('en-US')+'.'+String(a%100n).padStart(2,'0');}
