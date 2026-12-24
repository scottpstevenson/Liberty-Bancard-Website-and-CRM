import {businessZoneNote} from '@shared/business-time';
import {formatBusinessDate,formatBusinessDateTime} from '@shared/crm-format';
import type {MetricContract} from "@shared/metric-contract";
/** What a number counts, in plain words. Table, column and query names stay in the API for support use. */
export function MetricDefinition({contract}:{contract?:MetricContract}){
 if(!contract)return <p className="text-xs">How this number is counted could not be loaded.</p>;
 const rows:Array<[string,string]>=[['Counts',contract.inclusion.join('. ')],['Leaves out',contract.exclusion.join('. ')],['Date used',contract.eventDate],
  ['Based on',contract.availability==='observed'&&contract.sampleSize!==null?`${contract.sampleSize.toLocaleString('en-US')} records, as of ${formatBusinessDateTime(contract.asOf)}`:'Not available'],
  ...(contract.historyStart?[['History starts',formatBusinessDate(contract.historyStart)] as [string,string]]:[])];
 return <details className="rounded border p-3 text-xs" data-timezone={contract.timezone}><summary className="cursor-pointer font-medium">{contract.name}: how this is counted</summary><dl className="space-y-1 mt-2">{rows.map(([label,value])=><div key={label}><dt className="font-medium">{label}</dt><dd className="text-muted-foreground">{value}</dd></div>)}</dl><p className="mt-2 text-muted-foreground">{businessZoneNote()}</p></details>;
}
