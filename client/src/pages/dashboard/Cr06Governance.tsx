import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CatalogTruthPanel, describeCr06ObjectClasses } from "@/components/dashboard/CatalogTruthPanel";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Empty, Figures, Heading, Loaded, Rows } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

const CATALOG = ["/api/admin/cr06/catalog"], MAX_PEOPLE = 250;
interface Manifest { manifestVersion: string; manifestHash: string; counts: { programs: number; sequences: number; contents: number; manualTasks: number } }
interface DeliveryStatus { productionConnected: boolean; sendingEnabled: boolean; message: string }
/** The server sends these rows with the names the database uses. */
interface Artifact { id: string; identity_key: string; artifact_kind: string; governance_state: string; preparation_state: string; content_hash: string; document: { name?: string; audience?: string; programIdentityKey?: string; day?: number; subject?: string; paragraphs?: string[]; callToAction?: { label?: string } } }
interface Catalog { governed: Artifact[]; legacy: { campaigns: Array<{ catalogClass?: string }>; sequences: Array<{ catalogClass?: string }> } }
interface Check { eligible: boolean; preflightHash: string; summary: { eligible: number; blocked: number; deferred: number } }
const REVIEW: Record<string, string> = { review_ready: "Needs your approval", approved_inactive: "Approved, not in use" };
const PREPARED: Record<string, string> = { not_prepared: "no list prepared", building: "list being prepared", ready_held: "list ready and on hold", superseded: "list out of date" };
const isId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());

/** Ready-made cold email campaigns: read them, approve the wording, get a list ready. Sending does not exist on this page. */
export default function Cr06Governance() {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const admin = user?.role === "admin";
  const manifest = useCrmQuery<Manifest>({ queryKey: ["/api/admin/cr06/manifest"] });
  const catalog = useCrmQuery<Catalog>({ queryKey: CATALOG });
  const [asking, setAsking] = useState<"install" | Artifact | null>(null);
  const refresh = () => { setAsking(null); void qc.invalidateQueries({ queryKey: CATALOG }); };
  const failed = (error: unknown) => toast({ title: requestProblem(error, "Nothing was changed. Try again."), variant: "destructive" });
  const install = useMutation({ mutationFn: () => apiRequest("POST", "/api/admin/cr06/rollout", { dryRun: false }), onSuccess: () => toast({ title: "Campaigns added for review" }), onError: failed, onSettled: refresh });
  const approve = useMutation({ mutationFn: (program: Artifact) => apiRequest("POST", `/api/admin/cr06/programs/${program.id}/approve`, { expectedHash: program.content_hash, confirmation: "CR06_APPROVE_EXACT_IMMUTABLE_PACKAGE" }), onSuccess: () => toast({ title: "Campaign approved. Nothing was sent." }), onError: failed, onSettled: refresh });
  const counts = manifest.data?.counts;
  return <div className="space-y-8" data-testid="cr06-governance">
    <section aria-label="Ready-made campaigns" className="space-y-3">
      <Loaded query={catalog} what="the campaigns">{data => {
        const programs = data.governed.filter(a => a.artifact_kind === "program");
        return <><Heading title="Ready-made campaigns" action={admin && counts && !programs.length ? <Button className={BUTTON} disabled={install.isPending} onClick={() => setAsking("install")} data-testid="button-add-campaigns">Add them for review</Button> : undefined}>{admin ? "Read the emails, then approve them." : "Read the emails here. An admin approves them."} Nothing on this page can send a message.</Heading>
          {!programs.length ? <Empty testId="cr06-programs-state">None added yet.{counts && ` ${plural(counts.programs, "campaign")} with ${plural(counts.contents, "email")} can be added for you to read.`} Your other campaigns are not affected.</Empty>
            : <CampaignList governed={data.governed} admin={admin} busy={approve.isPending} onApprove={setAsking} />}
          {programs.length > 0 && <TechnicalSection title="Get a list ready" testId="cr06-prepare"><PrepareList programs={programs} admin={admin} /></TechnicalSection>}</>;
      }}</Loaded>
    </section>
    <TechnicalSection testId="cr06-technical"><Delivery />
      <p className="break-all text-sm text-muted-foreground">Package {manifest.data ? `${manifest.data.manifestVersion}, ${manifest.data.manifestHash}` : "not read"}</p>
      <p className="text-sm text-muted-foreground">{describeCr06ObjectClasses(catalog.data?.legacy)}</p>
      <CatalogTruthPanel /></TechnicalSection>
    <ConfirmDialog open={asking === "install"} title="Add the ready-made campaigns?" description={counts ? `Adds ${plural(counts.programs, "campaign")}, ${plural(counts.contents, "email")} and ${plural(counts.manualTasks, "task")} for you to read. They stay off, and nobody is contacted.` : ""} confirmLabel="Add them for review" busy={install.isPending} onClose={() => setAsking(null)} onConfirm={() => install.mutate()} testId="dialog-add-campaigns" />
    <ConfirmDialog open={!!asking && asking !== "install"} title={`Approve ${asking && asking !== "install" ? asking.document.name ?? "this campaign" : "this campaign"}?`} description="You approve exactly the wording it has now. If it changes, it needs approval again. Nothing is sent." confirmLabel="Approve" busy={approve.isPending} onClose={() => setAsking(null)} onConfirm={() => { if (asking && asking !== "install") approve.mutate(asking); }} testId="dialog-approve-campaign" />
  </div>;
}

