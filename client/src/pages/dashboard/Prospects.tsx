import { useIsMobile } from "@/hooks/use-mobile";
import { LEAD_STEP_OPTIONS, leadNextStep } from "@/lib/lead-next-step";
import { DetailList, DisclosureRow } from "@/components/crm/DisclosureRow";
import { formatBusinessDate, NOT_RECORDED, plural } from "@shared/crm-format";
import { countText, plainLabel } from "@/lib/plain-label";
import { EmailLink, PhoneLink } from "@/components/crm/ReachLinks";
import { ApiRequestError, describeReadError, humanErrorMessage } from "@/lib/api-error";
import { useState, useCallback, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useCrmQuery, useCrmActorIdentity } from "@/hooks/use-crm-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { Search, Sparkles, Loader2, UserPlus, Users, RefreshCw } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { PageReads } from "@/components/crm/ReadAge";
import { useSearch as useLocationSearch } from "wouter";
import DashboardErrorState from "@/components/DashboardErrorState";
import type { Prospect, ProspectList } from "@shared/schema";

function getStatusBadgeClass(status: string | null | undefined) {
  switch (status) {
    case "enriched":    return "bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800";
    case "contacted":   return "bg-green-100 text-green-800 border-green-200 dark:bg-green-900/30 dark:text-green-300 dark:border-green-800";
    case "qualified":   return "bg-purple-100 text-purple-800 border-purple-200 dark:bg-purple-900/30 dark:text-purple-300 dark:border-purple-800";
    case "do_not_contact": return "bg-red-100 text-red-800 border-red-200 dark:bg-red-900/30 dark:text-red-300 dark:border-red-800";
    default:            return "bg-gray-100 text-gray-800 border-gray-200 dark:bg-gray-900/30 dark:text-gray-300 dark:border-gray-800";
  }
}

const STATUS_LABEL: Record<string, string> = { raw: "New", campaign_assigned: "Matched to a campaign" };
const statusLabel = (status: string | null | undefined) => STATUS_LABEL[status ?? "raw"] ?? plainLabel(status);
/** Either mark counts: a prospect can carry the flag while its status still says something else. */
const isBlocked = (prospect: Prospect) => prospect.doNotContact === true || prospect.status === "do_not_contact";
const isHotAndOpen = (p: Prospect) => (p.score === "hot" || p.qualificationScore === "A") && p.status !== "converted" && !p.contactId;
const isUnreachable = (p: Prospect) => (p.score === "hot" || p.score === "warm") && !p.phone && (!p.email || p.email.includes("placeholder.com"));
const canConvert = (p: Prospect) => p.status !== "converted" && !p.contactId;
const ownerName = (p: Prospect) => [p.ownerFirstName, p.ownerLastName].filter(Boolean).join(" ");
const isMatchable = (p: Prospect) => Boolean(p.score) && !["campaign_assigned", "converted", "do_not_contact"].includes(p.status ?? "") && !p.doNotContact;
const missing = <span className="text-sm text-muted-foreground">{NOT_RECORDED}</span>;

/** Why a prospect could not become a contact. */
function convertProblem(error: unknown): string {
  if (error instanceof ApiRequestError && error.code === "readiness_below_threshold")
    return "This prospect needs more details first. Add an email, phone, owner name or industry, then try again.";
  return humanErrorMessage(error);
}

const PAGE_SIZE = 50;

