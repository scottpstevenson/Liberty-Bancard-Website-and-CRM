import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Pause, Play, Search } from "lucide-react";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useRetainedLocalIntent } from "@/hooks/use-retained-local-intent";
import { useToast } from "@/hooks/use-toast";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { isGovernedSequence } from "@/lib/sequence-activation";
import { formatAge, plural } from "@shared/crm-format";
import { MobileHeader } from "./mobile-parts";

type Sequence = { id: number; name: string; status: string; totalSteps: number; enrollmentCount?: number; version?: number; sequenceFamily?: string | null; eligibleConsentTiers?: string[] | null; canEdit?: boolean };
type Coverage = { id: number; enrolled?: number; completed?: number; totalSteps?: number; lastEnrolledAt?: string | null };
const FILTERS = [["all", "All"], ["active", "Active"], ["paused", "Paused"], ["draft", "Draft"]] as const;

export default function MobileSequences() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [filterStatus, setFilterStatus] = useState<(typeof FILTERS)[number][0]>("all");
  const [changing, setChanging] = useState<Sequence | null>(null);
  const [problem, setProblem] = useState("");
  // The server refuses everyone else, so a rep is told so instead of being shown an empty list.
  const allowed = user?.role === "admin" || user?.role === "manager";

  const { data: sequences, isLoading, isError, refetch } = useCrmQuery<Sequence[]>({
    queryKey: ["/api/sequences", "all"], staleTime: 120_000, enabled: allowed,
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/sequences?scope=all", undefined, undefined, signal)).json(),
  });
  const { data: coverage } = useCrmQuery<Coverage[]>({ queryKey: ["/api/sequences/vertical-coverage"], staleTime: 300_000, enabled: user?.role === "admin" });
  const coverageOf = new Map((Array.isArray(coverage) ? coverage : []).map((row) => [row.id, row]));

  const intents = useRetainedLocalIntent();
  const toggle = useMutation({
    // The same command the desktop page uses: it carries the version on screen, so a change made elsewhere is refused, not overwritten.
    mutationFn: async (seq: Sequence) => {
      if (!seq.version) throw new Error("Reload the page, then try again.");
      await apiRequest("PUT", `/api/sequences/${seq.id}/toggle-status`, intents.payload(`toggle:${seq.id}`, { expectedVersion: seq.version }));
      intents.accepted(`toggle:${seq.id}`);
    },
    onSuccess: (_result, seq) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      setChanging(null);
      toast({ title: seq.status === "active" ? "Sequence paused" : "Sequence activated" });
    },
    onError: (error: Error) => setProblem(getApiErrorMessage(error, "The sequence was not changed. Check your connection, then try again.")),
  });

  const all = sequences ?? [];
  const query = search.trim().toLowerCase();
  const shown = all.filter((s) => (!query || s.name.toLowerCase().includes(query)) && (filterStatus === "all" || s.status === filterStatus));
  const turningOff = changing?.status === "active";
  // These start adding contacts as soon as they are active, so the desktop page asks for a three-point check first. The phone sends people there.
  const needsReview = !!changing && !turningOff && isGovernedSequence(changing);

  return (
    <div>
      <MobileHeader title="Sequences" back="More" onBack={() => setLocation("/mobile/more")}>
        {allowed && <>
          <div className="relative mt-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input type="search" aria-label="Search sequences" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search sequences" data-testid="input-search-sequences" />
          </div>
          <div className="mt-2 grid grid-cols-4 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Show sequences">
            {FILTERS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filterStatus === key} onClick={() => setFilterStatus(key)} data-testid={`filter-sequence-${key}`}
                className={`min-h-11 rounded-md px-1 text-xs font-medium ${filterStatus === key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
                <span className="block text-sm font-semibold tabular-nums">{!sequences ? "–" : key === "all" ? all.length : all.filter((s) => s.status === key).length}</span>{label}
              </button>
            ))}
          </div>
        </>}
      </MobileHeader>

      {!allowed ? (
        <p className="p-4 text-sm" role="status">Only managers and administrators can open sequences. Ask your manager if a contact needs to be added to one.</p>
      ) : isLoading ? (
        <div className="space-y-3 p-4" role="status" aria-label="Loading sequences">{[1, 2, 3].map((n) => <div key={n} className="h-24 animate-pulse rounded-lg bg-muted" />)}</div>
      ) : isError ? (
        <p className="m-4 rounded-lg border p-4 text-sm" role="alert">Sequences could not be loaded. <button type="button" className="min-h-11 font-medium underline" onClick={() => void refetch()}>Try again</button></p>
      ) : shown.length === 0 ? (
        <p className="px-4 py-12 text-center text-sm text-muted-foreground" role="status">
          {all.length === 0 ? "No sequences yet. Create one in the desktop view." : query ? `No sequences match "${search.trim()}".` : `No ${filterStatus} sequences.`}
        </p>
      ) : (
        <ul className="divide-y bg-card">
          {shown.map((seq) => {
            const cov = coverageOf.get(seq.id);
            const steps = seq.totalSteps || cov?.totalSteps || 0, enrolled = cov?.enrolled ?? seq.enrollmentCount;
            const facts = [steps ? plural(steps, "step") : "No steps yet", enrolled ? `${plural(enrolled, "contact")} added` : enrolled === 0 ? "no contacts yet" : null,
              cov?.completed ? `${cov.completed.toLocaleString("en-US")} finished` : null, cov?.lastEnrolledAt ? `last added ${formatAge(cov.lastEnrolledAt).toLowerCase()} ago` : null].filter(Boolean);
            return (
              <li key={seq.id} className="flex items-center gap-3 px-4 py-3" data-testid={`row-sequence-${seq.id}`}>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-sm font-medium">{seq.name}</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{facts.join(", ")}</p>
                  <Badge variant={seq.status === "active" ? "default" : "outline"} className="mt-1.5">{plainLabel(seq.status)}</Badge>
                </div>
                {seq.canEdit === false ? <span className="shrink-0 text-xs text-muted-foreground">View only</span> : seq.status !== "draft" && (
                  <Button type="button" variant="outline" className="min-h-11 shrink-0" aria-label={`${seq.status === "active" ? "Pause" : "Activate"} ${seq.name}`} data-testid={`button-toggle-sequence-${seq.id}`}
                    onClick={() => { setProblem(""); setChanging(seq); }}>
                    {seq.status === "active" ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}{seq.status === "active" ? "Pause" : "Activate"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog open={!!changing} testId="mobile-dialog-sequence" title={`${turningOff ? "Pause" : "Activate"} "${changing?.name ?? ""}"?`}
        description={turningOff ? "Contacts in this sequence get no more messages from it until you activate it again."
          : needsReview ? "This sequence starts adding contacts as soon as it is active. Activate it in the desktop view, where you can check its steps and who it may contact first."
          : "Contacts in this sequence can get its messages again. Nothing is sent while outreach is paused."}
        confirmLabel={turningOff ? "Pause sequence" : needsReview ? "Open desktop view" : "Activate sequence"} busy={toggle.isPending} problem={problem}
        onConfirm={() => {
          if (!changing) return;
          if (needsReview) { localStorage.setItem("prefer_desktop", "true"); window.location.href = "/dashboard/sequences"; return; }
          setProblem(""); toggle.mutate(changing);
        }} onClose={() => setChanging(null)} />
    </div>
  );
}
