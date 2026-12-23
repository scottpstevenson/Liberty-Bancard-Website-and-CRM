import {integrationCardDefinition} from "@shared/integration-card-contract";
import {safeProcessorError} from "@shared/processor-card-metadata";
export function IntegrationCardEvidence({kind,configured,lastSuccess,lastError,observedAt,connection='Not verified by this observation'}:{kind:string;configured?:boolean;lastSuccess?:string|null;lastError?:string|null;observedAt?:string|null;connection?:string}){
 const d=integrationCardDefinition(kind),time=(v?:string|null)=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString():'Not observed';
 return <dl className="grid gap-2 text-xs sm:grid-cols-2 rounded border p-3" data-testid={`integration-evidence-${kind}`}>
  <div><dt className="text-muted-foreground">Purpose / accountable team</dt><dd>{d.purpose} · {d.owner}</dd></div>
  <div><dt className="text-muted-foreground">Configuration / provider connection</dt><dd>{configured===undefined?'Unavailable':configured?'Configured':'Not configured'} · {connection}</dd></div>
  <div><dt className="text-muted-foreground">Read / write direction</dt><dd>{d.direction}</dd></div>
  <div><dt className="text-muted-foreground">Last successful operation</dt><dd>{time(lastSuccess)}</dd></div>
  <div><dt className="text-muted-foreground">Evidence / observed time</dt><dd>{d.source} · {time(observedAt)}</dd></div>
  <div><dt className="text-muted-foreground">Error / resolution</dt><dd>{lastError?safeProcessorError(lastError):'No error observation supplied; this does not prove success.'} {d.recovery}</dd></div>
 </dl>;
}
