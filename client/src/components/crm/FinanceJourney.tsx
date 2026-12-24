import {financeWorkspaceUrl} from "@/lib/crm-destination-state";
import {centsAmount,monthLabel,recordedAmount} from "@/lib/recorded-amount";
import {plainError} from "@/lib/report-error";
import {formatBusinessDate,formatBusinessDateTime} from "@shared/crm-format";
import {Link} from "wouter";
import {useEffect,useRef,useState} from "react";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {useUrlParam} from "@/hooks/use-url-param";
import {useOperationsRequest,useOperationsScopeReset} from "@/hooks/use-operations-request";
import {queryClient} from "@/lib/queryClient";
import {Button} from "@/components/ui/button";
import type {FinanceJourney as Journey} from "@shared/finance-journey";
const steps=['match','receipt','company-period','obligations'] as const;
const stepName={match:'Match the account',receipt:'Match record','company-period':'Company total',obligations:'Agent payouts'} as const;
const matchName={matched:'Matched',ready:'Ready to match',unknown:'No match found',ambiguous:'More than one possible match',superseded:'Replaced by a correction'} as const;
const obligationName={observed:'Payouts recorded for the linked agents',not_recorded:'Payouts not recorded for this month',relationship_unknown:'No agent is linked to this account'} as const;
/** One statement line, from the file to its merchant, company total and agent payouts. */
export function FinanceJourney({lineId,period}:{lineId:number;period:string}){
 const api=useOperationsRequest(),[step,setStep]=useUrlParam('financeStep','match',v=>steps.includes(v as typeof steps[number])?v:undefined),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const generation=useRef(0),previousLine=useRef(lineId),heading=useRef<HTMLHeadingElement>(null);
 const q=useCrmQuery<Journey>({queryKey:[`/api/finance-review/lines/${lineId}/journey?period=${period}`],staleTime:0});
 useOperationsScopeReset(()=>{generation.current++;setBusy(false);setError('')});
 useEffect(()=>{if(previousLine.current!==lineId){previousLine.current=lineId;setStep('match');setError('')}},[lineId,setStep]);
 useEffect(()=>{heading.current?.focus()},[step]);
 async function match(){if(!q.data||busy)return;const token=++generation.current,data=q.data;setBusy(true);setError('');try{
  const line=data.line;
  await api('POST','/api/finance-review/import',{id:line.batchId,source:line.source,period:line.period,currency:line.currency,lines:[{sourceKey:line.sourceKey,revision:line.revision,mid:line.mid,amountCents:line.amountCents,...(line.replacesId?{replacesId:line.replacesId}:{}),matchFingerprint:data.match.fingerprint}]});
  if(token!==generation.current)return;
  await Promise.all([q.refetch(),queryClient.invalidateQueries({queryKey:['/api/finance-review?period='+period]}),queryClient.invalidateQueries({queryKey:['/api/finance-review/exceptions']})]);
  if(token===generation.current)setStep('receipt');
 }catch(e){if(token===generation.current)setError(plainError(e,'The match was not saved. Refresh this line and try again.'))}finally{if(token===generation.current)setBusy(false)}}
 const d=q.data;
 return <section className="rounded-lg border p-4 space-y-3" aria-label="Statement line" data-testid="finance-journey">
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 ref={heading} tabIndex={-1} className="font-semibold" data-testid="finance-journey-heading">Statement line {d?d.line.sourceKey:`#${lineId}`} · {monthLabel(period)}</h3><Button variant="outline" size="sm" className="min-h-11" disabled={busy} data-testid="finance-refresh-evidence" onClick={()=>void q.refetch()}>Refresh</Button></div>
  <nav aria-label="Statement line steps" className="flex flex-wrap gap-2">{steps.map((s,i)=><Button key={s} className="min-h-11" variant={step===s?'default':'outline'} aria-current={step===s?'step':undefined} disabled={busy||(s!=='match'&&!d?.receipt)} onClick={()=>setStep(s)} data-testid={'finance-step-'+s}>{i+1}. {stepName[s]}</Button>)}</nav>
  {q.isError?<p role="alert">This line could not be loaded. <Button variant="outline" onClick={()=>void q.refetch()}>Try again</Button></p>:!d?<p role="status">Loading this line…</p>:<>
   <p className="text-sm text-muted-foreground">{d.line.source} · {centsAmount(d.line.amountCents,d.line.currency)} {d.line.currency} · Version {d.line.revision}, received {formatBusinessDate(d.line.batchRecordedAt)}</p>
   {d.line.supersededById&&<p role="status">Original kept for the record; a correction replaced it. The company total leaves this one out.</p>}
   {step==='match'&&<div className="space-y-3" data-testid="finance-match"><h4 className="font-semibold">Match this line to a merchant account</h4>
    <p>MID on the statement: {d.line.mid} · {matchName[d.match.state]}</p><p className="text-sm text-muted-foreground">{d.match.resolution}</p>
    {d.match.candidates.length>0&&<ul className="divide-y rounded border">{d.match.candidates.map(m=><li className="px-3 py-2" key={m.registryId}><Link className="underline" href={m.companyId?'/dashboard/companies/'+m.companyId:'/dashboard/contacts/'+m.contactId}>{m.name??'Name not recorded'}</Link>{!m.companyId&&<span className="text-sm text-muted-foreground"> · no company linked</span>}</li>)}</ul>}
    {d.match.state==='ready'&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void match()}}><label className="flex gap-2"><input type="checkbox" required data-testid="finance-confirm-match"/>I checked that this account belongs to this statement line.</label><Button className="min-h-11" disabled={busy} data-testid="finance-match-record">{busy?'Saving…':'Record existing account match'}</Button></form>}
    <div className="flex flex-wrap gap-2">{d.receipt&&<Button className="min-h-11" onClick={()=>setStep('receipt')} data-testid="finance-open-receipt">Open match record</Button>}<Button className="min-h-11" variant="outline" onClick={()=>void q.refetch()} data-testid="finance-refresh-match">Check again</Button></div></div>}
   {step==='receipt'&&d.receipt&&<div className="space-y-2" data-testid="finance-receipt"><h4 className="font-semibold">Match record</h4>
    <p>Matched {formatBusinessDateTime(d.receipt.reviewedAt)} by {d.receipt.reviewerName??'a former user'}. Statement received {formatBusinessDateTime(d.line.batchRecordedAt)}.</p>
    <p className="text-sm text-muted-foreground">This records which merchant the line belongs to. It is not proof of payment.</p>
    <p className="text-xs text-muted-foreground">Reference <span data-testid="finance-receipt-id">{d.receipt.id}</span></p>
    <Button className="min-h-11" onClick={()=>setStep('company-period')} data-testid="finance-open-company-period">See company total</Button></div>}
   {step==='company-period'&&<div className="space-y-2" data-testid="finance-company-period"><h4 className="font-semibold">Company total for {monthLabel(period)}</h4>{!d.companyPeriod?<p>This account is not linked to a company yet. Link the company on the deal to see its total.</p>:<>
    <p><Link className="underline" href={'/dashboard/companies/'+d.companyPeriod.companyId}>{d.companyPeriod.companyName}</Link></p>
    {d.companyPeriod.amounts.map(a=><p className="text-xl font-semibold tabular-nums" key={a.currency} data-testid={'finance-period-total-'+a.currency}>{centsAmount(a.amountCents,a.currency)} {a.currency}</p>)}
    <ul className="divide-y rounded border">{d.companyPeriod.lines.map(l=><li className="flex flex-wrap justify-between gap-2 px-3 py-2 text-sm" key={l.lineId} data-testid={'finance-period-line-'+l.lineId}><span>{l.source} · {l.sourceKey} · version {l.revision}{l.replacesId?' (a correction)':''}</span><span className="tabular-nums">{centsAmount(l.amountCents,l.currency)} {l.currency}</span></li>)}</ul>
    <p className="text-sm text-muted-foreground">Only the latest version of each line is counted.</p>
    <Button className="min-h-11" onClick={()=>setStep('obligations')} data-testid="finance-open-obligations">See agent payouts</Button></>}</div>}
   {step==='obligations'&&<div className="space-y-2" data-testid="finance-obligations"><h4 className="font-semibold">Agent payouts for {monthLabel(period)}</h4><p data-testid="finance-obligation-state">{obligationName[d.obligations.state]}</p>
    {!d.obligations.rows.length&&<p className="text-sm text-muted-foreground">Nothing recorded does not mean nothing is owed.</p>}
    <ul className="space-y-2">{d.obligations.rows.map(p=><li className="border rounded p-3 text-sm" key={p.id} data-testid={'finance-obligation-'+p.id}><p className="font-medium">{p.agentName??'Agent name not recorded'} · {monthLabel(p.period)}</p><p>Gross {recordedAmount(p.grossResidual)} · Agent share {recordedAmount(p.agentShare)} · Partner share {recordedAmount(p.partnerShare)} (currency not recorded)</p>
     <p>{p.status==='paid'?`Marked paid${p.paidAt?' '+formatBusinessDate(p.paidAt):''}. This is not proof of a bank transfer.`:p.status==='approved'?'Approved, not marked paid':'Waiting for approval'}</p></li>)}</ul>
    <p className="text-sm text-muted-foreground">A payout covers everything that agent earned in the month, so it can include other companies.</p>
    <Link className="inline-flex min-h-11 items-center underline" data-testid="finance-native-ledger-link" href={financeWorkspaceUrl('financialTab=revenue&revenueView=payouts&payoutMonth='+period)}>Open payouts for {monthLabel(period)}</Link></div>}
  </>}{error&&<p role="alert" data-testid="finance-journey-error">{error}</p>}</section>;
}
