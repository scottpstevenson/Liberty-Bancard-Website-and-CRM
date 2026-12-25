import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { StaffTable } from "@/components/crm/StaffTable";
import { Figures, Heading, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { StatusSummary, TechnicalSection, type StatusTone } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

interface Part { key: string; label: string; status: "active" | "inactive" | "pending"; detail: string }
interface Setup { subsystems: Part[]; canary: { completed: boolean; lastCompletedAt: string | null } }
interface Progress { status: "idle" | "running" | "complete" | "blocked" | "failed"; total?: number; processed?: number; emailsFound?: number; phonesFound?: number; websitesFound?: number; errors?: number; backlogRemaining: number; lastUpdate?: string; error?: string }
interface Trial { candidateCount: number; promoted: number; results: Array<{ entityId: number; entityName: string; outcome: "promoted" | "skipped_duplicate" | "error"; recordClass?: string; vertical?: string }>; recommendation: string }

const SETUP_KEY = ["/api/admin/enrichment/activation-status"], PROGRESS_KEY = ["/api/contacts/enrich-progress"];
/** What each part does for the business, in the order a person would ask. The server's own words stay in the closed section. */
const PARTS: Record<string, { label: string; active: string; inactive: string; pending: string }> = {
  serper_gateway: { label: "Business search", active: "on", inactive: "not connected", pending: "not seen working yet" },
  zerobounce: { label: "Email address checks", active: "on", inactive: "not connected", pending: "not seen working yet" },
  cro03_transport: { label: "Paid data providers", active: "on", inactive: "off", pending: "waiting" },
  contact_backlog_enrichment: { label: "Filling in contacts by itself", active: "on", inactive: "off", pending: "waiting" },
  sunbiz_enrichment_enabled: { label: "Florida registry details", active: "on", inactive: "off", pending: "waiting" },
  auto_convert: { label: "Registry businesses added as contacts", active: "working", inactive: "off", pending: "none in the last 7 days" },
  vertical_resolver: { label: "Industry for new contacts", active: "working", inactive: "off", pending: "nothing to sort yet" },
  classification: { label: "Real or test sorting", active: "working", inactive: "off", pending: "nothing to sort yet" },
  orchestrator_enabled: { label: "Older planner", active: "on", inactive: "off", pending: "waiting" },
  legacy_outreach_enabled: { label: "Older outreach tool", active: "on", inactive: "off", pending: "waiting" },
};
const TONES: Record<Part["status"], StatusTone> = { active: "ok", inactive: "off", pending: "off" };
const OUTCOMES = { promoted: "Added", skipped_duplicate: "Already a contact", error: "Failed" };

export function EnrichmentActivationPanel({ canEdit = true }: { canEdit?: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [asking, setAsking] = useState<"fill" | "trial" | null>(null);
  const setup = useCrmQuery<Setup>({ queryKey: SETUP_KEY, refetchInterval: 60_000, enabled: canEdit });
  const progress = useCrmQuery<Progress>({ queryKey: PROGRESS_KEY, refetchInterval: (q: { state: { data?: Progress } }) => q.state.data?.status === "running" ? 5_000 : 30_000 });
  const fill = useMutation({
    mutationFn: async (): Promise<{ total?: number }> => (await apiRequest("POST", "/api/contacts/enrich-batch", { limit: 100 })).json(),
    onSuccess: data => { setAsking(null); void qc.invalidateQueries({ queryKey: PROGRESS_KEY }); toast({ title: data.total ? `Looking up ${plural(data.total, "contact")}` : "No contact is missing details" }); },
  });
  const trial = useMutation({
    mutationFn: async (): Promise<Trial> => (await apiRequest("POST", "/api/admin/enrichment/canary")).json(),
    onSuccess: data => { setAsking(null); void qc.invalidateQueries({ queryKey: SETUP_KEY }); toast({ title: `${plural(data.promoted, "business", "businesses")} added as contacts` }); },
  });
  const isOn = (key: string) => setup.data?.subsystems.find(p => p.key === key)?.status === "active";
  return <div className="space-y-8">
    <section className="space-y-4"><Heading title="Missing contact details">Looks up an email address, phone or website for contacts that have none.</Heading>
      <Loaded query={progress} what="missing details">{p => { const running = p.status === "running"; return <>
        <Figures items={[{ label: "Contacts missing details", value: countText(p.backlogRemaining) }, ...(p.processed === undefined ? [] : [{ label: "Looked up last time", value: countText(p.processed) }, { label: "Email addresses found", value: countText(p.emailsFound) }, { label: "Phones found", value: countText(p.phonesFound) }, { label: "Websites found", value: countText(p.websitesFound) }])]} />
        <p className="text-sm text-muted-foreground" role="status">{running ? `Looking up ${countText(p.processed)} of ${countText(p.total)}.` : p.status === "failed" ? "The last search stopped before the end. Start it again." : p.status === "blocked" ? "The last search stopped early, because business search was off or not answering. The rest are still waiting." : p.status === "idle" && p.processed === undefined ? "It has not run yet." : p.errors ? `${plural(p.errors, "contact")} could not be looked up last time.` : ""}{p.lastUpdate && ` Last run ${formatBusinessDateTime(p.lastUpdate)}.`}</p>
        {p.error && <TechnicalSection><p className="break-words text-sm">{p.error}</p></TechnicalSection>}
        {canEdit && setup.data && !isOn("serper_gateway") ? <p className="text-sm">Business search has to be connected first. Your developer adds it, then an admin turns it on under Operations.</p>
          : <Button variant="outline" className="min-h-11" disabled={running || p.backlogRemaining === 0} onClick={() => { fill.reset(); setAsking("fill"); }} data-testid="button-enrich-batch">{running ? "Looking up…" : "Look up missing details"}</Button>}
      </>; }}</Loaded></section>
    {canEdit && <><section className="space-y-4"><Heading title="What fills in details" />
      <Loaded query={setup} what="the search tools">{data => <><StatusSummary label="What fills in details" headline={`${data.subsystems.filter(p => p.status === "active").length} of ${data.subsystems.length} parts are on`} note="Anything not connected stays off and does no harm." items={data.subsystems.map(p => ({ id: p.key, label: PARTS[p.key]?.label ?? plainLabel(p.key), tone: TONES[p.status] ?? "unknown", status: PARTS[p.key]?.[p.status] ?? plainLabel(p.status).toLowerCase() }))} />
        <TechnicalSection hint="for your developer"><Rows>{data.subsystems.map(p => <li key={p.key} className="break-words px-4 py-2"><span className="font-medium">{p.label}</span>: {p.detail}</li>)}</Rows><p className="text-sm">Paid providers use CRO03_PROVIDER_TRANSPORT_ENABLED, after the approval steps in scripts/cro03d-run-ceremony.ts. Turning it on starts real costs.</p></TechnicalSection></>}</Loaded></section>
    <section className="space-y-4"><Heading title="Try the Florida registry">Adds up to 20 registry businesses that have an email address and a phone, so you can look at the result before doing more. Nobody is contacted.</Heading>
      <Loaded query={setup} what="the last trial">{data => <>{data.canary.completed && <p className="text-sm text-muted-foreground">Last tried {formatBusinessDateTime(data.canary.lastCompletedAt)}.</p>}
        {isOn("sunbiz_enrichment_enabled") ? <Button variant="outline" className="min-h-11" onClick={() => { trial.reset(); setAsking("trial"); }} data-testid="button-registry-trial">Add 20 businesses</Button> : <p className="text-sm">Registry details are off in the server settings, so this cannot be tried yet.</p>}</>}</Loaded>
      {trial.data && <div className="space-y-2" role="status"><p className="text-sm font-medium">{countText(trial.data.promoted)} added, out of {plural(trial.data.candidateCount, "business", "businesses")} looked at.</p>{trial.data.results.length > 0 && <StaffTable aria-label="Businesses tried"><TableHeader><TableRow><TableHead>Business</TableHead><TableHead>Result</TableHead><TableHead>Industry</TableHead></TableRow></TableHeader><TableBody>{trial.data.results.map(r => <TableRow key={r.entityId}><TableCell className="font-medium">{r.entityName}</TableCell><TableCell>{OUTCOMES[r.outcome] ?? plainLabel(r.outcome)}</TableCell><TableCell>{plainLabel(r.vertical)}</TableCell></TableRow>)}</TableBody></StaffTable>}<TechnicalSection><p className="break-words text-sm">{trial.data.recommendation}</p></TechnicalSection></div>}</section></>}
    <ConfirmDialog open={asking === "fill"} title="Look up missing details?" description="Business search looks up to 100 contacts. The search service charges for each one. Nobody is contacted." confirmLabel="Look up details" testId="dialog-enrich" busy={fill.isPending} problem={fill.isError ? /ALREADY_RUNNING/.test(fill.error.message) ? "A search is already running. Wait until it ends." : requestProblem(fill.error, "The search did not start. Try again.") : ""} onClose={() => setAsking(null)} onConfirm={() => fill.mutate()} />
    <ConfirmDialog open={asking === "trial"} title="Add 20 registry businesses?" description="They become contacts in the CRM. Nobody is contacted." confirmLabel="Add businesses" testId="dialog-registry-trial" busy={trial.isPending} problem={trial.isError ? requestProblem(trial.error, "The businesses were not added. Try again.") : ""} onClose={() => setAsking(null)} onConfirm={() => trial.mutate()} />
  </div>;
}
