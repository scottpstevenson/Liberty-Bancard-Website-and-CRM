import {Input} from '@/components/ui/input';
export interface FutureSetup {goal:string;offer:string;senderPolicy:'sfp_cold';channel:'email';timezonePolicy:'dispatch_policy';stopRules:{reply:true;optOut:true;bounce:true};}
export const emptyFutureSetup:FutureSetup={goal:'',offer:'',senderPolicy:'sfp_cold',channel:'email',timezonePolicy:'dispatch_policy',stopRules:{reply:true,optOut:true,bounce:true}};
export function FutureRevisionSetupFields({value,onChange}:{value:FutureSetup;onChange:(value:FutureSetup)=>void}){
 return <fieldset className="space-y-2"><legend className="text-sm font-semibold">Draft settings</legend>
  <label className="block text-sm">Goal<Input className="mt-1 text-base md:text-sm" value={value.goal} maxLength={500} onChange={e=>onChange({...value,goal:e.target.value})}/></label>
  <label className="block text-sm">Offer<Input className="mt-1 text-base md:text-sm" value={value.offer} maxLength={1000} onChange={e=>onChange({...value,offer:e.target.value})}/></label>
 </fieldset>;
}
