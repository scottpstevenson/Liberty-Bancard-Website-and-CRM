export type ServiceQueueFilterKey='service_q'|'service_status'|'service_owner'|'service_view';
/** One history entry per filter change, retaining other report scope and the hash. */
export function serviceQueueFilterHref(href:string,key:ServiceQueueFilterKey,value:string){
 const url=new URL(href);url.searchParams.delete('service_page');
 const fallback=key==='service_owner'?'any':key==='service_view'?'all':'';
 if(value===fallback)url.searchParams.delete(key);else url.searchParams.set(key,value);
 return url.pathname+url.search+url.hash;
}
