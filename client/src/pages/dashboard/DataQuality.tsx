import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { industryName } from "@shared/industries";
import { formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import { CAMPAIGN_KEY, emailCheckProblem, ZeroBounceCampaign, type CampaignResponse } from "@/components/ZeroBounceCampaign";
import { DetailList, DisclosureRow } from "@/components/crm/DisclosureRow";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { RecordClassReviewPanel } from "@/components/crm/RecordClassReviewPanel";
import { StaffTable } from "@/components/crm/StaffTable";
import { BUTTON } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, LINK, Loaded, read } from "@/components/operator/MonitorPanels";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface QualitySummary { total_contacts: number; blank_first_name: number; unvalidated_email: number; bad_email: number; missing_vertical: number; missing_phone: number; verified_valid: number }
interface QualityContact { id: number; first_name: string | null; last_name: string | null; email: string | null; email_status: string | null; phone: string | null; vertical: string | null; company_name: string | null }
interface QualityScanResult { total: number; page: number; limit: number; data: QualityContact[] }
interface BatchStatus { done: boolean; processed: number; valid: number; blocked: number; errors: number }

const ISSUES: Array<{ value: string; label: string; count: keyof QualitySummary }> = [
  { value: "unvalidated_email", label: "Email never checked", count: "unvalidated_email" }, { value: "bad_email", label: "Email does not work", count: "bad_email" },
  { value: "blank_name", label: "No first name", count: "blank_first_name" }, { value: "missing_vertical", label: "No industry", count: "missing_vertical" }, { value: "missing_phone", label: "No phone number", count: "missing_phone" },
];
const EMAIL_STATUS: Record<string, string> = { valid: "Works", unsafe: "Not safe to use", bounced: "Bounced", invalid: "Does not work", unverified: "Could not be confirmed", unknown: "Not known" };
const neverChecked = (status: string | null) => !status || status === "active" || status === "unvalidated";
const PAGE_SIZE = 20;
const checkText = (status: string | null) => neverChecked(status) ? "Never checked" : EMAIL_STATUS[status!] ?? plainLabel(status);
const contactName = (c: QualityContact) => [c.first_name, c.last_name].filter(Boolean).join(" ");
const num = (n: number) => n.toLocaleString("en-US");

