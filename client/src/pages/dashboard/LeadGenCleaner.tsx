import { LEAD_STEP_OPTIONS, leadNextStep, NOT_REVIEWED } from "@/lib/lead-next-step";
import { Link } from "wouter";
import { useCallback, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowRightLeft, Building2, CheckCircle2, Globe, Loader2, Mail, Phone, Sparkles, Upload, User } from "lucide-react";
import { formatBusinessDate, formatBusinessDateTime, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import type { SunbizEntity } from "@shared/schema";
import { CrmDataTable, type CrmDataColumn } from "@/components/crm/CrmPresentation";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { PageTitle } from "@/components/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useToast } from "@/hooks/use-toast";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { countText, plainLabel } from "@/lib/plain-label";
import { apiRequest, getCsrfToken, queryClient } from "@/lib/queryClient";

const PAGE_SIZE = 50;
const ENRICH_LIMIT = 25;
const SCORES: ReadonlyArray<readonly [string, string]> = [["all", "All next steps"], ...LEAD_STEP_OPTIONS.map(step => [step.value, step.label] as const), ["raw", NOT_REVIEWED]];
const STATUSES = [["all", "All statuses"], ["pending", "Waiting"], ["processing", "In progress"], ["enriched", "Enriched"], ["failed", "Failed"]] as const;
const labelOf = (options: ReadonlyArray<readonly [string, string]>, value: string | null | undefined, fallback: string) =>
  options.find(([code]) => code === (value || fallback))?.[1] ?? plainLabel(value);

type RegistryRow = Pick<SunbizEntity, "id" | "entityName" | "dba" | "filingNumber" | "entityType" | "entityStatus" | "filingDate" | "principalAddress" | "principalCity" | "principalState"
  | "principalZip" | "registeredAgentName" | "registeredAgentAddress" | "officers" | "website" | "email" | "phone" | "ownerName" | "ownerEmail" | "ownerPhone" | "vertical" | "score"
  | "enrichmentStatus" | "aiSummary" | "prospectId">;
interface RegistryPage { data: RegistryRow[]; total: number | null; totalAsOf: string | null }
interface RegistryStats {
  total: number | null; enriched: number | null; pending: number | null; withEmail: number | null; withPhone: number | null; withWebsite: number | null;
  asOf: string | null; status: string;
}

export default function LeadGenCleaner({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();
  const [searchTerm, setSearchTerm] = useState("");
  const [filterScore, setFilterScore] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<RegistryRow[]>([]);
  const [detailEntity, setDetailEntity] = useState<RegistryRow | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const search = useDebouncedValue(searchTerm.trim());

  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE) });
  if (search) params.set("search", search);
  if (filterScore !== "all") params.set("score", filterScore);
  if (filterStatus !== "all") params.set("status", filterStatus);
  const list = useCrmQuery<RegistryPage>({
    queryKey: ["/api/sunbiz/entities", params.toString()],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/sunbiz/entities?${params}`, undefined, undefined, signal)).json(),
  });
  const entities = list.data?.data ?? [];
  const total = list.data?.total ?? null;
  const filtered = !!search || filterScore !== "all" || filterStatus !== "all";
  const change = (apply: () => void) => { apply(); setPage(0); setSelected([]); };

  const statsRead = useCrmQuery<RegistryStats>({
    queryKey: ["/api/sunbiz/stats"],
    refetchInterval: (query) => query.state.data && ["preparing", "refreshing"].includes(query.state.data.status) ? 5_000 : false,
  });
  const stats = statsRead.data;
  const refreshLists = () => {
    void queryClient.invalidateQueries({ queryKey: ["/api/sunbiz/entities"] });
    void queryClient.invalidateQueries({ queryKey: ["/api/sunbiz/stats"] });
  };

  const uploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const headers: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const response = await fetch("/api/sunbiz/upload", { method: "POST", body: formData, headers, credentials: "include" });
      if (!response.ok) throw new ApiRequestError(response.status, await response.text());
      return response.json();
    },
    onSuccess: (data) => {
      toast({ title: "File imported", description: `${plural(Number(data.imported ?? 0), "business", "businesses")} added.` });
      refreshLists();
    },
    onError: (err) => {
      toast({ title: "File was not imported", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const enrichMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/sunbiz/entities/${id}/enrich`, { idempotencyKey: crypto.randomUUID() });
      return res.json();
    },
    onSuccess: () => {
      refreshLists();
      toast({ title: "Enrichment requested", description: "The result appears here once it has been reviewed and applied." });
    },
    onError: (err) => toast({ title: "Enrichment was not requested", description: humanErrorMessage(err), variant: "destructive" }),
  });

  const enrichBatchMutation = useMutation({
    mutationFn: async (entityIds: number[]) => {
      const res = await apiRequest("POST", "/api/sunbiz/enrich-batch", { entityIds, idempotencyKey: crypto.randomUUID() });
      return res.json();
    },
    onSuccess: (data) => {
      // The server records the request for review; nothing is enriched by this call itself.
      toast({ title: "Enrichment requested", description: `${plural(Number(data.total ?? 0), "business", "businesses")} added to the review batch.` });
      refreshLists();
    },
    onError: (err) => {
      toast({ title: "Enrichment was not requested", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const convertMutation = useMutation({
    mutationFn: async (entityIds: number[]) => {
      const res = await apiRequest("POST", "/api/sunbiz/convert-batch", { entityIds });
      return res.json();
    },
    onSuccess: (data) => {
      toast({ title: "Added to prospects", description: `${plural(Number(data.converted ?? 0), "business", "businesses")} added.` });
      refreshLists();
      setSelected([]);
    },
    onError: (err) => {
      toast({ title: "Businesses were not added to prospects", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const corevtUploadMutation = useMutation({
    mutationFn: async (formData: FormData) => {
      const headers: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const response = await fetch("/api/sunbiz/upload-corevt", { method: "POST", body: formData, headers, credentials: "include" });
      if (!response.ok) throw new ApiRequestError(response.status, await response.text());
      return response.json();
    },
    onSuccess: (data) => {
      toast({ title: "State file imported", description: `${plural(Number(data.imported ?? 0), "business", "businesses")} added.` });
      refreshLists();
    },
    onError: (err) => {
      toast({ title: "File was not imported", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const handleFileUpload = useCallback((files: FileList | null) => {
    if (!files || files.length === 0) return;
    const file = files[0];
    const formData = new FormData();
    formData.append("file", file);

    const isZip = file.name.endsWith(".zip") || file.type === "application/zip" || file.type === "application/x-zip-compressed";
    const isCorevt = file.name.toLowerCase().includes("corevt");

    if (isZip || isCorevt) {
      formData.append("listName", `State filing import ${formatBusinessDate(new Date())}`);
      formData.append("maxRecords", "10000");
      formData.append("onlyWithAddress", "true");
      corevtUploadMutation.mutate(formData);
    } else {
      formData.append("listName", `File import ${formatBusinessDate(new Date())}`);
      uploadMutation.mutate(formData);
    }
  }, [uploadMutation, corevtUploadMutation]);

  const uploading = uploadMutation.isPending || corevtUploadMutation.isPending;
  const toEnrich = (selected.length ? selected : entities).filter((entity) => entity.enrichmentStatus !== "enriched").slice(0, ENRICH_LIMIT).map((entity) => entity.id);
  const toConvert = selected.filter((entity) => entity.enrichmentStatus === "enriched" && !entity.prospectId).map((entity) => entity.id);

  const place = (entity: RegistryRow) => [entity.principalCity, entity.principalState].filter(Boolean).join(", ") || NOT_RECORDED;
  const contact = (entity: RegistryRow) => [entity.phone && formatPhone(entity.phone), entity.email || entity.ownerEmail].filter(Boolean).join(", ") || entity.website || NOT_RECORDED;
  const badges = (entity: RegistryRow) => (
    <span className="flex flex-wrap items-center gap-1">
      <Badge variant="outline" data-testid={`badge-score-${entity.id}`}>{leadNextStep(entity.score)}</Badge>
      <span className="text-xs text-muted-foreground">{labelOf(STATUSES, entity.enrichmentStatus, "pending")}</span>
    </span>
  );
  const actions = (entity: RegistryRow) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" aria-label={`Actions for ${entity.entityName}`} data-testid={`button-actions-${entity.id}`}>Actions</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setDetailEntity(entity)} data-testid={`button-view-${entity.id}`}>View details</DropdownMenuItem>
        {entity.enrichmentStatus !== "enriched" && (
          <DropdownMenuItem disabled={enrichMutation.isPending} onSelect={() => enrichMutation.mutate(entity.id)} data-testid={`button-enrich-${entity.id}`}>Request enrichment</DropdownMenuItem>
        )}
        {entity.enrichmentStatus === "enriched" && !entity.prospectId && (
          <DropdownMenuItem disabled={convertMutation.isPending} onSelect={() => convertMutation.mutate([entity.id])}>Add to prospects</DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const columns: Array<CrmDataColumn<RegistryRow>> = [
    { id: "name", label: "Business", render: (entity) => (
      <div className="w-[200px] xl:w-[260px]" data-testid={`row-entity-${entity.id}`}>
        <span className="block truncate font-medium" title={entity.entityName}>{entity.entityName}</span>
        <span className="block truncate text-xs text-muted-foreground">{entity.dba ? `Trades as ${entity.dba}` : entity.filingNumber ? `Filing ${entity.filingNumber}` : NOT_RECORDED}</span>
      </div>) },
    { id: "owner", label: "Owner", render: (entity) => <span className="block w-[130px] truncate">{entity.ownerName || NOT_RECORDED}</span> },
    { id: "contact", label: "Contact", render: (entity) => <span className="block w-[190px] truncate" title={contact(entity)}>{contact(entity)}</span> },
    { id: "location", label: "Location", render: (entity) => (
      <div className="w-[130px]"><span className="block truncate">{place(entity)}</span>{entity.vertical && <span className="block truncate text-xs text-muted-foreground">{plainLabel(entity.vertical)}</span>}</div>) },
    { id: "status", label: "Next step and status", render: badges },
    { id: "actions", label: "Actions", render: actions },
  ];

  const fileInput = (
    <input id="file-upload" type="file" accept=".csv,.txt,.tsv,.zip" className="sr-only" disabled={uploading}
      onChange={(e) => { handleFileUpload(e.target.files); e.target.value = ""; }} data-testid="input-file-upload" />
  );
  const pageIds = new Set(entities.map((entity) => entity.id));
  const allSelected = entities.length > 0 && entities.every((entity) => selected.some((row) => row.id === entity.id));

  return (
    <div className={`space-y-3 ${embedded ? "" : "p-4 md:p-6"} ${dragOver ? "rounded-lg outline-dashed outline-2 outline-primary" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); handleFileUpload(e.dataTransfer.files); }}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div>
          {!embedded && <Link href="/dashboard/lead-ops?tab=imports" className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4" data-testid="link-back-imports">Back to Imports</Link>}
          <PageTitle className="text-2xl font-semibold" data-testid="text-page-title">Lead list cleaner</PageTitle>
          <ReadAge testId="registry-age" asOf={stats?.asOf} failed={statsRead.isError || stats?.status === "stale"}
            refreshing={list.isFetching || statsRead.isFetching} onRefresh={refreshLists} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="outline" className="min-h-11">More</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-w-xs">
              <DropdownMenuItem disabled={enrichBatchMutation.isPending || toEnrich.length === 0} onSelect={() => enrichBatchMutation.mutate(toEnrich)} data-testid="button-enrich-all">
                Request enrichment for {toEnrich.length} {selected.length ? "selected" : "on this page"}
              </DropdownMenuItem>
              <DropdownMenuItem asChild>
                <a href="/api/sunbiz/export?enrichedOnly=true" target="_blank" rel="noopener noreferrer" data-testid="button-export-csv">Export the newest 2,000 enriched (CSV)</a>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button asChild className="min-h-11"><label htmlFor="file-upload" className="cursor-pointer" data-testid="button-upload-file">
            {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="mr-2 h-4 w-4" aria-hidden="true" />}
            {uploading ? "Importing" : "Import file"}
          </label></Button>
          {fileInput}
        </div>
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-label="Registry totals">
        {([["Businesses", stats?.total, "total"], ["Enriched", stats?.enriched, "enriched"], ["Waiting", stats?.pending, "pending"],
          ["With email", stats?.withEmail, "email"], ["With phone", stats?.withPhone, "phone"], ["With website", stats?.withWebsite, "website"]] as const).map(([label, value, id]) => (
          <div key={id} className="flex items-baseline gap-1.5"><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums" data-testid={`text-stat-${id}`}>{countText(value)}</dd></div>
        ))}
      </dl>

      <div className="flex flex-wrap items-center gap-2">
        <Input type="search" aria-label="Search businesses" placeholder="Search name, owner, email, city or filing number" className="min-h-11 basis-full text-base sm:min-w-[240px] sm:flex-1 sm:basis-0 md:text-sm"
          value={searchTerm} onChange={(e) => change(() => setSearchTerm(e.target.value))} data-testid="input-search" />
        <Select value={filterScore} onValueChange={(value) => change(() => setFilterScore(value))}>
          <SelectTrigger className="min-h-11 w-[165px]" aria-label="Next step" data-testid="select-filter-score"><SelectValue /></SelectTrigger>
          <SelectContent>{SCORES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
        <Select value={filterStatus} onValueChange={(value) => change(() => setFilterStatus(value))}>
          <SelectTrigger className="min-h-11 w-[150px]" aria-label="Status" data-testid="select-filter-status"><SelectValue /></SelectTrigger>
          <SelectContent>{STATUSES.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
        </Select>
      </div>

      {list.isError && list.data && <p role="status" className="text-sm text-muted-foreground">The list could not be refreshed. These rows are from {formatBusinessDateTime(new Date(list.dataUpdatedAt))}.</p>}
      {!list.data ? (
        list.isError ? <ReadProblem error={list.error} subject="The registry list" onRetry={() => void list.refetch()} retrying={list.isFetching} />
          : <div className="space-y-2" role="status" aria-label="Loading businesses">{[1, 2, 3, 4, 5].map((n) => <div key={n} className="h-12 animate-pulse rounded-md bg-muted" />)}</div>
      ) : entities.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="registry-empty">
          {filtered ? "No business matches this search and these filters." : "No registry businesses yet. Import a CSV file or the Florida state filing file to start."}
          {filtered && <Button variant="outline" className="mx-auto mt-3 flex min-h-11" onClick={() => change(() => { setSearchTerm(""); setFilterScore("all"); setFilterStatus("all"); })}>Clear filters</Button>}
        </div>
      ) : (
        <>
          <div className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <label className="flex min-h-11 items-center gap-2">
              <input type="checkbox" checked={allSelected} data-testid="checkbox-select-all"
                onChange={() => setSelected(allSelected ? selected.filter((row) => !pageIds.has(row.id)) : [...selected.filter((row) => !pageIds.has(row.id)), ...entities])} />
              Select this page
            </label>
            <span className="text-muted-foreground" data-testid="registry-result-count">{total === null ? "Counting results" : plural(total, filtered ? "match" : "business", filtered ? "matches" : "businesses")}</span>
            {selected.length > 0 && <>
              <span>{selected.length} selected</span>
              <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" disabled={toConvert.length === 0 || convertMutation.isPending} onClick={() => convertMutation.mutate(toConvert)} data-testid="button-convert-selected">
                Add {toConvert.length} to prospects
              </Button>
              {toConvert.length < selected.length && <span className="text-xs text-muted-foreground">Only enriched businesses that are not prospects yet can be added.</span>}
            </>}
          </div>
          <CrmDataTable<RegistryRow> rows={entities} columns={columns} caption="Registry businesses" testId="registry" onRowClick={setDetailEntity}
            selectedIds={selected.map((row) => row.id)}
            onSelectionChange={(ids) => setSelected([...selected, ...entities.filter((entity) => !selected.some((row) => row.id === entity.id))].filter((row) => ids.includes(row.id)))}
            mobileCard={(entity) => (
              <div className="space-y-1 pb-3">
                <p className="font-medium">{entity.entityName}</p>
                <p className="text-sm text-muted-foreground">{contact(entity)}</p>
                <p className="text-sm text-muted-foreground">{place(entity)}</p>
                <div className="flex items-center justify-between gap-2">{badges(entity)}{actions(entity)}</div>
              </div>)} />
          <nav className="flex items-center justify-between gap-2 text-sm" aria-label="Pages">
            <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <span className="text-muted-foreground">Page {page + 1}{total === null ? "" : ` of ${Math.max(1, Math.ceil(total / PAGE_SIZE)).toLocaleString()}`}</span>
            <Button variant="outline" className="min-h-11" disabled={total === null ? entities.length < PAGE_SIZE : (page + 1) * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Next</Button>
          </nav>
        </>
      )}

      <Dialog open={!!detailEntity} onOpenChange={() => setDetailEntity(null)}>
        <DialogContent className="max-h-[85dvh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5" />
              {detailEntity?.entityName}
            </DialogTitle>
          </DialogHeader>
          {detailEntity && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Filing number:</span>
                  <span className="ml-2 font-medium">{detailEntity.filingNumber || NOT_RECORDED}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Type:</span>
                  <span className="ml-2">{detailEntity.entityType || NOT_RECORDED}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Status:</span>
                  <span className="ml-2">{detailEntity.entityStatus || NOT_RECORDED}</span>
                </div>
                <div>
                  <span className="text-muted-foreground">Filed:</span>
                  <span className="ml-2">{detailEntity.filingDate || NOT_RECORDED}</span>
                </div>
              </div>

              {detailEntity.principalAddress && (
                <div>
                  <h4 className="text-sm font-medium mb-1">Main address</h4>
                  <p className="text-sm text-muted-foreground">
                    {detailEntity.principalAddress}
                    {detailEntity.principalCity && `, ${detailEntity.principalCity}`}
                    {detailEntity.principalState && ` ${detailEntity.principalState}`}
                    {detailEntity.principalZip && ` ${detailEntity.principalZip}`}
                  </p>
                </div>
              )}

              {detailEntity.registeredAgentName && (
                <div>
                  <h4 className="text-sm font-medium mb-1">Registered agent</h4>
                  <p className="text-sm text-muted-foreground">{detailEntity.registeredAgentName}</p>
                  {detailEntity.registeredAgentAddress && (
                    <p className="text-xs text-muted-foreground">{detailEntity.registeredAgentAddress}</p>
                  )}
                </div>
              )}

              {(() => {
                const officerList = Array.isArray(detailEntity.officers)
                  ? (detailEntity.officers as Array<{title: string; name: string; address: string}>)
                  : [];
                if (officerList.length === 0) return null;
                return (
                  <div>
                    <h4 className="text-sm font-medium mb-1">Officers and directors</h4>
                    <div className="space-y-1">
                      {officerList.map((officer, i) => (
                        <div key={i} className="flex items-start gap-2 text-sm">
                          <User className="h-3.5 w-3.5 mt-0.5 text-muted-foreground" />
                          <div>
                            <span className="font-medium">{officer.name}</span>
                            <span className="text-muted-foreground ml-1">({officer.title})</span>
                            {officer.address && <div className="text-xs text-muted-foreground">{officer.address}</div>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              <div className="border-t pt-3">
                <h4 className="text-sm font-medium mb-2">Contact details</h4>
                <div className="space-y-1.5 text-sm">
                  <div className="flex items-center gap-2">
                    <User className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Owner:</span>
                    <span>{detailEntity.ownerName || NOT_RECORDED}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Email:</span>
                    <span className="break-all">{detailEntity.email || detailEntity.ownerEmail || NOT_RECORDED}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Phone className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Phone:</span>
                    <span>{formatPhone(detailEntity.phone || detailEntity.ownerPhone)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Globe className="h-3.5 w-3.5 text-muted-foreground" />
                    <span className="text-muted-foreground">Website:</span>
                    <span className="break-all">{detailEntity.website || NOT_RECORDED}</span>
                  </div>
                </div>
              </div>

              {detailEntity.aiSummary && (
                <div className="border-t pt-3">
                  <h4 className="text-sm font-medium mb-1">AI summary</h4>
                  <p className="text-sm text-muted-foreground">{detailEntity.aiSummary}</p>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                {detailEntity.enrichmentStatus !== "enriched" && (
                  <Button
                    className="min-h-11"
                    onClick={() => {
                      enrichMutation.mutate(detailEntity.id);
                      setDetailEntity(null);
                    }}
                    disabled={enrichMutation.isPending}
                    data-testid="button-detail-enrich"
                  >
                    <Sparkles className="h-4 w-4 mr-1" />
                    Enrich
                  </Button>
                )}
                {detailEntity.enrichmentStatus === "enriched" && !detailEntity.prospectId && (
                  <Button
                    className="min-h-11"
                    onClick={() => {
                      convertMutation.mutate([detailEntity.id]);
                      setDetailEntity(null);
                    }}
                    disabled={convertMutation.isPending}
                    data-testid="button-detail-convert"
                  >
                    <ArrowRightLeft className="h-4 w-4 mr-1" />
                    Add to prospects
                  </Button>
                )}
                {detailEntity.prospectId && (
                  <Badge variant="outline">
                    <CheckCircle2 className="h-3 w-3 mr-1" />
                    Already a prospect
                  </Badge>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
