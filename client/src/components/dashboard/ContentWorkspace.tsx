import { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { Link, useLocation, useSearch } from "wouter";
import { contentWorkspaceState, contentWorkspaceUrl } from "@/lib/crm-destination-state";
import { GuidedPackageWorkspace } from "@/components/communications/GuidedPackageWorkspace";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { plural } from "@shared/crm-format";
import { FinalEmailPreview, type FinalMessagePreview } from "./MessageFinalPreview";

type Group = "current_sfp" | "sales_library" | "merchant_lifecycle" | "history" | "diagnostics";
const GROUPS: Array<{ key: Group; label: string; help: string }> = [
  { key: "current_sfp", label: "Current packages", help: "South Florida campaigns with their paired email sequence. Open one to set it up." },
  { key: "sales_library", label: "Sales library", help: "Reusable sales and education campaigns. Open a draft to change its settings and emails." },
  { key: "merchant_lifecycle", label: "Merchant lifecycle", help: "Onboarding, service and relationship campaigns for existing merchants." },
  { key: "history", label: "History", help: "Replaced or retired content. Read only." },
  { key: "diagnostics", label: "Tests", help: "Content with a test name." },
];

interface Row { assetType: "campaign" | "sequence"; id: number; name: string; status: string | null; steps: number; reason: string; enrollments?: { total: number; active: number; started: number } | null }
interface Overview {
  capturedAt: string;
  currentPackages: Array<{ packageKey: string; vertical: string; campaignId: number; sequenceId: number; contentHash: string; campaignName: string; sequenceName: string; steps: number; stepDays: number[]; startedJourneys: number | null; activeEnrollments: number | null }>;
  groups: Record<Group, Row[]>;
  counts: Record<Group, number> & { campaigns: number; sequences: number; campaignSteps: number; sequenceSteps: number };
  currentPackageCount?: number;
}
interface DraftTouch { family: string; vertical: string; touch: number; day: number; cta: string; subject: string; body: string; resolvedBody: string | null; unresolvedReason: string | null }
interface Drafts { status: string; note: string; families: Array<{ family: string; vertical: string; touches: DraftTouch[] }>; problems: Array<{ family: string; problem: string }> }

const PAGE = 50;

function DraftPreview({ touch }: { touch: DraftTouch }) {
  const preview = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/message-steps/final-preview", { subject: touch.subject, body: touch.resolvedBody!, transport: "sfp_smtp" })).json() as Promise<{ ok: boolean; error: { detail: string } | null; final: FinalMessagePreview | null }>,
  });
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground whitespace-pre-wrap break-words" data-testid={`draft-body-${touch.family}-${touch.touch}`}>{touch.body}</p>
      {touch.unresolvedReason && <p className="text-xs text-destructive">Link unavailable: {touch.unresolvedReason}</p>}
      <Button variant="outline" size="sm" className="min-h-11" disabled={!touch.resolvedBody || preview.isPending} onClick={() => preview.mutate()} data-testid={`button-preview-draft-${touch.family}-${touch.touch}`}>
        {preview.isPending ? "Preparing" : "Preview email"}
      </Button>
      {preview.isError && <p className="text-xs text-destructive">{humanErrorMessage(preview.error, "Could not render preview")}</p>}
      {preview.data && (preview.data.ok && preview.data.final ? <FinalEmailPreview final={preview.data.final} /> : <p className="text-xs text-destructive">{preview.data.error?.detail ?? "Preview failed"}</p>)}
    </div>
  );
}

