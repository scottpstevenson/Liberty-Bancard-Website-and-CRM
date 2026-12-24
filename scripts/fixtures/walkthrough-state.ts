/** Serializable DOM audit used before a normal-work screenshot; excludes hidden diagnostics. */
export function walkthroughState(root:ParentNode=document){
 const visible=(e:Element)=>{for(let p:Element|null=e;p;p=p.parentElement){if(p.hasAttribute('hidden')||p.getAttribute('aria-hidden')==='true')return false;const s=p.ownerDocument.defaultView?.getComputedStyle(p);if(s?.display==='none'||s?.visibility==='hidden')return false;if(p.tagName==='DETAILS'&&!p.hasAttribute('open')&&!e.closest('summary'))return false}return true};
 const nodes=Array.from(root.querySelectorAll('[role=dialog] p,[role=dialog] [role],[role=dialog] [data-crm-state],main [data-crm-state],main [role],main [data-testid],main p,main summary')).filter(visible);
 const failed=/(?:could not|cannot|failed to) (?:be )?(?:load|read|refresh)|(?:page|information|data|reader|snapshot|population|articles|mailbox|inbox|email|chat|sms|voicemail|records|channels) (?:is |are )?unavailable|Something went wrong|Unexpected Application Error|Page Not Found|\bRead failed\b|\bMailbox status\b[\s\S]{0,100}\b[1-9]\d* failed\b|\bSource status\b[\s\S]{0,100}\b[1-9]\d* not available\b/i;
 const errors=nodes.filter(e=>['unavailable','stale','degraded'].includes(e.getAttribute('data-crm-state')??'')||e.getAttribute('data-testid')==='datastate-error'||failed.test(e.textContent??'')).map(e=>(e.textContent??'').trim()).filter(Boolean);
 const loading=nodes.some(e=>e.getAttribute('aria-busy')==='true'||e.getAttribute('data-crm-state')==='loading'||/^Loading(?:\s|…|\.)/i.test(e.getAttribute('aria-label')??'')||e.getAttribute('role')==='status'&&/^Loading(?:\s|…|\.)/i.test((e.textContent??'').trim()));
 return {errors:[...new Set(errors)],loading};
}

/** tsx names nested callbacks with __name; provide that local helper when serializing into Chrome. */
export function walkthroughExpression(){return `(()=>{const __name=fn=>fn;return (${walkthroughState.toString()})(document)})()`}