/** The campaigns, each with its state and the emails in it. Only an admin is offered Approve, as on the server. */
export function CampaignList({ governed, admin, busy, onApprove }: { governed: Artifact[]; admin: boolean; busy: boolean; onApprove: (program: Artifact) => void }) {
  return <Rows>{governed.filter(a => a.artifact_kind === "program").map(p => <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"><p className="min-w-0 flex-1 basis-60"><span className="block break-words font-medium">{p.document.name ?? "Campaign with no name"}</span>{p.document.audience && <span className="block text-muted-foreground">{p.document.audience}</span>}<span className="block">{REVIEW[p.governance_state] ?? plainLabel(p.governance_state)}, {PREPARED[p.preparation_state] ?? plainLabel(p.preparation_state).toLowerCase()}</span></p>
              {admin && p.governance_state === "review_ready" && <Button variant="outline" className={BUTTON} disabled={busy} aria-label={`Approve ${p.document.name ?? "this campaign"}`} onClick={() => onApprove(p)}>Approve</Button>}<Emails items={governed.filter(a => a.artifact_kind === "content_version" && a.document.programIdentityKey === p.identity_key)} /></li>)}</Rows>;
}

/** The exact wording being approved. */
function Emails({ items }: { items: Artifact[] }) {
  if (!items.length) return null;
  return <details className="basis-full"><summary className="min-h-11 cursor-pointer content-center text-primary underline underline-offset-4">Read the {plural(items.length, "email")}</summary><ol className="space-y-4 pb-2 pt-1">{[...items].sort((a, b) => (a.document.day ?? 0) - (b.document.day ?? 0)).map(a => <li key={a.id} className="max-w-prose space-y-1.5"><p className="font-medium">{a.document.subject || "No subject"}<span className="font-normal text-muted-foreground">, day {a.document.day ?? "—"}</span></p>{a.document.paragraphs?.map((text, i) => <p key={i} className="break-words">{text}</p>)}{a.document.callToAction?.label && <p className="text-muted-foreground">Button: {a.document.callToAction.label}</p>}</li>)}</ol></details>;
}

function Delivery() {
  const status = useCrmQuery<DeliveryStatus>({ queryKey: ["/api/admin/cro07/status"] });
  return <div data-testid="cro07-status-panel"><Loaded query={status} what="the sending status">{data => <p className="text-sm">Sending from these campaigns is {data.sendingEnabled ? "on" : "off"}. The email service is {data.productionConnected ? "connected" : "not connected"}.</p>}</Loaded></div>;
}