function RowTable({ rows, group }: { rows: Row[]; group: Group }) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const filtered = useMemo(() => rows.filter((r) => r.name.toLowerCase().includes(q.toLowerCase())), [rows, q]);
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} placeholder="Filter by name" aria-label="Filter by name" data-testid={`input-filter-${group}`} />
      <ul className="divide-y rounded-md border text-sm" data-testid={`table-content-${group}`}>
        {filtered.slice(0, shown).map((r) => (
          <li key={`${r.assetType}-${r.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
            <div className="min-w-0 flex-1 basis-60">
              <p className="break-words font-medium">{r.name}</p>
              <p className="text-xs text-muted-foreground" title={r.reason}>{plainLabel(r.assetType)}, {plainLabel(r.status, "no status").toLowerCase()}, {plural(r.steps, "step")}{r.enrollments ? `, ${countText(r.enrollments.started)} of ${countText(r.enrollments.total)} started` : ""}</p>
            </div>
            <Link className="inline-flex min-h-11 items-center font-medium underline underline-offset-2" href={r.assetType === "campaign" ? `/dashboard/outbound-center?tab=campaigns&reviewCampaign=${r.id}` : `/dashboard/outbound-center?tab=sequences&reviewSequence=${r.id}`} data-testid={`link-open-${r.assetType}-${r.id}`}>Open<span className="sr-only"> {r.name}</span></Link>
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">{!filtered.length ? (q ? "Nothing matches that name." : "Nothing in this group.") : plural(filtered.length, "item") + (filtered.length > shown ? `, showing ${shown}` : "")}</p>
      {filtered.length > shown && <Button variant="outline" className="min-h-11" onClick={() => setShown((n) => n + PAGE)}>Show more</Button>}
    </div>
  );
}

export function ContentWorkspace({ canView, canPublish = false }: { canView: boolean; canPublish?: boolean }) {
  // Group and opened package are URL selectors: a user choice is a new history entry, Back restores the previous one,
  // and a duplicate or unknown value falls back and says so. Unrelated query parameters and the hash are kept.
  const search = useSearch();
  const [path, navigate] = useLocation();
  const sel = contentWorkspaceState(search);
  const tab: Group = sel.group;
  const overview = useQuery<Overview>({ queryKey: ["/api/content-workspace/overview"], enabled: canView });
  const drafts = useQuery<Drafts>({ queryKey: ["/api/content-workspace/premium-drafts"], enabled: canView });
  if (!canView) return null;
  const go = (selection: { content?: string | null; package?: string | null }) => navigate(contentWorkspaceUrl(path, search, window.location.hash, selection));
  const onTab = (v: string) => go({ content: v, package: null });
  const o = overview.data;
  return (
    <Card data-testid="card-content-workspace">
      <CardHeader>
        <CardTitle>Campaign and sequence content</CardTitle>
        <CardDescription>
          Set up campaigns and their emails. Nothing here starts a campaign or sends anything. Only administrators can publish.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {sel.issues.length > 0 && <p role="status" className="rounded-md border bg-muted/40 px-3 py-2 text-sm" data-testid="content-selection-issue">{sel.issues[0].reason}</p>}
        {overview.isLoading ? <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
          : !o ? <ReadProblem error={overview.error} subject="The content list" onRetry={() => void overview.refetch()} retrying={overview.isFetching} testId="content-overview-error" />
          : (
            <Tabs value={tab} onValueChange={onTab}>
              <ReadAge asOf={o.capturedAt} refreshing={overview.isFetching} failed={overview.isError} onRefresh={() => void overview.refetch()} testId="content-overview-age" />
              <TabsList className="flex h-auto flex-wrap justify-start gap-1">
                {GROUPS.map((g) => (
                  <TabsTrigger key={g.key} value={g.key} className="min-h-11" data-testid={`tab-content-${g.key}`}>
                    {g.label} ({g.key === "current_sfp" ? o.currentPackageCount ?? o.currentPackages.length : o.counts[g.key]})
                  </TabsTrigger>
                ))}
              </TabsList>
              {GROUPS.map((g) => (
                <TabsContent key={g.key} value={g.key} className="space-y-3">
                  <p className="text-sm text-muted-foreground">{g.help}</p>
                  {g.key === "current_sfp" ? (
                    <div className="space-y-4">
                      {o.currentPackages.length === 0
                        ? <p className="text-sm text-muted-foreground" data-testid="text-no-current-packages">No package is set up yet.</p>
                        : <ul className="divide-y rounded-md border text-sm" data-testid="table-current-packages">
                          {o.currentPackages.map((p) => {
                            let run = 0;
                            const cumulativeDays = p.stepDays.map((d, i) => (i === 0 ? 0 : (run += d)));
                            return (
                            <li key={p.packageKey} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
                              <div className="min-w-0 flex-1 basis-60">
                                <p className="font-medium">{p.vertical}</p>
                                <p className="text-xs text-muted-foreground">{cumulativeDays.length ? `${plural(cumulativeDays.length, "email")} on days ${cumulativeDays.join(", ")}` : "No emails yet"}. {p.startedJourneys === null ? "Journeys not visible to you" : p.startedJourneys > 0 ? `${plural(p.startedJourneys, "journey")} started, so published emails are protected` : "No journeys started"}</p>
                              </div>
                              {canPublish
                                ? <Button size="sm" variant="outline" className="min-h-11" onClick={() => go({ package: p.packageKey })} aria-pressed={sel.package === p.packageKey} data-testid={`button-open-content-${p.packageKey}`}>{sel.package === p.packageKey ? "Opened" : "Set up"}</Button>
                                : <Link className="inline-flex min-h-11 items-center font-medium underline underline-offset-2" href={`/dashboard/outbound-center?tab=campaigns&reviewCampaign=${p.campaignId}`}>Open</Link>}
                            </li>);
                          })}</ul>}
                      {sel.package && (
                        <GuidedPackageWorkspace key={sel.package} packageKey={sel.package} canPublish={canPublish}
                          families={drafts.data?.families.map((f) => ({ family: f.family, vertical: f.vertical, touches: f.touches.map((t) => ({ touch: t.touch, day: t.day, subject: t.subject, body: t.body })) })) ?? []}
                          onClose={() => go({ package: null })} />
                      )}
                      <div className="space-y-2" data-testid="premium-drafts">
                        <p className="text-sm font-medium">Suggested email drafts</p>
                        <p className="text-sm text-muted-foreground">Open a package above and choose "Load as editable draft" to use one. Nothing changes until an administrator publishes it.</p>
                        {drafts.isLoading && <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />}
                        {drafts.isError && !drafts.data && <ReadProblem error={drafts.error} subject="The email drafts" onRetry={() => void drafts.refetch()} retrying={drafts.isFetching} testId="content-drafts-error" />}
                        {drafts.data?.problems.length ? <p className="text-xs text-destructive">{plural(drafts.data.problems.length, "problem")} found in these drafts.</p> : null}
                        {drafts.data?.families.map((f) => (
                          <details key={f.family} className="rounded-md border p-3" data-testid={`draft-family-${f.family}`}>
                            <summary className="cursor-pointer text-sm font-medium min-h-11 flex items-center">{f.vertical} <span className="ml-2 text-xs text-muted-foreground">{plural(f.touches.length, "email")}</span></summary>
                            <div className="space-y-4 pt-2">
                              {f.touches.map((t) => (
                                <div key={t.touch} className="space-y-1 border-t pt-2 first:border-t-0 first:pt-0">
                                  <p className="text-sm">Email {t.touch}, day {t.day}: <span className="font-medium">{t.subject}</span></p>
                                  <DraftPreview touch={t} />
                                </div>
                              ))}
                            </div>
                          </details>
                        ))}
                      </div>
                    </div>
                  ) : <RowTable rows={o.groups[g.key]} group={g.key} />}
                </TabsContent>
              ))}
            </Tabs>
          )}
      </CardContent>
    </Card>
  );
}

/** Canonical entrance used by the Campaigns and Sequences tabs: collapsed by default, open when the URL names a group or package. */
export function ContentWorkspaceEntrance() {
  const { user } = useAuth();
  const search = useSearch();
  const requested = contentWorkspaceState(search).requested;
  const [open, setOpen] = useState(requested);
  const role = user?.role;
  if (role !== "admin" && role !== "manager") return null;
  return (
    <section className="space-y-2" data-testid="content-workspace-entrance">
      <Button variant="outline" className="min-h-11" aria-expanded={open || requested} onClick={() => setOpen((v) => !v)} data-testid="button-toggle-content-workspace">
        {open || requested ? "Hide content workspace" : "Open content workspace"}
      </Button>
      {(open || requested) && <ContentWorkspace canView canPublish={role === "admin"} />}
    </section>
  );
}
