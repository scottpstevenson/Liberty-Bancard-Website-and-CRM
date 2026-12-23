export function workflowRecoveryGuidance(entries:unknown){
 const latest=new Map<string,any>();
 if(Array.isArray(entries))entries.forEach((entry,index)=>latest.set(Number.isInteger(entry?.step)&&entry.step>0?`${entry.step}:${entry.action??''}`:`ordinal:${index}`,entry));
 return [...latest.values()].filter(entry=>['failed','blocked','unknown_outcome','queued_no_ghl'].includes(entry?.status)).map(entry=>({
  step:Number.isInteger(entry.step)?entry.step:null,action:typeof entry.action==='string'?entry.action:'Recorded action',state:entry.status,
  fix:entry.status==='unknown_outcome'?'Reconcile the original provider receipt before considering another attempt. Do not retry an uncertain send.':entry.status==='queued_no_ghl'?'Connect the required GoHighLevel account and verify its workflow or field mapping. Keep this action held until the original outcome is known.':
   entry.action==='create_task'?'Review the linked record, current assignee and task permissions. Correct the configuration before a separate reviewed execution.':
   /email|sms|ghl/.test(entry.action??'')?'Review the linked recipient, channel permissions, provider connection and message mapping. Preserve opt-out, reply-stop and release holds.':'Review the current linked record, action settings and permissions. Resolve the recorded block before a separate reviewed execution.',
  href:entry.status==='queued_no_ghl'?'/dashboard/settings?tab=integrations':null,
 }));
}