/** Checks a saved list against one campaign and puts it on hold. Each step only works after the one before it. */
function PrepareList({ programs, admin }: { programs: Artifact[]; admin: boolean }) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [programId, setProgramId] = useState(programs[0].id);
  const [cohortRunId, setCohortRunId] = useState("");
  const [cap, setCap] = useState(String(MAX_PEOPLE));
  const [check, setCheck] = useState<Check | null>(null);
  const [asking, setAsking] = useState<"open" | "prepare" | null>(null);
  const n = Number(cap), capProblem = Number.isInteger(n) && n >= 1 && n <= MAX_PEOPLE ? "" : `Enter a number from 1 to ${MAX_PEOPLE}.`, listProblem = cohortRunId && !isId(cohortRunId) ? "That is not a list ID. Copy it from the outreach list." : "";
  const found = !!check && check.summary.eligible + check.summary.blocked + check.summary.deferred > 0;
  const approved = programs.find(p => p.id === programId)?.governance_state !== "review_ready";
  const change = (apply: () => void) => { apply(); setCheck(null); };
  const failed = (error: unknown) => toast({ title: requestProblem(error, "Nothing was changed. Try again."), variant: "destructive" });
  const post = (path: string, body: object) => apiRequest("POST", `/api/admin/cr06/${path}`, { programArtifactId: programId, cohortRunId: cohortRunId.trim(), cap: n, ...body }, { "Idempotency-Key": `cr06-${path}-${crypto.randomUUID()}` });
  const look = useMutation({ mutationFn: async () => (await apiRequest("GET", `/api/admin/cr06/preflight?${new URLSearchParams({ programArtifactId: programId, cohortRunId: cohortRunId.trim(), cap })}`)).json() as Promise<Check>, onSuccess: setCheck, onError: failed });
  const open = useMutation({ mutationFn: () => post("gates", { preflightHash: check!.preflightHash, state: "open", confirmation: "CR06_OPEN_EXACT_VERSION_COHORT", expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString() }), onSuccess: () => toast({ title: "Allowed for one hour" }), onError: failed, onSettled: () => setAsking(null) });
  const prepare = useMutation({ mutationFn: async () => (await post("prepare", { confirmation: "CR06_PREPARE_HELD_SENDING_OFF" })).json() as Promise<{ preparedCount: number }>, onSuccess: data => { toast({ title: `${plural(data.preparedCount, "person", "people")} on hold. Nothing was sent.` }); void qc.invalidateQueries({ queryKey: CATALOG }); }, onError: failed, onSettled: () => setAsking(null) });
  return <div className="max-w-xl space-y-4"><p className="text-sm">Checks a saved list against a campaign and puts the people who may be emailed on hold. Nothing is sent.</p>
    <div className="space-y-1.5"><Label htmlFor="cr06-program">Campaign</Label><select id="cr06-program" value={programId} onChange={e => change(() => setProgramId(e.target.value))} className="block min-h-11 w-full rounded-md border bg-card px-3 text-base">{programs.map(p => <option key={p.id} value={p.id}>{p.document.name ?? p.identity_key}</option>)}</select></div>
    <Field id="cr06-cohort" label="Outreach list ID" value={cohortRunId} onChange={e => change(() => setCohortRunId(e.target.value))} problem={listProblem} autoComplete="off" />
    <Field id="cr06-cap" label="People, at most" type="number" inputMode="numeric" min={1} max={MAX_PEOPLE} value={cap} onChange={e => change(() => setCap(e.target.value))} problem={capProblem} />
    <Button variant="outline" className={BUTTON} disabled={look.isPending || !isId(cohortRunId) || !!capProblem} onClick={() => look.mutate()}>{look.isPending ? "Checking…" : "Check the list"}</Button>
    {check && !found && <p role="status" className="text-sm">Nobody was found on that list. Check the list ID.</p>}
    {check && found && <><Figures items={[{ label: "May be emailed", value: check.summary.eligible }, { label: "Must not be emailed", value: check.summary.blocked }, { label: "Not yet", value: check.summary.deferred }]} />
      {!check.eligible ? <p role="status" className="text-sm">{approved ? "This list cannot be used with this campaign yet." : "Approve the campaign first."}</p> : admin && <div className="flex flex-wrap gap-2"><Button variant="outline" className={BUTTON} disabled={open.isPending} onClick={() => setAsking("open")}>Allow for one hour</Button><Button className={BUTTON} disabled={prepare.isPending} onClick={() => setAsking("prepare")}>Put on hold, ready</Button></div>}</>}
    <ConfirmDialog open={asking === "open"} title="Allow this list for one hour?" description="Lets this exact list be put on hold for this exact campaign during the next hour. The main outreach pause stays on and nothing is sent." confirmLabel="Allow for one hour" busy={open.isPending} onClose={() => setAsking(null)} onConfirm={() => open.mutate()} testId="dialog-cr06-allow" />
    <ConfirmDialog open={asking === "prepare"} title="Put these people on hold, ready?" description={`Up to ${plural(check?.summary.eligible ?? 0, "person", "people")} are saved for this campaign and held. Nothing is sent.`} confirmLabel="Put on hold, ready" busy={prepare.isPending} onClose={() => setAsking(null)} onConfirm={() => prepare.mutate()} testId="dialog-cr06-prepare" />
  </div>;
}
