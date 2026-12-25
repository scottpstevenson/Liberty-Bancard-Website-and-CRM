import { humanErrorMessage } from "@/lib/api-error";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LockKeyhole, RefreshCw } from "lucide-react";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { plainLabel } from "@/lib/plain-label";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CatalogTruthPanel, describeCr06Programs, describeCr06ObjectClasses } from "@/components/dashboard/CatalogTruthPanel";

type Manifest = {
  manifestVersion: string;
  manifestHash: string;
  counts: { programs: number; sequences: number; contents: number; manualTasks: number };
  dispatchAvailable: boolean;
};

type Cro07Status = {
  codeComplete: boolean;
  productionConnected: boolean;
  sendingEnabled: boolean;
  outreach: string;
  authorized: boolean;
  message: string;
};

type Cro07TaxonomyEntry = {
  version: number;
  canonical_event: string;
  aliases: string[] | null;
};

type Catalog = {
  governed: Array<{
    id: string;
    identityKey: string;
    artifactKind: string;
    governanceState: string;
    preparationState: string;
    contentHash: string;
    document: { name?: string; audience?: string };
  }>;
  legacy: { campaigns: Array<{ catalogClass?: string }>; sequences: Array<{ catalogClass?: string }> };
};

const PROGRAM_STATE: Record<string, string> = {
  review_ready: "Ready for review",
  approved_inactive: "Approved, not in use",
  not_prepared: "No group prepared",
  building: "Preparing a group",
  ready_held: "A group is prepared and on hold",
  superseded: "Replaced by a newer version",
};

/** The server sends these rows with the database's own column names; reading them by any other name showed "No pilot programs" after a load that worked. */
export function readCr06Programs(body: { governed: Array<Record<string, any>>; legacy: Catalog["legacy"] }): Catalog {
  return {
    legacy: body.legacy,
    governed: body.governed.map((row) => ({
      id: row.id,
      identityKey: row.identity_key,
      artifactKind: row.artifact_kind,
      governanceState: row.governance_state,
      preparationState: row.preparation_state,
      contentHash: row.content_hash,
      document: row.document ?? {},
    })),
  };
}

async function jsonRequest(method: string, url: string, body?: unknown, idempotencyKey?: string) {
  const response = await apiRequest(method, url, body, idempotencyKey ? { "Idempotency-Key": idempotencyKey } : undefined);
  return response.json();
}

function commandKey(prefix: string) {
  return `${prefix}-${crypto.randomUUID()}`;
}

