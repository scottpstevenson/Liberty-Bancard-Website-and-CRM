import {useState} from 'react';
import {Link} from 'wouter';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {apiRequest} from '@/lib/queryClient';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
export function PortfolioEligibility(){
 const [draft,setDraft]=useState(''),[q,setQ]=useState('');
 const read=useCrmQuery<{items:{id:number;name:string;companyName:string|null;eligible:boolean;reasons:string[]}[];hasMore:boolean;policy:string}>({queryKey:['/api/portfolio/eligibility',q],enabled:q.length>=2,queryFn:async({signal})=>(await apiRequest('GET','/api/portfolio/eligibility?'+new URLSearchParams({q}),undefined,undefined,signal)).json()});
 return <details className="rounded-xl border p-4"><summary className="cursor-pointer font-medium min-h-11">Why is a merchant missing?</summary><p className="text-sm my-3">Look up a merchant to see why it is not in the list above. This changes nothing.</p><form className="flex flex-wrap gap-2 items-end" onSubmit={e=>{e.preventDefault();setQ(draft.trim())}}><label className="text-sm" htmlFor="portfolio-eligibility-query">Contact or company name<Input id="portfolio-eligibility-query" value={draft} maxLength={100} minLength={2} required onChange={e=>setDraft(e.target.value)}/></label><Button type="submit">Check</Button></form>{q&&(read.isLoading?<p role="status">Checking…</p>:read.isError?<div role="alert"><p>This merchant could not be checked.</p><Button variant="outline" onClick={()=>void read.refetch()}>Try again</Button></div>:<><p className="text-sm my-3">{read.data?.policy}</p><ul className="divide-y">{read.data?.items.map(row=><li className="py-3 text-sm" key={row.id}><Link className="underline" href={'/dashboard/contacts/'+row.id}>{row.companyName||row.name||'Unnamed contact'}</Link><p>{row.eligible?'In the portfolio':row.reasons.join(' · ')}</p></li>)}</ul>{!read.data?.items.length&&<p className="text-sm">No contact you can see has that name. Check the spelling, or ask a manager if someone else owns it.</p>}{read.data?.hasMore&&<p className="text-sm">First 25 matches. Type more of the name to narrow the list.</p>}</>)}</details>;
}
