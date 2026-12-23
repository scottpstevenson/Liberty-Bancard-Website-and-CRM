import DashboardErrorState from "@/components/DashboardErrorState";
import {Link} from "wouter";
import {statementReviewProgress} from '@shared/statement-review-progress';
import {useMutation} from '@tanstack/react-query';
import {apiRequest} from '@/lib/queryClient';
import {Button} from '@/components/ui/button';
import {taskEvidenceNotice,type TaskEvidence} from '@shared/task-evidence';
export function IntakeStatementReview({evidence,onCreated}:{evidence:TaskEvidence;onCreated:()=>void}){
 const file=evidence.file;
 const create=useMutation({mutationFn:()=>apiRequest('POST','/api/statement-reviews',{documentId:file!.documentId,createCommandKey:`intake:${evidence.request!.requestReceipt}:review:${file!.documentId}`}),onSuccess:onCreated});
 if(evidence.request?.sourceType!=='statement_upload')return null;
 const status=statementReviewProgress(file).label;
 return <section className="rounded-lg border p-4 space-y-3"><h3 className="font-semibold">Statement review · {status}</h3>
 <p className="text-sm">{file?.fileName||'Retained file not available'}{file?.fileSize?` · ${file.fileSize.toLocaleString()} bytes`:''}</p>
 <p className="text-sm">Analyst: {file?.review.analystName||'Needs authorized assignment'}</p>
 {taskEvidenceNotice(evidence)&&<p className="text-sm text-muted-foreground">{taskEvidenceNotice(evidence)}</p>}
 {file?.state==='retained'&&file.review.state==='present'?<Link className="text-sm underline inline-flex min-h-11 items-center" href={`/dashboard/statement-review?documentId=${file.documentId}`}>Open existing analyst review</Link>:file?.state==='retained'&&file.review.state==='none'?<Button size="sm" variant="outline" disabled={create.isPending} onClick={()=>create.mutate()}>Create analyst review</Button>:null}
 {create.isError&&<DashboardErrorState title="Review creation not confirmed" message="We couldn’t confirm the analyst review. Retry the same request before creating another." details={create.error.message} onRetry={()=>create.mutate()}/>}
 <p className="text-xs text-muted-foreground">A review does not start automatic analysis. The server rechecks the retained file before creating one. Proposal readiness needs reviewed savings evidence.</p>
 </section>;
}
