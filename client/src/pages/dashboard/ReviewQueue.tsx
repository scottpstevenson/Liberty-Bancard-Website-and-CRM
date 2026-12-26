import { useState,useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import {useCrmQuery as useQuery,useCrmActorIdentity} from "@/hooks/use-crm-query";
import {useLocation,useSearch} from "wouter";
import {c4WorkspaceSelection,reviewQueueViews,reviewQueueUrl} from "@/lib/crm-destination-state";
import {CrmDataState} from "@/components/crm/CrmPresentation";
import {DeadLetterHistory} from "@/components/crm/DeadLetterHistory";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { FilterButtons } from "@/components/crm/FilterButtons";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {Sheet,SheetContent,SheetTitle,SheetDescription} from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StaffTable } from "@/components/crm/StaffTable";
import { MailTag } from "@/components/communications/MailParts";
import { plainLabel } from "@/lib/plain-label";
import { requestProblem } from "@/lib/request-problem";
import { formatBusinessDate, formatMoney, formatPhone } from "@shared/crm-format";
import { volumeBandLabel } from "@shared/public-inquiry";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import type { ReviewQueueItem } from "@shared/schema";

interface ChecklistItem {
  key: string;
  label: string;
}

interface ReviewQueueMeta {
  contactName?: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  companyName?: string;
  businessName?: string;
  source?: string;
  industry?: string;
  vertical?: string;
  monthlyVolume?: string;
  currentProcessor?: string;
  painPoints?: string | string[];
  recommendedProgram?: string;
  estimatedSavings?: string | number;
  utmSource?: string;
  utmCampaign?: string;
  subject?: string;
  category?: string;
  priority?: string;
  description?: string;
  offerPath?: string;
  goal?: string;
  promoCode?: string;
  contactId?: number;
  dealId?: number;
  ghlContactId?: string;
}

interface GhlWorkflow {
  id: string;
  name: string;
  isSet: boolean;
}

type StatusTab = "pending" | "approved" | "all";

const typeLabel = (sourceType: string) => sourceType === "rfi" ? "Information request" : sourceType === "quiz" ? "Quiz" : plainLabel(sourceType);
const typeBadge = (sourceType: string) => <span data-testid={`badge-type-${sourceType === "rfi" ? "rfi" : "quiz"}`}><MailTag>{typeLabel(sourceType)}</MailTag></span>;
const statusBadge = (status: string) => <MailTag tone={status === "approved" ? "good" : "quiet"}>{status === "approved" ? "Approved" : "Waiting for review"}</MailTag>;
/** Codes such as "high_fees" read as words; anything already written as words stays as it was typed. */
const words = (value: string | undefined) => value && (/^[a-z0-9]+([_-][a-z0-9]+)+$/i.test(value) || /^[a-z]+$/.test(value)) ? plainLabel(value).replace(/\brfi\b/i, "RFI") : value;
const volume = (value: string | undefined) => volumeBandLabel(value) ?? (/^\d+_\d+$/.test(value ?? "") ? value!.split("_").map(part => formatMoney(Number(part), { cents: false })).join(" to ") : words(value));

function getMetadata(item: ReviewQueueItem): ReviewQueueMeta {
  if (!item.metadata || typeof item.metadata !== "object" || Array.isArray(item.metadata)) return {};
  return item.metadata as ReviewQueueMeta;
}

function getChecklistState(item: ReviewQueueItem): Record<string, boolean> {
  if (!item.checklistState || typeof item.checklistState !== "object" || Array.isArray(item.checklistState)) return {};
  return item.checklistState as Record<string, boolean>;
}

function getContactName(meta: ReviewQueueMeta): string {
  if (meta.contactName) return meta.contactName;
  const first = meta.firstName ?? "";
  const last = meta.lastName ?? "";
  return `${first} ${last}`.trim() || meta.companyName || meta.businessName || "Name not recorded";
}