export default function Prospects() {
  // A search result opens this list already narrowed to the lead it named.
  const linkedSearch = new URLSearchParams(useLocationSearch()).get("leadSearch") ?? "";
  const [searchInput, setSearchInput]     = useState(linkedSearch);
  const [searchTerm, setSearchTerm]       = useState(linkedSearch.trim());
  useEffect(() => { if (linkedSearch) setSearchInput(linkedSearch); }, [linkedSearch]);
  const [selectedListId, setSelectedListId] = useState<string>("all");
  const [scoreSort, setScoreSort]         = useState<"none" | "asc" | "desc">("none");
  const [filterVertical, setFilterVertical] = useState<string>("all");
  const [filterScore, setFilterScore]     = useState<string>("all");
  const [page, setPage]                   = useState(0);

  // ── Bulk selection ─────────────────────────────────────────────────────────
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const { toast } = useToast();
  const isWide = !useIsMobile(1024);
  const actorIdentity = useCrmActorIdentity();

  // Search is debounced and executed on the server across the whole table.
  useEffect(() => {
    const timer = setTimeout(() => setSearchTerm(searchInput.trim()), 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // A filter, search, list or actor change resets the page and drops any
  // selection so a stale selection can never act on rows no longer in view.
  useEffect(() => {
    setPage(0);
    setSelectedIds(new Set());
  }, [searchTerm, selectedListId, filterVertical, filterScore, scoreSort, actorIdentity]);

  const prospectParams = new URLSearchParams();
  if (selectedListId !== "all") prospectParams.set("listId", selectedListId);
  if (searchTerm) prospectParams.set("search", searchTerm);
  if (filterVertical !== "all") prospectParams.set("vertical", filterVertical);
  if (filterScore !== "all") prospectParams.set("score", filterScore);
  if (scoreSort !== "none") prospectParams.set("scoreSort", scoreSort);
  prospectParams.set("limit", String(PAGE_SIZE));
  prospectParams.set("offset", String(page * PAGE_SIZE));

  const prospectsRead =
    useCrmQuery<{ data: Prospect[]; total: number; limit: number; offset: number }>({
      queryKey: ["/api/prospects", prospectParams.toString()],
      queryFn: async ({ signal }) => {
        const res = await apiRequest("GET", `/api/prospects?${prospectParams.toString()}`, undefined, undefined, signal);
        return res.json();
      },
    });
  const { data: prospectsResult, isLoading: prospectsLoading, isError: prospectsError, refetch: refetchProspects } = prospectsRead;
  const prospects = prospectsResult?.data;
  const serverTotal = prospectsResult?.total ?? 0;
  const lastPage = Math.max(0, Math.ceil(serverTotal / PAGE_SIZE) - 1);
  useEffect(() => {
    // The filtered total can shrink between reads; never sit on an empty page past the end.
    if (prospectsResult && page > lastPage) setPage(lastPage);
  }, [prospectsResult, page, lastPage]);

  const { data: prospectLists } = useCrmQuery<ProspectList[]>({ queryKey: ["/api/prospect-lists"] });

  // Verticals come from the whole table, not only the loaded page.
  const { data: verticalsResult } = useCrmQuery<{ verticals: string[] }>({
    queryKey: ["/api/prospects/verticals", selectedListId],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/prospects/verticals${selectedListId !== "all" ? `?listId=${selectedListId}` : ""}`, undefined, undefined, signal);
      return res.json();
    },
  });
  const verticals = verticalsResult?.verticals ?? [];

  const hotAndOpen = (prospects ?? []).filter(isHotAndOpen);
  const matchable = (prospects ?? []).filter(isMatchable);
  const [confirming, setConfirming] = useState<"match" | "convert" | null>(null);

  // ── Mutations ──────────────────────────────────────────────────────────────
  const enrichMutation = useMutation({
    mutationFn: async (prospectId: number) => {
      await apiRequest("POST", "/api/enrichment-jobs", { prospectId, idempotencyKey: crypto.randomUUID() });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      toast({ title: "Added to the enrichment queue", description: "Details are looked up once enrichment is turned on. Nothing was spent." });
    },
    onError: (error: Error) => {
      toast({ title: "Could not add to the enrichment queue", description: humanErrorMessage(error), variant: "destructive" });
    },
  });

  const bulkEnrichMutation = useMutation({
    mutationFn: async (ids: number[]) => {
      // Enrich each selected prospect in sequence (uses existing endpoint)
      const results = await Promise.allSettled(
        ids.map(id => apiRequest("POST", "/api/enrichment-jobs", { prospectId: id, idempotencyKey: crypto.randomUUID() }))
      );
      const failed = results.filter(r => r.status === "rejected").length;
      return { queued: ids.length - failed, failed };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      setSelectedIds(new Set());
      toast({
        title: `${plural(data.queued, "prospect")} added to the enrichment queue`,
        description: `${data.failed > 0 ? `${data.failed} could not be added. ` : ""}Details are looked up once enrichment is turned on. Nothing was spent.`,
      });
    },
    onError: (err: Error) => toast({ title: "Could not add to the enrichment queue", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const routeProspectsMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ai/route-prospects-bulk", { prospectIds: matchable.map(p => p.id) });
      return res.json();
    },
    onSuccess: (data: { routed: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      setConfirming(null);
      toast(data.routed > 0
        ? { title: `${plural(data.routed, "prospect")} matched to a campaign`, description: "Matched by industry. Nobody was enrolled or contacted." }
        : { title: "No prospects were matched", description: "There is no campaign set up to match prospects to. Campaigns for this need a name that starts with SDR-." });
    },
    onError: (err: Error) => {
      setConfirming(null);
      toast({ title: "Prospects could not be matched", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const [converting, setConverting] = useState<Prospect | null>(null);
  const convertMutation = useMutation({
    mutationFn: async (prospectId: number) => {
      const res = await apiRequest("POST", `/api/prospects/${prospectId}/convert`);
      return res.json();
    },
    onSuccess: (data: { status?: string }) => {
      setConverting(null);
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast(data?.status === "already_converted"
        ? { title: "Already a contact", description: "This prospect was converted earlier. Nothing changed." }
        : { title: "Prospect converted", description: "A contact and a New Lead deal were created. Nothing was sent." });
    },
    onError: (err: Error) => {
      setConverting(null);
      toast({ title: "Prospect could not be converted", description: convertProblem(err), variant: "destructive" });
    },
  });

  const batchConvertMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/prospects/convert-batch", { prospectIds: hotAndOpen.map(p => p.id) });
      return res.json();
    },
    onSuccess: (data: { summary?: { converted: number; skipped: number; failed: number } }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospects"] });
      queryClient.invalidateQueries({ queryKey: ["/api/contacts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      setConfirming(null);
      const { converted = 0, skipped = 0, failed = 0 } = data.summary ?? {};
      toast({
        title: `${plural(converted, "prospect")} converted`,
        description: [
          converted > 0 && "Each now has a contact and a New Lead opportunity. Nothing was sent.",
          skipped > 0 && `${skipped} skipped because they need more details or were already converted.`,
          failed > 0 && `${failed} could not be converted. Try them one at a time to see why.`,
        ].filter(Boolean).join(" "),
        ...(failed > 0 && converted === 0 ? { variant: "destructive" as const } : {}),
      });
    },
    onError: (err: Error) => {
      setConfirming(null);
      toast({ title: "Prospects could not be converted", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  // ── Page-loaded counts ─────────────────────────────────────────────────────
  // Search, filters and sort are applied by the server; these tallies describe
  // only the rows currently loaded on this page and are labeled as such.
  const filteredProspects = prospects;
  const pageCount    = prospects?.length || 0;
  const enrichedCount = filteredProspects?.filter((p) => p.status === "enriched").length || 0;
  const hotCount     = filteredProspects?.filter((p) => p.score === "hot").length || 0;
  const warmCount    = filteredProspects?.filter((p) => p.score === "warm").length || 0;
  const coldCount    = filteredProspects?.filter((p) => p.score === "cold").length || 0;
  const pageStart    = serverTotal === 0 ? 0 : page * PAGE_SIZE + 1;
  const pageEnd      = page * PAGE_SIZE + pageCount;

  // ── Bulk selection helpers ─────────────────────────────────────────────────
  const allPageSelected = (filteredProspects?.length || 0) > 0 && (filteredProspects || []).every(p => selectedIds.has(p.id));
  const someSelected    = selectedIds.size > 0;

  const toggleAll = useCallback(() => {
    if (allPageSelected) {
      setSelectedIds(prev => {
        const next = new Set(prev);
        (filteredProspects || []).forEach(p => next.delete(p.id));
        return next;
      });
    } else {
      setSelectedIds(prev => {
        const next = new Set(prev);
        (filteredProspects || []).forEach(p => next.add(p.id));
        return next;
      });
    }
  }, [filteredProspects, allPageSelected]);

  const toggleOne = useCallback((id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  const emptyText = searchTerm || filterVertical !== "all" || filterScore !== "all" || selectedListId !== "all"
    ? "No prospects match. Clear the search or filters to see more."
    : "No prospects yet. They appear here after a list is imported or a business search runs.";

  if (prospectsError && !prospectsResult) {
    return <DashboardErrorState title="Leads could not be loaded" message={describeReadError(prospectsRead.error, "The lead list").message} onRetry={() => refetchProspects()} />;
  }

  return (
    <div className="space-y-4">
      {/* ── Toolbar ───────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-[minmax(16rem,1fr)_repeat(4,minmax(8rem,11rem))]">
        <div className="relative col-span-full lg:col-span-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input
            placeholder="Search company, email or owner"
            className="min-h-11 pl-9"
            value={searchInput}
            aria-label="Search source prospects"
            onChange={(e) => setSearchInput(e.target.value)}
            data-testid="input-search-prospects"
          />
        </div>

        <Select value={selectedListId} onValueChange={setSelectedListId}>
          <SelectTrigger className="min-h-11" aria-label="Import list" data-testid="select-prospect-list">
            <SelectValue placeholder="All lists" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all" data-testid="select-item-all-lists">All lists</SelectItem>
            {prospectLists?.map((list) => (
              <SelectItem key={list.id} value={String(list.id)} data-testid={`select-item-list-${list.id}`}>
                {list.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={filterVertical} onValueChange={setFilterVertical}>
          <SelectTrigger className="min-h-11" aria-label="Industry">
            <SelectValue placeholder="All industries" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All industries</SelectItem>
            {verticals.map(v => <SelectItem key={v} value={v}>{plainLabel(v)}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={filterScore} onValueChange={setFilterScore}>
          <SelectTrigger className="min-h-11" aria-label="Next step">
            <SelectValue placeholder="All next steps" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All next steps</SelectItem>
            {LEAD_STEP_OPTIONS.map(step => <SelectItem key={step.value} value={step.value}>{step.label}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={scoreSort} onValueChange={(v) => setScoreSort(v as "none" | "asc" | "desc")} data-testid="select-score-sort">
          <SelectTrigger className="min-h-11" aria-label="Sort order">
            <SelectValue placeholder="Sort order" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Newest first</SelectItem>
            <SelectItem value="desc">Contact first at the top</SelectItem>
            <SelectItem value="asc">Contact first at the bottom</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* ── Counts and page actions ───────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <div className="min-w-0 text-sm">
          <p><span data-testid="label-total-prospects">Total matching: </span><strong data-testid="count-total-prospects">{prospectsResult ? serverTotal : "—"}</strong></p>
          {/* Search, filters and sort run on the server; these four describe only the rows loaded on this page. */}
          <p className="text-muted-foreground" data-testid="text-prospects-scope">
            On this page: <span data-testid="count-enriched">{prospects ? countText(enrichedCount) : "—"}</span> <span data-testid="label-enriched-count">enriched</span>
            {", "}<span data-testid="count-hot">{prospects ? countText(hotCount) : "—"}</span> <span data-testid="label-hot-count">{leadNextStep("hot").toLowerCase()}</span>
            {", "}<span data-testid="count-warm">{prospects ? countText(warmCount) : "—"}</span> <span data-testid="label-warm-count">{leadNextStep("warm").toLowerCase()}</span>
            {", "}<span data-testid="count-cold">{prospects ? countText(coldCount) : "—"}</span> <span data-testid="label-cold-count">{leadNextStep("cold").toLowerCase()}</span>
          </p>
          {prospectsResult && <PageReads reads={[["The lead list", prospectsRead]]} testId="prospects" />}
        </div>
        <div className="flex flex-wrap gap-2 max-sm:w-full max-sm:[&>button]:flex-1 max-sm:[&>button]:px-2 max-sm:[&_svg]:hidden">
          <Button
            variant="outline"
            data-testid="button-ai-route-prospects"
            className="min-h-11 gap-2"
            onClick={() => setConfirming("match")}
            disabled={matchable.length === 0}
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Match to campaigns
          </Button>
          <Button
            variant="outline"
            data-testid="button-batch-convert"
            className="min-h-11 gap-2"
            onClick={() => setConfirming("convert")}
            disabled={hotAndOpen.length === 0}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
            Convert &quot;{leadNextStep("hot")}&quot; ({hotAndOpen.length})
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={confirming === "match"}
        testId="dialog-match-prospects"
        title={`Match ${plural(matchable.length, "prospect")} to campaigns?`}
        description="Each prospect with a next step on this page is matched to a campaign by industry and marked as matched. Nobody is enrolled or contacted."
        confirmLabel="Match to campaigns"
        busy={routeProspectsMutation.isPending}
        onConfirm={() => routeProspectsMutation.mutate()}
        onClose={() => setConfirming(null)}
      />
      <ConfirmDialog
        open={converting !== null}
        testId="dialog-convert-prospect"
        title={`Convert ${converting?.companyName || "this prospect"}?`}
        description="This creates a contact and a New Lead deal. It cannot be undone from here. Nothing is sent."
        confirmLabel="Convert"
        busy={convertMutation.isPending}
        onConfirm={() => converting && convertMutation.mutate(converting.id)}
        onClose={() => setConverting(null)}
      />
      <ConfirmDialog
        open={confirming === "convert"}
        testId="dialog-convert-prospects"
        title={`Convert ${plural(hotAndOpen.length, "prospect")} to contact first?`}
        description="Each one on this page becomes a contact with a New Lead opportunity. Do not contact marks carry over. Nothing is sent. This cannot be undone in bulk."
        confirmLabel="Convert prospects"
        busy={batchConvertMutation.isPending}
        onConfirm={() => batchConvertMutation.mutate()}
        onClose={() => setConfirming(null)}
      />

      {/* ── Bulk action bar (shown when something is selected) ────────────── */}
      {someSelected && (
        <div className="space-y-2 rounded-lg border bg-muted/40 px-4 py-3" role="region" aria-label="Selected prospects">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-2 text-sm font-medium" role="status">{plural(selectedIds.size, "prospect")} selected</span>
            <Button variant="outline" className="min-h-11" onClick={toggleAll}>
              {allPageSelected ? "Unselect this page" : "Select this page"}
            </Button>
            <Button
              className="min-h-11 gap-2"
              onClick={() => bulkEnrichMutation.mutate([...selectedIds])}
              disabled={bulkEnrichMutation.isPending}
            >
              {bulkEnrichMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-4 w-4" aria-hidden="true" />}
              Queue for enrichment
            </Button>
            <Button variant="outline" className="min-h-11" disabled aria-describedby="prospects-blocked-actions" data-testid="button-enroll-sequence">Enroll in sequence</Button>
            <Button variant="outline" className="min-h-11" disabled aria-describedby="prospects-blocked-actions" data-testid="button-add-workflow">Add to workflow</Button>
            <Button variant="ghost" className="min-h-11" onClick={() => setSelectedIds(new Set())}>Clear selection</Button>
          </div>
          <p id="prospects-blocked-actions" className="text-sm text-muted-foreground" data-testid="text-prospects-blocked-actions">
            Sequences and workflows cannot be started from this list. They run on contacts, so convert the prospect first. Outreach is paused.
          </p>
        </div>
      )}

      {/* ── Phone: two lines per prospect, the rest opens in place ────────── */}
      {!isWide && (prospectsLoading ? <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}</div>
        : !filteredProspects?.length ? <p className="rounded-lg border bg-card p-6 text-center text-sm text-muted-foreground" data-testid="text-no-prospects">{emptyText}</p>
        : <ul className="divide-y rounded-lg border bg-card px-3" aria-label="Source prospects">
          {filteredProspects.map(prospect => {
            const name = prospect.companyName || "Name not recorded", blocked = isBlocked(prospect);
            return <DisclosureRow key={prospect.id} testId={`row-prospect-${prospect.id}`} title={name}
              meta={[ownerName(prospect) || "No owner", prospect.vertical ? plainLabel(prospect.vertical) : "no industry"].join(", ")}
              value={<span className="text-xs">{blocked ? "Do not contact" : leadNextStep(prospect.score)}</span>}
              valueNote={isUnreachable(prospect) ? "No way to reach yet" : statusLabel(prospect.status)}>
              <DetailList items={[
                ["Email", prospect.email ? <EmailLink email={prospect.email} person={{ doNotContact: blocked }} className="text-sm" /> : "No email"],
                ["Phone", prospect.phone ? <PhoneLink phone={prospect.phone} person={{ doNotContact: blocked }} className="text-sm" /> : "No phone"],
                ["Next step", leadNextStep(prospect.score)], ["Status", statusLabel(prospect.status)],
                ["Last contacted", prospect.lastContactedAt ? formatBusinessDate(prospect.lastContactedAt) : NOT_RECORDED],
              ]} />
              <div className="flex flex-wrap items-center gap-2">
                {canConvert(prospect) && <Button variant="outline" className="min-h-11" disabled={convertMutation.isPending} onClick={() => convertMutation.mutate(prospect.id)} data-testid={`button-convert-${prospect.id}`}>Convert to contact</Button>}
                <Button variant="outline" className="min-h-11" disabled={enrichMutation.isPending} onClick={() => enrichMutation.mutate(prospect.id)} data-testid={`button-enrich-${prospect.id}`}>Queue lookup</Button>
                <label className="flex min-h-11 items-center gap-2 px-1"><Checkbox checked={selectedIds.has(prospect.id)} onCheckedChange={() => toggleOne(prospect.id)} aria-label={`Select ${name}`} />Select</label>
              </div>
            </DisclosureRow>;
          })}
        </ul>)}

      {/* ── Table ────────────────────────────────────────────────────────── */}
      {isWide && <Card>
        <CardContent className="p-0 overflow-x-auto">
          <Table className="min-w-[960px] lg:[&_td]:px-3 lg:[&_th]:px-3">
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allPageSelected}
                    onCheckedChange={toggleAll}
                    aria-label="Select all prospects on this page"
                    data-testid="checkbox-select-all-prospects"
                  />
                </TableHead>
                <TableHead className="lg:min-w-40">Company</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Email and phone</TableHead>
                <TableHead>Industry</TableHead>
                <TableHead>Next step</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Last contacted</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {prospectsLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i} data-testid={`skeleton-row-${i}`}>
                    {Array.from({ length: 9 }).map((_, j) => (
                      <TableCell key={j}><Skeleton className="h-4 w-full" /></TableCell>
                    ))}
                  </TableRow>
                ))
              ) : filteredProspects?.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={9} className="text-center h-24 text-muted-foreground" data-testid="text-no-prospects">
                    {emptyText}
                  </TableCell>
                </TableRow>
              ) : (
                filteredProspects?.map((prospect) => (
                  <TableRow
                    key={prospect.id}
                    data-testid={`row-prospect-${prospect.id}`}
                    className={selectedIds.has(prospect.id) ? "bg-blue-50/50 dark:bg-blue-950/20" : ""}
                  >
                    <TableCell>
                      <label className="flex max-lg:h-11 max-lg:w-11 max-lg:items-center max-lg:justify-center">
                        <Checkbox
                          checked={selectedIds.has(prospect.id)}
                          onCheckedChange={() => toggleOne(prospect.id)}
                          aria-label={`Select ${prospect.companyName || "this prospect"}`}
                        />
                      </label>
                    </TableCell>
                    <TableCell className="font-medium" data-testid={`text-company-${prospect.id}`}>
                      <div className="flex items-center gap-1.5">
                        {prospect.companyName || "Name not recorded"}
                        {(prospect as any).linkedinEnrichedAt && (
                          <Badge variant="outline" className="text-xs border-blue-200 bg-blue-50 text-blue-700 dark:bg-blue-950/30 dark:text-blue-300" data-testid={`badge-li-${prospect.id}`} >LinkedIn checked</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-testid={`text-owner-${prospect.id}`}>
                      {ownerName(prospect) || missing}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col items-start lg:gap-1">
                        <span data-testid={`text-email-${prospect.id}`}>{prospect.email
                          ? <EmailLink email={prospect.email} person={{ doNotContact: isBlocked(prospect) }} className="text-sm" />
                          : <span className="text-muted-foreground">No email</span>}</span>
                        <span data-testid={`text-phone-${prospect.id}`}>{prospect.phone
                          ? <PhoneLink phone={prospect.phone} person={{ doNotContact: isBlocked(prospect) }} className="text-sm" />
                          : <span className="text-muted-foreground">No phone</span>}</span>
                      </div>
                    </TableCell>
                    <TableCell data-testid={`text-vertical-${prospect.id}`}>
                      {prospect.vertical
                        ? <Badge variant="outline" className="text-xs">{plainLabel(prospect.vertical)}</Badge>
                        : missing
                      }
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 lg:flex-col lg:items-start">
                        <Badge
                          variant="outline"
                          className="no-default-hover-elevate no-default-active-elevate"
                          data-testid={`badge-score-${prospect.id}`}
                        >
                          {leadNextStep(prospect.score)}
                        </Badge>
                        {isUnreachable(prospect) && (
                          <Badge
                            variant="outline"
                            className="no-default-hover-elevate no-default-active-elevate text-amber-600 border-amber-400 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-700 text-xs"
                            data-testid={`badge-not-contactable-${prospect.id}`}
                          >
                            No way to reach yet
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1 lg:flex-col lg:items-start">
                        <Badge
                          variant="outline"
                          className={`no-default-hover-elevate no-default-active-elevate ${getStatusBadgeClass(prospect.status)}`}
                          data-testid={`badge-status-${prospect.id}`}
                        >
                          {statusLabel(prospect.status)}
                        </Badge>
                        {prospect.doNotContact && prospect.status !== "do_not_contact" && (
                          <Badge variant="outline" className={`no-default-hover-elevate no-default-active-elevate ${getStatusBadgeClass("do_not_contact")}`} data-testid={`badge-dnc-${prospect.id}`}>Do not contact</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-testid={`text-last-contacted-${prospect.id}`}>
                      {prospect.lastContactedAt ? formatBusinessDate(prospect.lastContactedAt) : missing}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        {canConvert(prospect) && (
                          <Button
                            variant="outline" className="min-h-11 gap-2 lg:min-h-9 lg:px-3"
                            onClick={() => setConverting(prospect)}
                            disabled={convertMutation.isPending}
                            aria-label={`Convert ${prospect.companyName || "this prospect"} to a contact`}
                            data-testid={`button-convert-${prospect.id}`}
                          >
                            <UserPlus className="h-4 w-4 lg:hidden" aria-hidden="true" />Convert
                          </Button>
                        )}
                        <Button
                          variant="ghost" className="min-h-11 gap-2 lg:min-h-9 lg:px-3"
                          onClick={() => enrichMutation.mutate(prospect.id)}
                          disabled={enrichMutation.isPending}
                          aria-label={`Queue lookup for ${prospect.companyName || "this prospect"}`}
                          data-testid={`button-enrich-${prospect.id}`}
                        >
                          <Sparkles className="h-4 w-4 lg:hidden" aria-hidden="true" />Queue lookup
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>}
      <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Source prospect pages" data-testid="prospects-pagination">
        <span className="text-sm text-muted-foreground" data-testid="text-prospects-range">
          {serverTotal === 0 ? "No matching prospects" : `Showing ${pageStart} to ${pageEnd} of ${serverTotal}`}
        </span>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="min-h-11" disabled={page <= 0 || prospectsLoading} onClick={() => { setPage(page - 1); setSelectedIds(new Set()); }} data-testid="button-prospects-prev">Previous</Button>
          <span className="text-sm">Page {page + 1} of {lastPage + 1}</span>
          <Button variant="outline" className="min-h-11" disabled={page >= lastPage || prospectsLoading} onClick={() => { setPage(page + 1); setSelectedIds(new Set()); }} data-testid="button-prospects-next">Next</Button>
        </div>
      </nav>
    </div>
  );
}
