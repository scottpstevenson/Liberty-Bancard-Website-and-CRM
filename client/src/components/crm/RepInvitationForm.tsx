import {useState} from 'react';
import {Input} from '@/components/ui/input';
import {Button} from '@/components/ui/button';
import DashboardErrorState from '@/components/DashboardErrorState';
type Rep={firstName:string;lastName:string;email:string};
export function RepInvitationForm({value,onChange,onSubmit,pending,error}:{value:Rep;onChange:(v:Rep)=>void;onSubmit:()=>void;pending:boolean;error?:string}){
 const [errors,setErrors]=useState<Partial<Rep>>({});
 function submit(){const next:Partial<Rep>={};if(!value.firstName.trim())next.firstName='Enter a first name.';if(!value.lastName.trim())next.lastName='Enter a last name.';if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.email.trim()))next.email='Enter a valid email address.';setErrors(next);if(!Object.keys(next).length)onSubmit()}
 return <form noValidate className="grid gap-4 sm:grid-cols-2" onSubmit={e=>{e.preventDefault();submit()}}>
 {([['firstName','First name'],['lastName','Last name'],['email','Email address']] as const).map(([field,label])=><label key={field} className={'space-y-1 text-sm font-medium '+(field==='email'?'sm:col-span-2':'')}>{label}<Input id={'invite-'+field} name={field} aria-label={'Rep '+label.toLowerCase()} required type={field==='email'?'email':'text'} maxLength={field==='email'?190:100} autoComplete={field==='email'?'email':field==='firstName'?'given-name':'family-name'} value={value[field]} aria-invalid={!!errors[field]} aria-describedby={errors[field]?'invite-error-'+field:undefined} onChange={e=>{onChange({...value,[field]:e.target.value});setErrors(current=>({...current,[field]:undefined}))}}/>{errors[field]&&<span id={'invite-error-'+field} role="alert" className="block text-sm text-destructive">{errors[field]}</span>}</label>)}
 {error&&<div className="sm:col-span-2"><DashboardErrorState title="Invitation not confirmed" message="We couldn’t confirm this invitation. Your form is retained; check the account before retrying." details={error} onRetry={submit}/></div>}
 <Button className="sm:col-span-2" type="submit" disabled={pending}>{pending?'Submitting invitation…':'Send invitation'}</Button>
 </form>;
}
