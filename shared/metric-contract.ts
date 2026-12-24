import {BUSINESS_TIMEZONE} from "./business-time";
import {businessMonth,monthStart,shiftMonth} from "./business-periods";
/**
 * Metric contract for rates. A rate is only a number when its denominator is non-zero.
 * Every rate exposes numerator, denominator and availability so a UI never renders an empty
 * denominator as 0%.
 */
export interface RateMetric {
  numerator: number;
  denominator: number;
  /** Rounded whole percent, or null when the denominator is 0. */
  percent: number | null;
  available: boolean;
}

export function computeRate(numerator: number, denominator: number): RateMetric {
  const available = Number.isFinite(numerator) && Number.isFinite(denominator) && denominator > 0;
  return { numerator, denominator, percent: available ? Math.round((numerator / denominator) * 100) : null, available };
}

/** Sales stages outside the open set that are neither closed outcomes nor nurture. */
export const SALES_CLOSED_WON_STAGE = "Closed Won";
export const SALES_CLOSED_LOST_STAGE = "Closed Lost";
export const SALES_NURTURE_STAGE = "Nurture / Not Now";

/** All governed report surfaces use this serializable definition, including drill/export scope. */
export type MetricContract={version:1;historyStart?:string|null;name:string;object:string;inclusion:string[];exclusion:string[];ownerScope:string;eventDate:string;timezone:string;source:string[];asOf:string;from:string|null;until:string|null;snapshot:'single_statement'|'repeatable_read'|'separate_statements';filters:Record<string,string>;drilldown:string|null;availability:'observed'|'unavailable';sampleSize:number|null};
export function metricContract(input:Omit<MetricContract,'version'>):MetricContract{return {version:1,historyStart:null,...input};}
export function comparableMonthWindows(asOf:Date){
 // Business months: midnight Eastern on the first day, whatever zone the server runs in.
 const month=businessMonth(asOf),currentFrom=monthStart(month),previousFrom=monthStart(shiftMonth(month,-1));
 // Compare equal elapsed time; clamp both periods to the shorter calendar month.
 const elapsed=Math.min(asOf.getTime()-currentFrom.getTime(),currentFrom.getTime()-previousFrom.getTime());
 return {currentFrom:currentFrom.toISOString(),currentUntil:new Date(currentFrom.getTime()+elapsed).toISOString(),previousFrom:previousFrom.toISOString(),previousUntil:new Date(previousFrom.getTime()+elapsed).toISOString(),timezone:BUSINESS_TIMEZONE,asOf:asOf.toISOString()};
}
export function percentageChange(current:number,previous:number){return {current,previous,change:previous>0?Math.round((current-previous)/previous*100):null,available:previous>0,sampleSize:previous};}
