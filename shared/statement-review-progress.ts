import type {TaskEvidenceFile} from './task-evidence';
/** Proposal readiness is derived from reviewed evidence, never a UI-selected
 * status or an AI estimate without a document identity. */
export function proposalReady(review:{status:string|null;documentId:number|null;analystId:string|null;reviewedAt:Date|string|null;savingsEvidence:unknown}){
 const e=review.savingsEvidence as Record<string,unknown>|null;
 return ['reviewed','complete','follow_up_sent'].includes(review.status??'')&&!!review.documentId&&!!review.analystId&&!!review.reviewedAt&&!!e&&e.documentId===review.documentId&&
  typeof e.amount==='string'&&/^\d+(?:\.\d{1,2})?$/.test(e.amount)&&Number(e.amount)>0&&e.currency==='USD'&&['annual','monthly'].includes(String(e.period))&&typeof e.overriddenBy==='string'&&!!e.overriddenBy.trim();
}
export function statementReviewProgress(file:TaskEvidenceFile|null):{key:'received'|'needs_usable_file'|'ready_for_analysis'|'in_review'|'reviewed'|'proposal_ready';label:string}{
 if(!file||file.state!=='retained')return {key:'needs_usable_file',label:'Needs usable file'};
 if(file.review.state==='ambiguous'||file.review.state==='unavailable')return {key:'received',label:'Received · review identity needs verification'};
 if(file.review.state==='none')return {key:'ready_for_analysis',label:'Ready for analysis · create analyst review'};
 if(file.review.proposalReady===true)return {key:'proposal_ready',label:'Proposal-ready'};
 if(['reviewed','complete','follow_up_sent'].includes(file.review.status??''))return {key:'reviewed',label:'Reviewed'};
 if(['in_review','ai_analyzed'].includes(file.review.status??''))return {key:'in_review',label:'In review'};
 if(file.review.analystName)return {key:'ready_for_analysis',label:'Ready for analysis'};
 return {key:'received',label:'Received · analyst assignment needed'};
}
