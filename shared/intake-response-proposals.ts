/** Draft service targets only. These values do not calculate/save deadlines or
 * activate any policy until Matt approves the request-type targets. */
export function proposedResponseTarget(kind:string,sourceType?:string){
 const type=sourceType??kind;
 const label=type==='support_request'?'2 business hours':
  ['general_inquiry','equipment_inquiry'].includes(type)?'4 business hours':
  ['partner_application','partner_application_request','applications'].includes(type)?'2 business days':
  '1 business day';
 return {requestType:type,label,approval:'pending_matt' as const,applied:false as const,timezone:'America/New_York',policy:'Proposal only. No deadline is set automatically. Continue to record each agreed response target separately from task completion.'};
}