/** The server refuses larger groups. */
const MAX_PEOPLE = 250;
const isId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export default function Cr06Governance() {
  const queryClient = useQueryClient();
  const [programId, setProgramId] = useState("");
  const [cohortRunId, setCohortRunId] = useState("");
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";
  const [capText, setCapText] = useState(String(MAX_PEOPLE));
  const cap = Number(capText);
  const capValid = Number.isInteger(cap) && cap >= 1 && cap <= MAX_PEOPLE;
  const [confirming, setConfirming] = useState<{ step: "load" | "allow" | "prepare" } | { step: "approve"; program: Catalog["governed"][number] } | null>(null);
  const [preflight, setPreflight] = useState<any>(null);
  // A check is only good for the exact program, group and size it was run on.
  const recheck = (apply: () => void) => { apply(); setPreflight(null); setAllowed(false); };
  const [allowed, setAllowed] = useState(false);
  const [lastResult, setLastResult] = useState<any>(null);

  const manifest = useQuery<Manifest>({
    queryKey: ["/api/admin/cr06/manifest"],
  });
  const catalog = useQuery<Parameters<typeof readCr06Programs>[0], Error, Catalog>({
    queryKey: ["/api/admin/cr06/catalog"],
    select: readCr06Programs,
  });
  const cro07Status = useQuery<Cro07Status>({
    queryKey: ["/api/admin/cro07/status"],
  });
  const cro07Taxonomy = useQuery<Cro07TaxonomyEntry[]>({
    queryKey: ["/api/admin/cro07/taxonomy"],
  });
  const programs = useMemo(
    () => catalog.data?.governed.filter((artifact) => artifact.artifactKind === "program") ?? [],
    [catalog.data],
  );

  const rollout = useMutation({
    mutationFn: (dryRun: boolean) => jsonRequest("POST", "/api/admin/cr06/rollout", { dryRun }),
    onSuccess: async (data, dryRun) => {
      setLastResult(data);
      setConfirming(null);
      toast(dryRun
        ? { title: "Checked. Nothing was changed.", description: data.toCreate > 0 ? `Loading would add ${plural(data.toCreate, "item")}.` : "Everything is already loaded." }
        : { title: "Pilot programs loaded", description: "They still need approval. Nothing was sent." });
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/cr06/catalog"] });
    },
  });
  const approve = useMutation({
    mutationFn: (program: Catalog["governed"][number]) => jsonRequest("POST", `/api/admin/cr06/programs/${program.id}/approve`, {
      expectedHash: program.contentHash,
      confirmation: "CR06_APPROVE_EXACT_IMMUTABLE_PACKAGE",
    }),
    onSuccess: async (data) => {
      setLastResult(data);
      setConfirming(null);
      toast({ title: "Program approved", description: "Nothing was sent." });
      await queryClient.invalidateQueries({ queryKey: ["/api/admin/cr06/catalog"] });
    },
  });
  const runPreflight = useMutation({
    mutationFn: () => jsonRequest("GET", `/api/admin/cr06/preflight?programArtifactId=${encodeURIComponent(programId)}&cohortRunId=${encodeURIComponent(cohortRunId.trim())}&cap=${cap}`),
    onSuccess: (data) => {
      setPreflight(data);
      setLastResult(data);
    },
  });
  const gate = useMutation({
    mutationFn: () => jsonRequest("POST", "/api/admin/cr06/gates", {
      programArtifactId: programId,
      cohortRunId: cohortRunId.trim(),
      preflightHash: preflight.preflightHash,
      cap,
      state: "open",
      confirmation: "CR06_OPEN_EXACT_VERSION_COHORT",
      expiresAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    }, commandKey("cr06-gate")),
    onSuccess: (data) => { setLastResult(data); setAllowed(true); setConfirming(null); toast({ title: "Group allowed for 1 hour", description: "You can prepare it now. Nothing was sent." }); },
  });
  const prepare = useMutation({
    mutationFn: () => jsonRequest("POST", "/api/admin/cr06/prepare", {
      programArtifactId: programId,
      cohortRunId: cohortRunId.trim(),
      cap,
      confirmation: "CR06_PREPARE_HELD_SENDING_OFF",
    }, commandKey("cr06-prepare")),
    onSuccess: (data) => { setLastResult(data); setConfirming(null); toast({ title: "Group prepared", description: `${plural(data.preparedCount ?? 0, "person", "people")} prepared and on hold. Nothing was sent.` }); },
  });

  const busy = rollout.isPending || approve.isPending || runPreflight.isPending || gate.isPending || prepare.isPending;
  const error = rollout.error || approve.error || runPreflight.error || gate.error || prepare.error;

  const retry = () => { rollout.reset(); approve.reset(); runPreflight.reset(); gate.reset(); prepare.reset(); };
  const open = (next: NonNullable<typeof confirming>) => { retry(); setConfirming(next); };
  const missing = !programId ? "Choose a program first." : !isId(cohortRunId.trim()) ? "Enter the full group reference." : !capValid ? `Enter a whole number from 1 to ${MAX_PEOPLE}.` : null;
  const status = cro07Status.data;
  const problem = error ? humanErrorMessage(error) : undefined;

  return (
    <div className="space-y-4" data-testid="cr06-governance">
      <Alert>
        <LockKeyhole className="h-4 w-4" />
        <AlertTitle>Sending is off</AlertTitle>
        <AlertDescription>Here you can approve programs and get a group of people ready. Nothing on this page sends a message.</AlertDescription>
      </Alert>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Pilot programs</CardTitle>
          <CardDescription>Ready-made campaigns for chosen industries. Each needs approval before a group can be prepared for it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {programs.length === 0 || catalog.error || catalog.isLoading ? (
            <p className="text-sm text-muted-foreground" data-testid="cr06-programs-state">
              {describeCr06Programs({ programs: programs.length, error: catalog.error as Error | null, loading: catalog.isLoading })}
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {programs.map((program) => (
                <li key={program.id} className="flex flex-col gap-2 p-3 md:flex-row md:items-center md:justify-between">
                  <div>
                    <p className="text-sm font-medium">{program.document.name ?? "Program without a name"}</p>
                    <p className="text-xs text-muted-foreground">{program.document.audience}</p>
                    <p className="text-xs text-muted-foreground">{PROGRAM_STATE[program.governanceState] ?? plainLabel(program.governanceState)}. {PROGRAM_STATE[program.preparationState] ?? plainLabel(program.preparationState)}.</p>
                  </div>
                  {program.governanceState === "review_ready" && isAdmin && (
                    <Button size="sm" className="min-h-11 self-start md:min-h-9" disabled={busy} onClick={() => open({ step: "approve", program })}>Approve program</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {manifest.data && (
            <p className="text-sm text-muted-foreground">
              The full set has {plural(manifest.data.counts.programs, "program")}, {plural(manifest.data.counts.sequences, "sequence")}, {plural(manifest.data.counts.contents, "email")} and {plural(manifest.data.counts.manualTasks, "call task")}.
            </p>
          )}
          {manifest.isError && <p role="alert" className="text-sm text-destructive">The list of ready-made programs could not be loaded. Reload the page to try again.</p>}
          {isAdmin ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" disabled={busy || !manifest.data} onClick={() => { retry(); rollout.mutate(true); }}>See what would be added</Button>
              <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" disabled={busy || !manifest.data} onClick={() => open({ step: "load" })}>Load programs</Button>
            </div>
          ) : <p className="text-sm text-muted-foreground">Only an administrator can load or approve programs.</p>}
          <p className="text-xs text-muted-foreground">All campaigns and sequences. {describeCr06ObjectClasses(catalog.data?.legacy)}</p>
          <TechnicalDetails label="Technical details" testId="governance-programs-technical" text={[manifest.data && `${manifest.data.manifestVersion}\n${manifest.data.manifestHash}`, ...programs.map((p) => `${p.document.name ?? p.identityKey}: ${p.id}, ${p.governanceState}, ${p.preparationState}`)].filter(Boolean).join("\n")} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Prepare a group</CardTitle>
          <CardDescription>Match an approved program to a group of up to {MAX_PEOPLE} people. They are put on hold, not contacted.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 md:grid-cols-[1fr_1fr_140px]">
            <div className="space-y-1">
              <Label htmlFor="cr06-program">Program</Label>
              <Select value={programId} onValueChange={(value) => recheck(() => setProgramId(value))} disabled={programs.length === 0}>
                <SelectTrigger id="cr06-program" className="h-11 md:h-9"><SelectValue placeholder={programs.length === 0 ? "No programs loaded" : "Choose a program"} /></SelectTrigger>
                <SelectContent>{programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.document.name ?? p.identityKey}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cr06-cohort">Group reference</Label>
              <Input id="cr06-cohort" value={cohortRunId} autoComplete="off" aria-describedby="cr06-cohort-help" onChange={(event) => recheck(() => setCohortRunId(event.target.value))} />
              <p id="cr06-cohort-help" className="text-xs text-muted-foreground">The long code an administrator gets when a group is locked.</p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="cr06-cap">People, at most</Label>
              <Input id="cr06-cap" type="number" inputMode="numeric" min={1} max={MAX_PEOPLE} value={capText} aria-invalid={!capValid} onChange={(event) => recheck(() => setCapText(event.target.value))} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="min-h-11 md:min-h-9" disabled={busy || !!missing} aria-describedby="cr06-next-step" onClick={() => { retry(); runPreflight.mutate(); }}>
              <RefreshCw className={`mr-2 h-4 w-4 ${runPreflight.isPending ? "animate-spin" : ""}`} aria-hidden /> Check this group
            </Button>
            {isAdmin && <>
              <Button variant="outline" className="min-h-11 md:min-h-9" disabled={busy || !preflight?.eligible} aria-describedby="cr06-next-step" onClick={() => open({ step: "allow" })}>Allow for 1 hour</Button>
              <Button className="min-h-11 md:min-h-9" disabled={busy || !preflight?.eligible} aria-describedby="cr06-next-step" onClick={() => open({ step: "prepare" })}>Prepare and hold</Button>
            </>}
          </div>
          <p id="cr06-next-step" className="text-sm text-muted-foreground" role="status">
            {missing ?? (!preflight ? "Check the group first. This changes nothing." : !preflight.cohort ? "No group has this reference. Check it and try again."
              : !preflight.eligible ? "This group cannot be prepared. Nobody in it passes every rule."
              : !isAdmin ? "This group passes. An administrator can prepare it." : allowed ? "This group is allowed for 1 hour. Prepare it next." : "This group passes. Allow it for 1 hour, then prepare it.")}
          </p>
          {preflight && (
            <dl className="grid grid-cols-3 gap-2">
              {([["Can be prepared", preflight.summary.eligible], ["Blocked", preflight.summary.blocked], ["Left for later", preflight.summary.deferred]] as const).map(([label, value]) => (
                <div key={label} className="rounded-md border p-3"><dd className="text-xl font-semibold">{value}</dd><dt className="text-xs text-muted-foreground">{label}</dt></div>
              ))}
            </dl>
          )}
          {lastResult?.statusLabel && (
            <p className="text-sm" role="status">{plural(lastResult.preparedCount ?? 0, "person", "people")} prepared and on hold. Nothing was sent.</p>
          )}
          {problem && !confirming && (
            <Alert variant="destructive">
              <AlertTitle>Nothing was changed</AlertTitle>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          )}
          <TechnicalDetails label="Technical details" testId="governance-result-technical" text={lastResult ? JSON.stringify(lastResult, null, 2) : null} />
        </CardContent>
      </Card>

      <CatalogTruthPanel />

      <Card data-testid="cro07-status-panel">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Email delivery</CardTitle>
          <CardDescription>Whether approved groups could be sent at all.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {status ? (
            <ul className="space-y-1 text-sm">
              <li>{status.productionConnected ? "The email service is connected." : "The email service is not connected."}</li>
              <li>{status.sendingEnabled ? "Sending is switched on." : "Sending is switched off."}</li>
              <li>{status.authorized ? "Sending has been approved." : "Nobody has approved sending."}</li>
            </ul>
          ) : cro07Status.isError ? (
            <p className="text-sm" role="alert">The delivery status could not be loaded. Sending stays off.</p>
          ) : (
            <p className="text-sm text-muted-foreground" role="status">Loading the delivery status…</p>
          )}
          <TechnicalDetails label="Technical details" testId="governance-delivery-technical" text={status ? [`Outreach: ${status.outreach}`, `Code complete: ${status.codeComplete ? "yes" : "no"}`, status.message,
            cro07Taxonomy.data && `Event list version ${cro07Taxonomy.data[0]?.version ?? 1}, ${cro07Taxonomy.data.length} events`].filter(Boolean).join("\n") : null} />
        </CardContent>
      </Card>

      <ConfirmDialog open={confirming?.step === "load"} title="Load the pilot programs?" description="This adds the programs, their emails and call tasks for review. Nobody is enrolled and nothing is sent."
        confirmLabel="Load programs" busy={rollout.isPending} problem={problem} onClose={() => setConfirming(null)} onConfirm={() => rollout.mutate(false)} testId="dialog-load-programs" />
      <ConfirmDialog open={confirming?.step === "approve"} title={`Approve ${confirming?.step === "approve" ? confirming.program.document.name ?? "this program" : "this program"}?`} description="Its emails and sequence are locked as they are now. Nothing is sent."
        confirmLabel="Approve program" busy={approve.isPending} problem={problem} onClose={() => setConfirming(null)} onConfirm={() => { if (confirming?.step === "approve") approve.mutate(confirming.program); }} testId="dialog-approve-program" />
      <ConfirmDialog open={confirming?.step === "allow"} title="Allow this group for 1 hour?" description={`Only this program and this group can be prepared, until ${formatBusinessDateTime(new Date(Date.now() + 60 * 60 * 1000))}. Outreach stays paused.`}
        confirmLabel="Allow for 1 hour" busy={gate.isPending} problem={problem} onClose={() => setConfirming(null)} onConfirm={() => gate.mutate()} testId="dialog-allow-group" />
      <ConfirmDialog open={confirming?.step === "prepare"} title={`Prepare up to ${cap} people?`} description="They are put on hold for this program. Nothing is sent, and sending stays off."
        confirmLabel="Prepare and hold" busy={prepare.isPending} problem={problem} onClose={() => setConfirming(null)} onConfirm={() => prepare.mutate()} testId="dialog-prepare-group" />
    </div>
  );
}
