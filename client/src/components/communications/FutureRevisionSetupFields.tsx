import {Input} from '@/components/ui/input';
export interface FutureSetup {goal:string;offer:string;senderPolicy:'sfp_cold';channel:'email';timezonePolicy:'dispatch_policy';stopRules:{reply:true;optOut:true;bounce:true};}
export const emptyFutureSetup:FutureSetup={goal:'',offer:'',senderPolicy:'sfp_cold',channel:'email',timezonePolicy:'dispatch_policy',stopRules:{reply:true,optOut:true,bounce:true}};
export function FutureRevisionSetupFields({value,onChange}:{value:FutureSetup;onChange:(value:FutureSetup)=>void}){
 return <fieldset className="space-y-2"><legend className="text-sm font-semibold">Future revision setup</legend>
  <label className="block text-sm">Goal<Input value={value.goal} maxLength={500} onChange={e=>onChange({...value,goal:e.target.value})}/></label>
  <label className="block text-sm">Offer<Input value={value.offer} maxLength={1000} onChange={e=>onChange({...value,offer:e.target.value})}/></label>
  <p className="text-xs text-muted-foreground">Email · existing SFP cold sender policy · existing dispatch timezone policy. Reply, opt-out and bounce stop rules are required. Sender connectivity and release eligibility are checked independently.</p>
 </fieldset>;
}