function getCheckedCount(state: Record<string, boolean>, checklist: ChecklistItem[]): number {
  return checklist.filter((ci) => state[ci.key] === true).length;
}

// Keys already surfaced by the "known fields" section above, or that are
// purely internal bookkeeping and shouldn't be shown as a raw label/value row.
const META_CONSUMED_KEYS = new Set([
  "contactName", "firstName", "lastName", "email", "phone",
  "companyName", "businessName", "source", "industry", "vertical",
  "monthlyVolume", "currentProcessor", "painPoints", "recommendedProgram",
  "estimatedSavings", "utmSource", "utmCampaign", "subject", "category",
  "priority", "description", "offerPath", "goal", "promoCode",
]);

// Fields that must never be rendered even in the "remaining metadata" fallback
// section: secrets/credentials, raw auth material, and internal IDs that are
// either shown elsewhere (item.sourceId) or are not meaningful to a reviewer.
const META_SENSITIVE_KEY_PATTERN = /token|password|secret|apikey|api_key|auth|cookie|session|privatekey|private_key|ssn|ein|ssn_|account_?number|routing_?number|card_?number|cvv|signature|hash|credential/i;
const META_HIDDEN_KEYS = new Set([
  "contactId", "dealId", "ticketId", "sourceId", "id", "userId",
  "entityId", "entityType", "ghlContactId", "ghlWorkflowId", "ghlTaskId",
  "ip", "ipAddress", "userAgent",
]);

function humanizeMetaKey(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^./, (c) => c.toUpperCase());
}

const META_MAX_FLATTEN_DEPTH = 3;

function formatMetaScalar(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const str = String(value).trim();
  return str && str !== "—" ? str : null;
}

// Recursively flattens metadata values into human-readable "Parent > Child"
// label/value pairs instead of ever rendering raw JSON. Sensitive keys are
// redacted at every nesting level, not just the top level, so a non-sensitive
// parent key (e.g. "details") cannot smuggle a nested "token" or "authHeader"
// field into the UI.
function flattenMetaValue(
  label: string,
  value: unknown,
  depth: number,
  out: Array<[string, string]>,
): void {
  if (value === null || value === undefined) return;
  if (depth > META_MAX_FLATTEN_DEPTH) return;

  if (Array.isArray(value)) {
    const scalars = value
      .filter((v) => v === null || v === undefined || typeof v !== "object")
      .map((v) => formatMetaScalar(v))
      .filter((v): v is string => !!v);
    if (scalars.length === value.length && scalars.length > 0) {
      out.push([label, scalars.join(", ")]);
      return;
    }
    value.forEach((item, idx) => {
      flattenMetaValue(`${label} #${idx + 1}`, item, depth + 1, out);
    });
    return;
  }

  if (typeof value === "object") {
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (META_SENSITIVE_KEY_PATTERN.test(key) || META_HIDDEN_KEYS.has(key)) continue;
      flattenMetaValue(`${label} \u2013 ${humanizeMetaKey(key)}`, nested, depth + 1, out);
    }
    return;
  }

  const scalar = formatMetaScalar(value);
  if (scalar) out.push([label, scalar]);
}

function formatMetaValue(key: string, value: unknown): Array<[string, string]> {
  const rows: Array<[string, string]> = [];
  flattenMetaValue(humanizeMetaKey(key), value, 0, rows);
  return rows;
}

/** A saved figure as money. Text that is not a number is shown as it was submitted. */
const savings = (value: string | number | undefined) => value == null || value === "" ? undefined : Number.isFinite(Number(value)) ? formatMoney(Number(value), { cents: false }) : String(value);

