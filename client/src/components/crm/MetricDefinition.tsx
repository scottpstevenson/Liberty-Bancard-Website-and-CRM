import type {MetricContract} from "@shared/metric-contract";
export function MetricDefinition({contract}:{contract?:MetricContract}){
 if(!contract)return <p className="text-xs">Metric definition unavailable.</p>;
 return <details className="rounded border p-3 text-xs"><summary className="cursor-pointer font-medium">{contract.name} · definition</summary><dl className="space-y-1 mt-2"><div><dt>Object / owner scope</dt><dd>{contract.object} · {contract.ownerScope}</dd></div><div><dt>Included</dt><dd>{contract.inclusion.join('; ')}</dd></div><div><dt>Excluded</dt><dd>{contract.exclusion.join('; ')}</dd></div><div><dt>Event date / timezone</dt><dd>{contract.eventDate} · {contract.timezone}</dd></div><div><dt>Source / observation</dt><dd>{contract.source.join(', ')} · {contract.asOf} · {contract.snapshot}</dd></div><div><dt>Sample size / availability</dt><dd>{contract.sampleSize??'Unavailable'} · {contract.availability}</dd></div></dl></details>;
}
