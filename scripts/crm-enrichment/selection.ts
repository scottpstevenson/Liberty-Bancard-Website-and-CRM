import {normalizeStateCode} from '../../server/services/serper-business-identity';
import {query,type Business} from './match';
export type Row=Business & {non_maps?:boolean,closed?:boolean,record_class:string,listing:string,observed_at:Date,listing_state:string,city_ok:boolean,phone_ok:boolean,street_ok:boolean,name_ok:boolean,suggested:boolean,linked:boolean,leader:boolean,contactable:boolean,held:boolean,available:boolean,website:boolean,retained:boolean,main_email:string,industry_source:string,place:string};
const sectors=new Set(['Healthcare and dental','Restaurants','Retail','Automotive','Auto repair','Salons and spas','Medical spas','Fitness and recreation','Food and beverage','Hospitality','Construction and trades']);
export function evaluate(b:Row,asOf:Date){
 const state=normalizeStateCode(b.state);
 const age=+asOf - +new Date(b.observed_at);
 const operational=b.listing==='OPERATIONAL' && !!b.place && age>=0 && age<=90*86400000;
 const physical=!!(operational && b.city_ok && /^[a-z]{2}$/.test(state) && state===normalizeStateCode(b.listing_state) && b.street_ok && b.phone_ok);
 const closed=b.closed || /^CLOSED/.test(b.listing??'');
 const supported=!closed && !!((physical && b.name_ok) || b.non_maps);
 const fit=supported && sectors.has(b.industry??'') && !['Saved Sunbiz classification','Inferred from name','Unclassified','name'].includes(b.industry_source);
 const ready=!!(fit && b.available && !b.website && !b.retained && !b.main_email?.trim() && query(b));
 return {operational,physical,supported,fit,ready,priority:ready && b.leader && b.contactable};
}
export function select(rows:Row[],asOf:Date){
 return rows.filter(b=>evaluate(b,asOf).priority).map(b=>({...b,physicalEvidence:evaluate(b,asOf).physical}));
}