export default function DataQuality() {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selectedIssue, setSelectedIssue] = useState("unvalidated_email");
  const [page, setPage] = useState(1);
  const [asking, setAsking] = useState<"batch" | QualityContact | null>(null);
  const [batchJobId, setBatchJobId] = useState<string | null>(null);
  const summary = useCrmQuery<QualitySummary>({ queryKey: ["/api/contacts/quality-summary"], refetchInterval: 30_000 });
  const scan = useCrmQuery<QualityScanResult>({ queryKey: ["/api/contacts/quality-scan", selectedIssue, page], queryFn: read(`/api/contacts/quality-scan?issue=${selectedIssue}&page=${page}&limit=${PAGE_SIZE}`) });
  const campaign = useCrmQuery<CampaignResponse>({ queryKey: CAMPAIGN_KEY });
  const job = useCrmQuery<BatchStatus>({ queryKey: ["/api/contacts/validate-emails-batch", batchJobId], queryFn: read(`/api/contacts/validate-emails-batch/${batchJobId}`), enabled: !!batchJobId, refetchInterval: q => (q.state.data?.done ? false : 2000) });
  const refresh = () => { for (const key of ["/api/contacts/quality-scan", "/api/contacts/quality-summary", CAMPAIGN_KEY[0]]) void qc.invalidateQueries({ queryKey: [key] }); };
  const batchMutation = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/contacts/validate-emails-batch", { issue: selectedIssue, limit: 100, minLeadScore: 0 })).json() as Promise<{ jobId: string; alreadyRunning?: boolean }>,
    onSuccess: data => { setBatchJobId(data.jobId); toast({ title: data.alreadyRunning ? "An email check is already running" : "Email check started" }); refresh(); },
    onError: error => toast({ title: emailCheckProblem(error), variant: "destructive" }), onSettled: () => setAsking(null),
  });
  /** The server only takes the request here; the answer arrives later, so this never claims a result. */
  const oneMutation = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/contacts/${id}/validate-email`),
    onSuccess: () => { toast({ title: "Email check started. The answer shows here when it arrives." }); refresh(); },
    onError: error => toast({ title: error instanceof Error && error.message.startsWith("503:") ? "Saved. The email will be checked when background work is running again." : requestProblem(error, "The email was not checked. Try again."), variant: "destructive" }), onSettled: () => setAsking(null),
  });
  const issue = ISSUES.find(i => i.value === selectedIssue)!, checkable = selectedIssue === "unvalidated_email" && !!scan.data?.total && !!campaign.data && !campaign.data.active;
  return <div className="space-y-8">
    <section aria-label="Contacts that need work" className="space-y-3">
      <Heading title="Contacts that need work">Pick what is missing, then open a contact to fix it.</Heading>
      <Loaded query={summary} what="the counts">{s => <Figures testId="figures-quality" items={[{ label: "Contacts", value: num(s.total_contacts) }, { label: "Email works", value: num(s.verified_valid) }, ...ISSUES.map(i => ({ label: i.label, value: num(s[i.count]) }))]} />}</Loaded>
      <div className="flex flex-wrap items-end justify-between gap-3"><div className="space-y-1.5"><Label htmlFor="select-quality-issue">Show contacts with</Label><select id="select-quality-issue" value={selectedIssue} onChange={e => { setSelectedIssue(e.target.value); setPage(1); }} className="block min-h-11 rounded-md border bg-card px-3 text-base" data-testid="select-quality-issue">{ISSUES.map(i => <option key={i.value} value={i.value}>{i.label}</option>)}</select></div>
        {checkable && <Button variant="outline" className={BUTTON} disabled={batchMutation.isPending} onClick={() => setAsking("batch")} data-testid="btn-validate-batch">Check the first {num(Math.min(100, scan.data!.total))}</Button>}</div>
      {batchJobId && <p role="status" className="text-sm" data-testid="text-batch-status">{job.isError ? "We could not read how the email check is going." : job.data?.done ? `Email check done. ${num(job.data.valid)} work, ${num(job.data.blocked)} are not safe to use${job.data.errors ? `, ${num(job.data.errors)} could not be checked` : ""}.` : "Checking emails…"}</p>}
      <Loaded query={scan} what="these contacts">{data => !data.data.length ? <Empty testId="quality-empty">None. No contact has this problem.</Empty> : <div className="space-y-3">
        <ul className="divide-y rounded-lg border bg-card px-3 md:hidden" aria-label={issue.label}>{data.data.map(c => { const name = contactName(c); return <DisclosureRow key={c.id} testId={`row-quality-${c.id}`} title={name || c.company_name || "Contact with no name"} meta={[name && c.company_name, c.email || "No email", c.phone ? formatPhone(c.phone) : "No phone"].filter(Boolean).join(", ")} valueNote={selectedIssue === "bad_email" ? checkText(c.email_status) : undefined}>
          <DetailList items={[["Email", <span className="break-all">{c.email || NOT_RECORDED}</span>], ["Email check", checkText(c.email_status)], ["Phone", c.phone ? formatPhone(c.phone) : NOT_RECORDED], ["Industry", c.vertical ? industryName(c.vertical) : NOT_RECORDED]]} />
          <div className="flex flex-wrap gap-2"><Button asChild variant="outline" className={BUTTON}><Link href={`/dashboard/contacts/${c.id}`}>Open contact</Link></Button>{c.email && neverChecked(c.email_status) && <Button variant="outline" className={BUTTON} disabled={oneMutation.isPending && oneMutation.variables === c.id} onClick={() => setAsking(c)}>Check email</Button>}</div>
        </DisclosureRow>; })}</ul>
        <div className="max-md:hidden"><StaffTable aria-label={issue.label}><TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Email</TableHead><TableHead>Email check</TableHead><TableHead>Phone</TableHead><TableHead>Industry</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader>
          <TableBody>{data.data.map(c => { const name = contactName(c); return <TableRow key={c.id}><TableCell><Link className={LINK} href={`/dashboard/contacts/${c.id}`}>{name || c.company_name || "Contact with no name"}</Link>{name && c.company_name && <span className="block text-muted-foreground">{c.company_name}</span>}</TableCell><TableCell className="break-all">{c.email || NOT_RECORDED}</TableCell><TableCell>{checkText(c.email_status)}</TableCell><TableCell>{c.phone ? formatPhone(c.phone) : NOT_RECORDED}</TableCell><TableCell>{c.vertical ? industryName(c.vertical) : NOT_RECORDED}</TableCell>
            <TableCell>{c.email && neverChecked(c.email_status) && <Button variant="ghost" className={BUTTON} aria-label={`Check the email of ${name || c.email}`} disabled={oneMutation.isPending && oneMutation.variables === c.id} onClick={() => setAsking(c)} data-testid={`btn-validate-${c.id}`}>Check email</Button>}</TableCell></TableRow>; })}</TableBody></StaffTable></div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-muted-foreground">{num((data.page - 1) * data.limit + 1)} to {num(Math.min(data.page * data.limit, data.total))} of {num(data.total)}</span>
          {data.total > data.limit && <span className="flex gap-2"><Button variant="outline" className={BUTTON} disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button><Button variant="outline" className={BUTTON} disabled={page * data.limit >= data.total} onClick={() => setPage(page + 1)}>Next</Button></span>}</div></div>}</Loaded>
    </section>
    <ZeroBounceCampaign fallbackEligible={summary.data?.unvalidated_email} />
    <RecordClassReviewPanel />
    <ConfirmDialog open={asking === "batch"} title="Check these email addresses?" description={`This is a paid check: one credit for each email, up to ${plural(Math.min(100, scan.data?.total ?? 100), "email")}. It tells you which ones work. Nobody is emailed.`} confirmLabel="Start checking" busy={batchMutation.isPending} onClose={() => setAsking(null)} onConfirm={() => batchMutation.mutate()} testId="dialog-check-batch" />
    <ConfirmDialog open={!!asking && asking !== "batch"} title="Check this email address?" description={`This is a paid check and uses one credit. It tells you whether ${asking && asking !== "batch" ? asking.email : "the address"} works. Nobody is emailed.`} confirmLabel="Check email" busy={oneMutation.isPending} onClose={() => setAsking(null)} onConfirm={() => { if (asking && asking !== "batch") oneMutation.mutate(asking.id); }} testId="dialog-check-one" />
  </div>;
}
