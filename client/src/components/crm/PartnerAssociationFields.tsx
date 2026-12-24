import {useId,useState} from 'react';
import {useCrmQuery} from '@/hooks/use-crm-query';
import {useOperationsScopeReset} from '@/hooks/use-operations-request';
import {Input} from '@/components/ui/input';
type Choice={id:number;name:string;detail?:string};
export function PartnerAssociationFields({orgId}:{orgId:number}){
 const personLabel=useId(),companyLabel=useId();
 const [personQ,setPersonQ]=useState(''),[companyQ,setCompanyQ]=useState(''),[person,setPerson]=useState(''),[company,setCompany]=useState('');
 useOperationsScopeReset(()=>{setPersonQ('');setCompanyQ('');setPerson('');setCompany('')});
 const people=useCrmQuery<{items:Choice[]}>({queryKey:[`/api/operations/partners/${orgId}/people-options?q=${encodeURIComponent(personQ)}`]});
 const companies=useCrmQuery<{items:Array<{id:number;legalName:string;dba:string|null}>}>({queryKey:[`/api/companies/search?q=${encodeURIComponent(companyQ)}`]});
 return <><div className="space-y-2"><label htmlFor={personLabel} className="font-medium">Find a person<Input className="min-h-11 text-base md:text-sm" id={personLabel} value={personQ} maxLength={100} onChange={e=>{setPersonQ(e.target.value);setPerson('')}}/></label><select aria-label="Partner person" name="partnerId" required className="min-h-11 w-full rounded border bg-background" value={person} onChange={e=>setPerson(e.target.value)}><option value="">Choose a person</option>{people.data?.items.map(p=><option value={p.id} key={p.id}>{p.name}{p.detail?', '+p.detail:''}</option>)}</select>{people.isError&&<p role="alert">People could not be loaded. <button type="button" className="min-h-11 underline" onClick={()=>void people.refetch()}>Try again</button></p>}</div><div className="space-y-2"><label htmlFor={companyLabel} className="font-medium">Find their company (optional)<Input className="min-h-11 text-base md:text-sm" id={companyLabel} value={companyQ} maxLength={100} onChange={e=>{setCompanyQ(e.target.value);setCompany('')}}/></label><select aria-label="Company association" name="companyId" className="min-h-11 w-full rounded border bg-background" value={company} onChange={e=>setCompany(e.target.value)}><option value="">No company</option>{companies.data?.items.map(c=><option value={c.id} key={c.id}>{c.legalName}{c.dba?', '+c.dba:''}</option>)}</select>{companies.isError&&<p role="alert">Companies could not be loaded. <button type="button" className="min-h-11 underline" onClick={()=>void companies.refetch()}>Try again</button></p>}</div></>;
}