function MetaDisplay({ meta }: { meta: ReviewQueueMeta }) {
  const knownRows: Array<[string, string]> = (
    [
      ["Contact", getContactName(meta)],
      ["Email", meta.email],
      ["Phone", meta.phone ? formatPhone(meta.phone) : undefined],
      ["Company", meta.companyName ?? meta.businessName],
      ["Came from", words(meta.source)],
      ["Industry", words(meta.industry ?? meta.vertical)],
      ["Monthly volume", volume(meta.monthlyVolume)],
      ["Current processor", meta.currentProcessor],
      ["Problems they named", Array.isArray(meta.painPoints) ? meta.painPoints.map(words).join(", ") : words(meta.painPoints)],
      ["Recommended program", words(meta.recommendedProgram)],
      ["Estimated yearly savings", savings(meta.estimatedSavings)],
      ["Campaign source", words(meta.utmSource)],
      ["Campaign", meta.utmCampaign],
      ["Subject", meta.subject],
      ["Category", words(meta.category)],
      ["Priority", words(meta.priority)],
      ["Description", meta.description],
      ["Goal", words(meta.offerPath ?? meta.goal)],
      ["Promo code", meta.promoCode],
    ] as Array<[string, string | undefined]>
  ).filter((row): row is [string, string] => !!row[1] && row[1] !== "—");

  // Second level: any remaining metadata keys not already shown above, so new
  // or unexpected fields from any current source still render instead of
  // silently disappearing behind a fixed whitelist.
  const extraRows: Array<[string, string]> = Object.entries(meta as Record<string, unknown>)
    .filter(([key]) => !META_CONSUMED_KEYS.has(key) && !META_HIDDEN_KEYS.has(key) && !META_SENSITIVE_KEY_PATTERN.test(key))
    .flatMap(([key, value]) => formatMetaValue(key, value));

  const rows = [...knownRows, ...extraRows];

  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing was submitted with this item.</p>;
  }

  return (
    <dl className="grid grid-cols-1 gap-y-2 text-sm">
      {rows.map(([label, value], idx) => (
        <div key={`${label}-${idx}`} className="flex flex-col sm:flex-row sm:gap-2">
          <dt className="shrink-0 text-muted-foreground sm:w-44">{label}</dt>
          <dd className="min-w-0 flex-1 text-foreground break-words [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function ReviewQueue() {
  const { toast } = useToast();
  const viewState=c4WorkspaceSelection(useSearch(),"reviewView",reviewQueueViews,"pending");
  const activeTab=viewState.value;
  const [,navigate]=useLocation();
  const setActiveTab=(value:StatusTab)=>navigate(reviewQueueUrl(window.location.search,window.location.hash,value));
  const [selectedItem, setSelectedItem] = useState<ReviewQueueItem | null>(null);
  const [approveDialogOpen, setApproveDialogOpen] = useState(false);
  const [selectedGhlWorkflow, setSelectedGhlWorkflow] = useState<string>("_none");
  const actorIdentity=useCrmActorIdentity();
  useEffect(()=>{setSelectedItem(null);setApproveDialogOpen(false);setSelectedGhlWorkflow("_none");},[actorIdentity]);

  const { data: checklistItems = [], isLoading: checklistLoading,isError:checklistError,refetch:retryChecklist } = useQuery<ChecklistItem[]>({
    queryKey: ["/api/review-queue/checklist-items"],
    queryFn:async({signal})=>{
      const response=await fetch("/api/review-queue/checklist-items",{credentials:"include",signal});
      if(!response.ok)throw new Error("Review checklist unavailable");
      const rows=await response.json();
      if(!Array.isArray(rows)||rows.some(row=>typeof row?.key!=="string"||typeof row?.label!=="string"))
        throw new Error("Review checklist shape unavailable");
      return rows;
    },
    staleTime: Infinity,
  });

  const { data: aggregates,isLoading:aggregatesLoading,isError:aggregatesError,refetch:retryAggregates } = useQuery<{ count: number; pending: number; approved: number; total: number; deadLetter?: { pending: number } }>({
    queryKey: ["/api/review-queue/pending-count"],
    queryFn:async({signal})=>{
      const response=await fetch("/api/review-queue/pending-count",{credentials:"include",signal});
      if(!response.ok)throw new Error("Review aggregate unavailable");
      const read=await response.json();
      if(![read?.pending,read?.approved,read?.total].every(n=>Number.isInteger(n)&&n>=0))
        throw new Error("Review aggregate shape unavailable");
      return read;
    },
    refetchInterval: 60000,
  });

  const { data: items = [], isLoading,isError:itemsError,error:itemsReadError,refetch:retryItems } = useQuery<ReviewQueueItem[]>({
    queryKey: ["/api/review-queue", activeTab],
    enabled:!viewState.issues.length,
    queryFn: async ({signal}) => {
      const url = activeTab === "all" ? "/api/review-queue" : `/api/review-queue?status=${activeTab}`;
      const res = await fetch(url, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Review records read failed`);
      const rows=await res.json();
      if(!Array.isArray(rows)||rows.some(r=>!Number.isInteger(r?.id)))throw new Error("Review collection unavailable");
      return rows;
    },
  });

  const { data: ghlWorkflows = [],isLoading:workflowsLoading,isError:workflowsError,refetch:retryWorkflows } = useQuery<GhlWorkflow[]>({
    queryKey: ["/api/integrations/ghl-workflow-registry"],
    queryFn: async ({signal}) => {
      const res = await fetch("/api/integrations/ghl-workflow-registry", { credentials: "include",signal });
      if (!res.ok) throw new Error("Workflow registry unavailable");
      const rows=await res.json();
      if(!Array.isArray(rows))throw new Error("Workflow registry shape unavailable");
      return rows;
    },
  });

  const { data: selectedItemFresh,isLoading:itemLoading,isFetching:itemFetching,isError:itemError,error:itemReadError,refetch:retryItem } = useQuery<ReviewQueueItem>({
    queryKey: ["/api/review-queue", selectedItem?.id],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/review-queue/${selectedItem!.id}`, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Selected review read failed`);
      const item=await res.json();
      if(item?.id!==selectedItem!.id)throw new Error("Selected review identity unavailable");
      return item;
    },
    enabled: !!selectedItem,
    staleTime:0,
    refetchOnMount:"always",
    refetchInterval: false,
  });

  // A row snapshot never regains edit authority after a failed/changed-actor read.
  const displayItem = itemLoading||itemFetching||itemError ? undefined : selectedItemFresh;
  const checklistAvailable=!checklistLoading&&!checklistError;
  const canEditCurrent=!!displayItem&&checklistAvailable&&!viewState.issues.length;
  const aggregatesAvailable=!aggregatesLoading&&!aggregatesError&&!!aggregates&&
    [aggregates.pending,aggregates.approved,aggregates.total].every(value=>Number.isInteger(value)&&value>=0);
  const checklistState = displayItem ? getChecklistState(displayItem) : {};
  const totalCount = checklistItems.length;
  const checkedCount = getCheckedCount(checklistState, checklistItems);
  const allChecked = totalCount > 0 && checkedCount === totalCount;

  const checklistMutation = useMutation({
    mutationFn: async ({ id, state }: { id: number; state: Record<string, boolean> }) => {
      if(!canEditCurrent||displayItem?.id!==id)throw new Error("Current review/checklist read required");
      const res = await apiRequest("PATCH", `/api/review-queue/${id}/checklist`, { checklistState: state });
      return res.json() as Promise<ReviewQueueItem>;
    },
    onSuccess: (data) => {
      queryClient.setQueriesData({ predicate: query => query.queryKey[0] === "/api/review-queue" && query.queryKey.includes(data.id) }, data);
      queryClient.invalidateQueries({ queryKey: ["/api/review-queue", activeTab] });
      queryClient.invalidateQueries({ queryKey: ["/api/review-queue/pending-count"] });
    },
    onError: error => toast({ title: "The checklist was not saved", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });

  const approveMutation = useMutation({
    mutationFn: async ({ id, ghlWorkflowId }: { id: number; ghlWorkflowId?: string }) => {
      if(!canEditCurrent||displayItem?.id!==id)throw new Error("Current review/checklist read required");
      const res = await apiRequest("POST", `/api/review-queue/${id}/approve`, {
        ghlWorkflowId: ghlWorkflowId || undefined,
      });
      return res.json() as Promise<ReviewQueueItem>;
    },
    onSuccess: () => {
      toast({ title: "Approved" });
      setApproveDialogOpen(false);
      setSelectedItem(null);
      queryClient.invalidateQueries({ queryKey: ["/api/review-queue", activeTab] });
      queryClient.invalidateQueries({ queryKey: ["/api/review-queue/pending-count"] });
    },
    onError: error => toast({ title: "Not approved", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });

  function handleChecklistToggle(key: string, checked: boolean) {
    if (!displayItem||!canEditCurrent||checklistMutation.isPending||approveMutation.isPending) return;
    const newState = { ...checklistState, [key]: checked };
    checklistMutation.mutate({ id: displayItem.id, state: newState });
  }

  function handleApprove() {
    if (!displayItem||!canEditCurrent||!allChecked||checklistMutation.isPending||approveMutation.isPending) return;
    approveMutation.mutate({
      id: displayItem.id,
      ghlWorkflowId: selectedGhlWorkflow !== "_none" ? selectedGhlWorkflow : undefined,
    });
  }

  function openReview(item:ReviewQueueItem,trigger:HTMLElement|null){
    // C1's shared modal records this connected caller for focus return.
    trigger?.focus();
    setSelectedGhlWorkflow("_none");
    setSelectedItem(item);
  }
  const displayLoading = isLoading;

  return (
    <div className="space-y-4" data-testid="page-review-queue">
      <div>
        <h2 className="text-xl font-semibold" data-testid="text-review-queue-title">Review queue</h2>
        <p className="mt-1 text-sm text-muted-foreground">Check each information request and quiz submission, then approve it.</p>
      </div>
      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {([["Waiting", "pending", "text-pending-count"], ["Approved", "approved", "text-approved-count"], ["All time", "total", "text-total-count"]] as const).map(([label, key, testId]) => (
          <div key={key} className="flex items-baseline gap-1.5"><dt className="text-muted-foreground">{label}</dt>
            <dd className="font-semibold tabular-nums" data-testid={testId}>{aggregatesAvailable ? aggregates![key] : aggregatesLoading ? "Loading" : "Unavailable"}</dd></div>))}
      </dl>
      {aggregatesError&&<CrmDataState state="unavailable" message="The totals could not be loaded. The list below is still correct." onRetry={()=>void retryAggregates()}/>}
      {checklistError&&<CrmDataState state="unavailable" message="The review checklist could not be loaded. You can read items, but you cannot complete or change them yet." onRetry={()=>void retryChecklist()}/>}
      <div className="flex items-center gap-4">
        <FilterButtons label="Review status" testId="tabs-status-filter" value={activeTab} onChange={value => setActiveTab(value as StatusTab)} options={[{ value: "pending", label: "Waiting", testId: "tab-pending" }, { value: "approved", label: "Approved", testId: "tab-approved" }, { value: "all", label: "All", testId: "tab-all" }]} />
      </div>

      {viewState.issues.length ? <CrmDataState state="unavailable" message="This link has conflicting filters. Pick Waiting, Approved or All."/>
      : itemsError ? <CrmDataState state={/^403:/.test(itemsReadError?.message||"")?"denied":"unavailable"} message="Review items could not be loaded. This does not mean you are caught up." onRetry={()=>void retryItems()}/>
      : displayLoading ? (
        <div role="status" aria-label="Loading review items" className="space-y-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-14 w-full" />)}</div>
      ) : items.length === 0 ? (
        <div className="rounded-lg border p-8 text-center text-sm">
          <p className="font-medium">{activeTab === "pending" ? "Nothing is waiting for review" : activeTab === "approved" ? "Nothing approved yet" : "No submissions yet"}</p>
          <p className="mt-1 text-muted-foreground">Information requests and quiz submissions from the website appear here.</p>
        </div>
      ) : (
        <div className="crm-dense-worklist rounded-lg border bg-card">
          <StaffTable singleAction aria-label="Review items">
            <TableHeader><TableRow><TableHead>Contact</TableHead><TableHead>Type</TableHead><TableHead>Submitted</TableHead><TableHead>Checklist</TableHead><TableHead>Status</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {items.map((item) => {
                const meta = getMetadata(item), name = getContactName(meta);
                const checked = getCheckedCount(getChecklistState(item), checklistItems);
                return (
                  <TableRow key={item.id} className="cursor-pointer hover:bg-muted/50" data-testid={`row-queue-item-${item.id}`}
                    onClick={event=>openReview(item,event.currentTarget.querySelector("button"))}>
                    <TableCell><div className="min-w-0"><p className="break-words font-medium" data-testid={`text-contact-name-${item.id}`}>{name}</p>
                      {(meta.email || meta.subject) && <p className="break-words text-sm text-muted-foreground [overflow-wrap:anywhere]">{meta.email || meta.subject}</p>}</div></TableCell>
                    <TableCell>{typeBadge(item.sourceType)}</TableCell>
                    <TableCell>{formatBusinessDate(item.createdAt)}</TableCell>
                    <TableCell><span className="tabular-nums" data-testid={`text-progress-${item.id}`}>{checklistAvailable ? `${checked} of ${totalCount} done` : "Unavailable"}</span></TableCell>
                    <TableCell>{statusBadge(item.status)}</TableCell>
                    <TableCell><Button variant="outline" size="sm" className="min-h-11 md:min-h-9" aria-label={`Open review for ${name}`} aria-haspopup="dialog" data-testid={`button-open-review-${item.id}`}
                      onClick={event=>{event.stopPropagation();openReview(item,event.currentTarget);}}>{item.status === "approved" ? "View" : "Review"}</Button></TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </StaffTable>
        </div>
      )}

      {aggregatesAvailable && (aggregates!.deadLetter?.pending ?? 0) > 0 && <DeadLetterHistory counts={aggregates!.deadLetter} />}

      {selectedItem && (
        <Sheet open onOpenChange={open=>{if(!open){setSelectedItem(null);setApproveDialogOpen(false);}}}>
          <SheetContent className="flex flex-col p-0" data-testid="sheet-review-record">
            <div className="flex items-center justify-between gap-3 pl-6 pr-16 py-4 border-b">
              <div className="flex items-center gap-2">
                {displayItem&&typeBadge(displayItem.sourceType)}
                <SheetTitle className="font-semibold text-base" data-testid="text-panel-title">
                  {!displayItem?"Review item":displayItem.sourceType === "rfi"
                    ? (getMetadata(displayItem).subject ?? "Information request")
                    : `Quiz lead: ${getContactName(getMetadata(displayItem))}`}
                </SheetTitle>
              </div>
            </div>
            <SheetDescription className="sr-only">Closing this panel does not save or approve anything.</SheetDescription>
            {!displayItem&&<div className="p-6 space-y-4">
              <CrmDataState state={itemError?(/^403:/.test(itemReadError?.message||"")?"denied":"unavailable"):"loading"} message={itemError ? "This review item could not be loaded, so it cannot be changed." : "Loading this review item…"} onRetry={itemError?()=>void retryItem():undefined}/>
              <Button variant="outline" onClick={()=>{setSelectedItem(null);setApproveDialogOpen(false);}} data-testid="button-cancel-review-read">Close</Button>
            </div>}

            {displayItem&&<>
            <ScrollArea className="flex-1">
              <div className="px-6 py-4 space-y-6">
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-sm font-semibold">What they submitted</h4>
                    {statusBadge(displayItem.status)}
                  </div>
                  <MetaDisplay meta={getMetadata(displayItem)} />
                </div>

                <Separator />

                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-semibold">Checklist</h4>
                    <span className="text-xs text-muted-foreground" data-testid="text-checklist-progress">
                      {checkedCount} of {totalCount} done
                    </span>
                  </div>
                  <Progress
                    label="Checks done"
                    value={totalCount > 0 ? (checkedCount / totalCount) * 100 : 0}
                    className="h-2 mb-4"
                    data-testid="progress-checklist"
                  />
                  <div>
                    {checklistItems.map((ci) => {
                      const isChecked = checklistState[ci.key] === true;
                      const isApproved = displayItem.status === "approved";
                      return (
                        <div key={ci.key} className="flex min-h-11 items-center gap-3">
                          <Checkbox
                            id={`check-${ci.key}`}
                            checked={isChecked}
                            disabled={isApproved || !canEditCurrent || checklistMutation.isPending||approveMutation.isPending}
                            onCheckedChange={(val) => handleChecklistToggle(ci.key, val === true)}
                            data-testid={`checkbox-${ci.key}`}
                          />
                          <Label
                            htmlFor={`check-${ci.key}`}
                            className="flex min-h-11 flex-1 cursor-pointer items-center text-sm font-normal"
                          >
                            {ci.label}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {displayItem.status === "approved" && (
                  <p className="text-sm text-muted-foreground">Approved {formatBusinessDate(displayItem.approvedAt, "on a date that was not recorded")}.{displayItem.ghlWorkflowId ? " A GoHighLevel workflow was chosen. The CRM cannot confirm that it ran." : ""}</p>
                )}
              </div>
            </ScrollArea>

            {displayItem.status !== "approved" && (
              <div className="px-6 py-4 border-t">
                <Button
                  className="min-h-11 w-full"
                   disabled={!canEditCurrent||!allChecked || approveMutation.isPending||checklistMutation.isPending}
                  onClick={() => setApproveDialogOpen(true)}
                  data-testid="button-approve"
                >
                  {!allChecked
                    ? `Finish the checklist to approve (${checkedCount} of ${totalCount})`
                    : "Approve"}
                </Button>
              </div>
            )}
            </>}
          </SheetContent>
        </Sheet>
      )}

      <Dialog open={approveDialogOpen} onOpenChange={setApproveDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Approve this submission?</DialogTitle>
            <DialogDescription>{selectedGhlWorkflow === "_none" ? "This marks the submission as reviewed. Nothing is sent." : "This marks the submission as reviewed and starts the chosen GoHighLevel workflow, which may contact this person."}</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label id="review-workflow-label">GoHighLevel workflow (optional)</Label>
               {workflowsError&&<CrmDataState state="unavailable" message="Workflows could not be loaded. You can still approve without one." onRetry={()=>void retryWorkflows()}/>}
               <Select value={selectedGhlWorkflow} onValueChange={setSelectedGhlWorkflow} disabled={workflowsLoading||workflowsError}>
                <SelectTrigger className="min-h-11" aria-labelledby="review-workflow-label" data-testid="select-ghl-workflow">
                  <SelectValue placeholder="No workflow" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_none">No workflow</SelectItem>
                  {ghlWorkflows.filter((w) => w.isSet).map((w) => (
                    <SelectItem key={w.id} value={w.id}>
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
               {!workflowsLoading&&!workflowsError&&ghlWorkflows.filter((w) => w.isSet).length === 0 && (
                <p className="text-xs text-muted-foreground">No workflows are set up yet.</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setApproveDialogOpen(false)} data-testid="button-cancel-approve">
              Cancel
            </Button>
            <Button
              onClick={handleApprove}
               disabled={!canEditCurrent||!allChecked||approveMutation.isPending||checklistMutation.isPending||
                 (selectedGhlWorkflow!=="_none"&&(workflowsLoading||workflowsError))}
              data-testid="button-confirm-approve"
            >
              {approveMutation.isPending ? "Approving…" : "Approve"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
