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
 <p className="text-sm">{file?.fileName||'File not available'}{file?.fileSize?` · ${file.fileSize.toLocaleString()} bytes`:''}</p>
 <p className="text-sm">Analyst: {file?.review.analystName||'Not assigned'}</p>
 {taskEvidenceNotice(evidence)&&<p className="text-sm text-muted-foreground">{taskEvidenceNotice(evidence)}</p>}
 {file?.state==='retained'&&file.review.state==='present'?<Link className="text-sm underline inline-flex min-h-11 items-center" href={`/dashboard/statement-review?documentId=${file.documentId}`}>Open statement review</Link>:file?.state==='retained'&&file.review.state==='none'?<Button size="sm" variant="outline" disabled={create.isPending} onClick={()=>create.mutate()}>Add to review queue</Button>:null}
 {create.isError&&<DashboardErrorState title="Review not confirmed" message="We couldn’t confirm the review was added. Try again before adding another." details={create.error.message} onRetry={()=>create.mutate()}/>}
 <p className="text-xs text-muted-foreground">Adding a statement to the queue asks an analyst to review it. A proposal can be made once the savings are confirmed.</p>
 </section>;
}
