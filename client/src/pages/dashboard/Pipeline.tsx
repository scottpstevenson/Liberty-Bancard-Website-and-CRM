import { industryName } from "@shared/industries";
import { mayDiscard } from "@/lib/discard-changes";
import { Link as DashboardLink } from "wouter";
import {ContactProfileEditor} from "@/components/crm/ContactProfileEditor";
import {useRecoveryReview} from "@/hooks/use-recovery-review";
import {useRecoveryStates,retentionLabel} from "@/hooks/use-recovery-states";
import {useUrlParam} from "@/hooks/use-url-param";
import {RecordChangeActions} from "@/components/crm/RecordChangeActions";
import {RecoveryActions} from "@/components/crm/RecoveryActions";
import {SavedDealsTable} from "@/components/crm/SavedViewPresentation";
import {useSavedViewLayout} from "@/hooks/use-saved-view-layout";
import {defaultSavedLayout} from "@shared/saved-view-presentation";
import {OpportunityHandoffReview} from "@/components/crm/OpportunityHandoffReview";
import "@/styles/crm-domain-design.css";
import { recordedEmail } from "@/lib/record-text";
import {ShareRecordPanel} from "@/components/crm/Collaboration";
import { NewRequestsLane } from "@/components/crm/NewRequestsLane";
import { OriginalRequestCard } from "@/components/crm/OriginalRequestCard";
import {useArchiveReview} from "@/components/crm/ArchiveReview";
import { PageTitle } from "@/components/ui/page-header";
import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { useSearch, useLocation } from "wouter";
import { useMutation, type InfiniteData } from "@tanstack/react-query";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useWorkCommands, invalidateWorkFacts } from "@/hooks/use-work-commands";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest, queryClient, protectedContextToken, protectedScope } from "@/lib/queryClient";
import { bulkStageReason, requireDealTransitionObservation, DealTransitionObservationError } from "@/lib/deal-transition-observation";
import { dealCreatedToast, currentDealVersion, saveDealFields, dealSaveError, DealChangedError, readDeal, type DealRow } from "@/lib/save-deal";
import { companyOrigin } from "@/lib/company-return";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { RecordEditDrawer } from "@/components/crm/RecordEditDrawer";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Sparkles, Loader2, Download, ChevronDown, ChevronUp, Archive, Settings, ArrowUp, ArrowDown, Pencil, Trash2, RotateCcw, MoreHorizontal, TrendingUp, TrendingDown, AlertTriangle, Activity, FileText, Copy, ExternalLink, Send, CheckCircle2, History, User, Bot, Monitor, ShieldCheck, ShieldAlert, ShieldX, Clock, ListChecks, CheckSquare, Eye, Users, Search, Info, X } from "lucide-react";
import TerminalEconomicsCard from "@/components/TerminalEconomicsCard";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/hooks/use-toast";
import { ToastAction } from "@/components/ui/toast";
import { useAuth } from "@/hooks/use-auth";
import {useAuthorizedSelectedRecord} from "@/hooks/use-authorized-selected-record";
import { exportToCSV } from "@/lib/export-csv";
import { focusedBoardStages } from "@/lib/pipeline-focus";
import { businessInputToInstant, formatBusinessDateTime, instantToBusinessInput } from "@shared/business-time";
import { formatBusinessDate, formatMoney, formatPhone, plural } from "@shared/crm-format";
import { compactMoney, dealSummary, dealVolume, dealVolumeTotals, matchesDealFilters, monthlyVolumeAmount, parseMonthlyVolume, showsHandoffReview, showsManagerReview, wonDealGaps, wonGapMessage } from "@shared/deal-summary";
import { pipelineCohortState, pipelineStageSelection } from "@/lib/crm-destination-state";
import type { Deal, PipelineStage, Agent, AgentMerchant, CoBrandedProposal } from "@shared/schema";
import { SALES_STAGES, OFFER_PATHS, VERTICALS, OPEN_SALES_LEAD_STAGES } from "@shared/schema";
import Comments from "@/components/Comments";
import SavedFilterBar from "@/components/SavedFilterBar";
import DashboardErrorState from "@/components/DashboardErrorState";
import { useConfirmationFailedBatch } from "@/hooks/use-confirmation-failed-batch";
import { CrmPage, CrmDataState } from "@/components/crm/CrmPresentation";
import { ProductionScopeNote } from "@/components/crm/RecordClass";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { plainLabel } from "@/lib/plain-label";
import { DealActionsMenu, DealColumn, NO_OWNER, NO_OWNER_TONE, NextStepText, dealNames, type DealActions, type DealCardContext } from "@/components/pipeline/DealBoard";
import { DealCompanyPicker, MonthlyVolumeField, keepDialogForPicker, volumeInputValue, type LinkedCompany } from "@/components/pipeline/deal-fields";
import { FiltersButton, NO_DEAL_FILTERS, SelectField, asOptions, dealFilterCriteria, type DealFilterState } from "@/components/pipeline/PipelineFilters";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragStartEvent,
  type DragEndEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";

const STAGE_COLORS: Record<string, string> = {
  "New Lead": "bg-blue-500",
  "Enriched": "bg-teal-500",
  "Statement Received": "bg-indigo-500",
  "Review In Progress": "bg-violet-500",
  "Call Booked": "bg-cyan-500",
  "Proposal Sent": "bg-amber-500",
  "Negotiation / Follow-Up": "bg-orange-500",
  "Verbal Commit": "bg-purple-500",
  "Promise to Submit": "bg-rose-500",   // #513
  "Nurture / Not Now": "bg-slate-500",
  "Closed Won": "bg-green-600",
  "Closed Lost": "bg-red-500",
};

const PRESET_COLORS = [
  "#3b82f6", "#6366f1", "#8b5cf6", "#06b6d4", "#f59e0b",
  "#f97316", "#64748b", "#16a34a", "#ef4444", "#ec4899",
  "#14b8a6", "#84cc16",
];

interface MidSummary {
  dealId: number;
  midMasked: string;
  totalVolume: number;
  txCount: number;
  chargebackCount: number;
  trendPct: number|null;
  sparkline: number[];
  latestDate: string | null;
  fetchedAt: string | null;
}

type BulkStageOutcome = "confirmed" | "blocked" | "unknown" | "unattempted";
interface BulkStageResult {
  id: number;
  outcome: BulkStageOutcome;
  reason?: string | null;
  currentStage?: string | null;
}
interface BulkStageResponse {
  advanced: number;
  blocked: number;
  blockedDealIds: number[];
  results: BulkStageResult[];
  confirmedDealIds: number[];
  unresolvedDealIds: number[];
}

function VolumeSparkline({ values }: { values: number[] }) {
  if (!values || values.length < 2) return null;
  const w = 80;
  const h = 20;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const stepX = w / (values.length - 1);
  const points = values
    .map((v, i) => `${(i * stepX).toFixed(1)},${(h - ((v - min) / range) * h).toFixed(1)}`)
    .join(" ");
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="text-primary" data-testid="svg-deal-sparkline">
      <polyline
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

function DealMidBadge({ summary }: { summary: MidSummary | undefined }) {
  if (!summary) return null;
  const hasData = summary.sparkline.length > 0 && summary.totalVolume > 0;
  if (!hasData) {
    return (
      <Badge
        variant="outline"
        className="text-xs no-default-hover-elevate no-default-active-elevate"
        data-testid={`badge-no-volume-${summary.dealId}`}
        title={`Merchant ID ${summary.midMasked}, no processing in the last 30 days`}
      >
        <Activity className="w-3 h-3 mr-1 opacity-60" /> No activity
      </Badge>
    );
  }
  const trend = summary.trendPct;
  const trendUp = trend != null && trend > 0;
  return (
    <div className="flex items-center justify-between gap-2 rounded-md bg-muted/40 px-2 py-1.5" data-testid={`mid-summary-${summary.dealId}`}>
      <div className="flex flex-col min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-xs font-semibold tabular-nums" data-testid={`text-deal-volume-${summary.dealId}`}>
            {compactMoney(summary.totalVolume)} in 30 days
          </span>
          {summary.chargebackCount > 0 && (
            <Badge
              variant="outline"
              className="px-1 text-xs border-red-300 text-red-600 dark:text-red-400 no-default-hover-elevate no-default-active-elevate"
              data-testid={`badge-chargebacks-${summary.dealId}`}
              title={`${summary.chargebackCount} chargeback${summary.chargebackCount === 1 ? "" : "s"} in last 30 days`}
            >
              <AlertTriangle className="w-2.5 h-2.5 mr-0.5" />
              {plural(summary.chargebackCount, "chargeback")}
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-0.5 text-xs">
          {trendUp && <TrendingUp aria-hidden="true" className="w-2.5 h-2.5 text-green-600 dark:text-green-400" />}
          {trend != null && trend < 0 && <TrendingDown aria-hidden="true" className="w-2.5 h-2.5 text-red-600 dark:text-red-400" />}
          <span
            title="Last 15 days compared with the previous 15 days"
            className={trend == null || trend === 0 ? "text-muted-foreground" : trendUp ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}
            data-testid={`text-deal-trend-${summary.dealId}`}
          >
            {trend == null ? "No trend yet" : new Intl.NumberFormat("en-US", { style: "percent", signDisplay: "exceptZero", maximumFractionDigits: 1 }).format(trend / 100)}
          </span>
        </div>
      </div>
      <VolumeSparkline values={summary.sparkline} />
    </div>
  );
}

// ── Deal Quick-Edit Sheet ──────────────────────────────────────────────────
function DealQuickEditSheet({deal,open,onClose}:{deal:DealRow|null;open:boolean;onClose:()=>void}){
 const {toast}=useToast(),{user}=useAuth();
 // The parent clears deal as the Sheet closes. Its exit animation can unmount
 // the focus scope later, after the original menu item has disappeared.
 const openerId=useRef<Deal["id"] | null>(null);
 useEffect(()=>{if(open && deal) openerId.current=deal.id;},[open,deal?.id]);
 const context=JSON.stringify([protectedScope(user),deal?.id,open]),current=useRef(context);current.current=context;
 const [name,setName]=useState(''),[offer,setOffer]=useState(''),[volume,setVolume]=useState(''),[contactOpen,setContactOpen]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const opened=useRef<DealRow|null>(null);
 useEffect(()=>{opened.current=deal;setName(deal?.name??'');setOffer(deal?.offerPath??'');setVolume(volumeInputValue(deal?.totalVolume));setContactOpen(false);setBusy(false);setError('')},[context]);
 const contact=useQuery<any>({queryKey:['/api/contacts',deal?.contactId],enabled:open&&!!deal?.contactId,staleTime:0,retry:false,queryFn:async({signal})=>{const row=await(await apiRequest('GET',`/api/contacts/${deal!.contactId}`,undefined,undefined,signal)).json();if(row?.id!==deal?.contactId)throw Error('Linked contact unavailable');return row}});
 async function save(){
  const from=opened.current;if(!from||busy)return;
  const parsed=parseMonthlyVolume(volume);
  const updates:Record<string,unknown>={};
  if(name.trim()!==(from.name??''))updates.name=name.trim()||null;
  if(offer!==(from.offerPath??''))updates.offerPath=offer||null;
  if(volume!==volumeInputValue(from.totalVolume)){if(!parsed.ok){setError(parsed.message);return}updates.totalVolume=parsed.value}
  if(!Object.keys(updates).length){onClose();return}
  const submitted=context;setBusy(true);setError('');
  try{await saveDealFields(from,updates);await queryClient.invalidateQueries({queryKey:['/api/deals']});
   if(current.current===submitted){toast({title:'Deal saved'});onClose()}
  }catch(cause){if(current.current===submitted){if(cause instanceof DealChangedError)opened.current=cause.latest;setError(dealSaveError(cause))}}
  finally{if(current.current===submitted)setBusy(false)}
 }
 const dirty=!!opened.current&&(name!==(opened.current.name??'')||offer!==(opened.current.offerPath??'')||volume!==volumeInputValue(opened.current.totalVolume));
 const leave=()=>{if(!busy&&mayDiscard(dirty))onClose()};
 return <Sheet open={open} onOpenChange={v=>{if(!v)leave()}}><SheetContent className="flex w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-lg" data-testid="sheet-deal-quick-edit" onCloseAutoFocus={event=>{const caller=document.querySelector<HTMLButtonElement>(`[data-testid="button-deal-actions-${openerId.current}"]`);if(caller?.isConnected){event.preventDefault();caller.focus()}}}>
  <SheetHeader className="shrink-0 border-b px-5 py-4 pr-16"><SheetTitle>Edit deal details</SheetTitle><SheetDescription className="truncate">{deal?dealNames(deal).title:''}</SheetDescription></SheetHeader>
  <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
   <MonthlyVolumeField value={volume} onChange={setVolume} disabled={busy} statedVolumeBand={deal?.statedVolumeBand} testId="input-qe-deal-volume"/>
   <div className="space-y-1.5"><Label htmlFor="quick-edit-opportunity-name">Deal name</Label><Input id="quick-edit-opportunity-name" value={name} disabled={busy} onChange={e=>setName(e.target.value)} data-testid="input-qe-deal-name"/></div>
   <SelectField label="Offer path" value={offer} onChange={setOffer} disabled={busy} empty="Not chosen" options={asOptions(OFFER_PATHS)}/>
   {deal?.contactId&&<section className="space-y-2 rounded-md border p-3"><h3 className="text-sm font-medium">Contact</h3>{contact.isError?<CrmDataState state="unavailable" message="The contact did not load." onRetry={()=>void contact.refetch()}/>:!contact.data?<p role="status" className="text-sm text-muted-foreground">Loading the contact</p>:<div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm">{contact.data.companyName||[contact.data.firstName,contact.data.lastName].filter(Boolean).join(' ')||'Name not recorded'}</p><Button data-testid="edit-linked-profile" variant="outline" size="sm" onClick={()=>setContactOpen(true)}>Edit contact profile</Button><ContactProfileEditor contact={contact.data} open={contactOpen} onOpenChange={setContactOpen}/></div>}<p className="text-xs text-muted-foreground">The contact has its own Save. Saving here changes only the deal.</p></section>}
  </div>
  <div className="shrink-0 border-t bg-background px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{error&&<p role="alert" className="mb-2 text-sm text-destructive">{error}</p>}
   <div className="flex justify-end gap-2"><Button data-testid="cancel-opportunity-changes" variant="outline" disabled={busy} onClick={leave}>Cancel</Button><Button disabled={busy} data-testid="button-save-opportunity" onClick={()=>void save()}>{busy?'Saving':'Save changes'}</Button></div></div>
 </SheetContent></Sheet>;
}

// #1281 — Deal competitors section (inline component, uses existing /api/deal-competitors endpoints)
function DealCompetitorsSection({ dealId }: { dealId: number }) {
  const { data: competitors = [], isError, refetch } = useQuery<Array<{ id: number; competitorName: string; notes: string | null }>>({
    queryKey: ["/api/deal-competitors/deal", dealId],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/deal-competitors/deal/${dealId}`, undefined, undefined, signal)).json(),
  });
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const { toast } = useToast();

  const handleAdd = async () => {
    if (!newName.trim()) return;
    try {
      const res = await apiRequest("POST", "/api/deal-competitors", { dealId, competitorName: newName.trim() });
      if (!res.ok) throw new Error("Failed to add");
      setNewName("");
      setAdding(false);
      refetch();
    } catch (e: any) {
      toast({ title: "Competitor not added", description: getApiErrorMessage(e, "Check your connection, then try again."), variant: "destructive" });
    }
  };

  return (
    <div className="border-t pt-4" data-testid="deal-competitors-section">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4" aria-hidden="true" />Competitors</h3>
        <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(v => !v)}>{adding ? "Cancel" : "Add competitor"}</Button>
      </div>
      {adding && (
        <div className="flex gap-2 mb-2">
          <Input
            className="flex-1"
            aria-label="Competitor name"
            placeholder="Competitor name"
            value={newName}
            autoFocus
            onChange={e => setNewName(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter") handleAdd(); if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setAdding(false); setNewName(""); } }}
            data-testid="input-new-competitor"
          />
          <Button type="button" variant="outline" disabled={!newName.trim()} onClick={handleAdd}>Add</Button>
        </div>
      )}
      {isError && <p role="alert" className="text-xs text-destructive">Competitors could not be loaded. <button type="button" className="underline" onClick={() => void refetch()}>Try again</button></p>}
      {!isError && competitors.length === 0 && !adding && (
        <p className="text-sm text-muted-foreground">No competitors recorded.</p>
      )}
      <ul className="space-y-1">
        {competitors.map(c => (
          <li key={c.id} className="text-sm flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50 flex-shrink-0" />
            <span className="font-medium">{c.competitorName}</span>
            {c.notes && <span className="text-muted-foreground">{c.notes}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Saved fields that mean something to a person. Anything else in the audit record is left out. */
const HISTORY_FIELDS: Record<string, string> = {
  name: "Deal name", stage: "Stage", owner: "Owner", ownerName: "Owner", totalVolume: "Monthly volume", nextAction: "Next step", nextFollowUp: "Follow-up", notes: "Notes",
  offerPath: "Offer path", vertical: "Industry", expectedGoLiveDate: "Expected go-live", mid: "Merchant ID", effectiveRate: "Effective rate", totalFees: "Monthly fees",
  recommendedPath: "Recommendation", terminalRecommendation: "Terminal", fundingNotes: "Funding notes", topCostDrivers: "Biggest costs", boardingStatus: "Boarding", proposalStatus: "Proposal",
  terminalApprovalStatus: "Terminal approval", equipmentType: "Equipment",
};
function DealChangeHistory({ dealId }: { dealId: number }) {
  const { user } = useAuth();
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const { data: logs, isLoading, isError, refetch } = useQuery<Array<{
    id: number; action: string; beforeState: Record<string, unknown> | null;
    afterState: Record<string, unknown> | null; actorType: string | null;
    actorId: string | null; userId: string | null; createdAt: string; details?: Record<string, unknown> | null;
  }>>({
    queryKey: ["/api/audit-logs/entity", "deal", dealId],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/audit-logs/entity/deal/${dealId}?limit=50`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Deal change history unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid deal change history response");
      return data;
    },
    enabled: !!dealId,
    staleTime: 30000,
  });

  function fmtVal(field: string, v: unknown): string {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "boolean") return v ? "Yes" : "No";
    if (Array.isArray(v)) return v.map(String).join(", ");
    if (typeof v === "object") return "Updated";
    if (field === "nextFollowUp") return formatBusinessDateTime(String(v));
    if (field === "expectedGoLiveDate") return formatBusinessDate(String(v));
    if (field === "totalVolume" || field === "totalFees") return Number.isFinite(Number(v)) ? formatMoney(String(v)) : String(v);
    if (/Status$/.test(field)) return plainLabel(String(v));
    return String(v);
  }
  function getDiff(before: Record<string, unknown> | null, after: Record<string, unknown> | null) {
    if (!after) return [];
    const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after)]);
    const changes: Array<{ field: string; from: string; to: string }> = [];
    for (const k of keys) {
      if (!HISTORY_FIELDS[k] || !(k in after)) continue;
      const a = fmtVal(k, before?.[k] ?? null), b = fmtVal(k, after[k] ?? null);
      if (a !== b) changes.push({ field: HISTORY_FIELDS[k], from: a, to: b });
    }
    return changes;
  }

  // One save is recorded by more than one part of the system. Show it once, with the person and the values from whichever record has them.
  const entries = (logs ?? []).reduce<NonNullable<typeof logs>>((rows, entry) => {
    const last = rows[rows.length - 1];
    if (last && last.action === entry.action && last.action !== "deal_stage_transitioned" && Math.abs(new Date(last.createdAt).getTime() - new Date(entry.createdAt).getTime()) < 5_000) {
      rows[rows.length - 1] = { ...last, userId: last.userId ?? entry.userId, beforeState: last.beforeState ?? entry.beforeState, afterState: last.afterState ?? entry.afterState };
      return rows;
    }
    return [...rows, entry];
  }, []).filter(entry => entry.action !== "deal_updated" || !entry.afterState || getDiff(entry.beforeState, entry.afterState).length > 0);
  const title = (entry: (typeof entries)[number]) => {
    const move = entry.action === "deal_stage_transitioned" ? /^\d+:(.+):(.+)$/.exec(String(entry.details?.transitionKey ?? "")) : null;
    return move ? `Moved from ${move[1]} to ${move[2]}` : entry.action === "deal_stage_transitioned" ? "Stage changed" : plainLabel(entry.action);
  };

  if (isLoading) return <div className="py-4 text-sm text-muted-foreground">Loading the history</div>;
  if (isError) return <CrmDataState state="unavailable" message="The deal history could not be loaded." onRetry={()=>void refetch()}/>;
  if (!logs || logs.length === 0) return <div className="py-4 text-sm text-muted-foreground">No changes recorded yet.</div>;

  return (
    <div className="space-y-2 max-h-80 overflow-y-auto pr-1" data-testid="deal-change-history">
      {entries.map((entry) => {
        const isCreate = entry.action.endsWith("_created") || entry.beforeState === null;
        const diff = getDiff(entry.beforeState, entry.afterState);
        const isExpanded = expandedId === entry.id;
        return (
          <div key={entry.id} className="border rounded-md p-3 text-xs space-y-1" data-testid={`deal-history-entry-${entry.id}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 font-medium">
                {entry.actorType === "ai" ? <Bot className="h-3 w-3 text-purple-500" /> : entry.actorType === "system" ? null : <User className="h-3 w-3" />}
                <span>{title(entry)}</span>
              </div>
              <span className="text-muted-foreground shrink-0">
                {formatBusinessDateTime(entry.createdAt)}
              </span>
            </div>
            <div className="text-muted-foreground">
              {entry.actorType === "ai" ? "By the AI assistant" : entry.actorType === "system" ? "Automatic" : !entry.userId ? "Person not recorded" : entry.userId === user?.id ? "By you" : "By a teammate"}
            </div>
            
            {!isCreate && diff.length > 0 && (
              <>
                <button type="button" className="flex items-center gap-1 text-muted-foreground hover:text-foreground" aria-expanded={isExpanded} onClick={() => setExpandedId(isExpanded ? null : entry.id)} data-testid={`deal-history-toggle-${entry.id}`}>
                  {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  {diff.length} field{diff.length !== 1 ? "s" : ""} changed
                </button>
                {isExpanded && (
                  <div className="rounded border p-2 bg-muted/30 space-y-1" data-testid={`deal-history-diff-${entry.id}`}>
                    {diff.map((d, i) => (
                      <div key={i} className="grid grid-cols-[auto_1fr] gap-x-2">
                        <span className="font-medium text-muted-foreground whitespace-nowrap">{d.field}:</span>
                        <span className="break-all">
                          {d.from !== "—" && <span className="line-through text-muted-foreground mr-1">{d.from}</span>}
                          <span>{d.to}</span>
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

type DealDraft = {
  stage: string; notes: string; nextAction: string; nextFollowUp: string; expectedGoLiveDate: string; mid: string;
  vertical: string; offerPath: string; volume: string; owner: string; company: LinkedCompany | null;
};
const EMPTY_DRAFT: DealDraft = { stage: "", notes: "", nextAction: "", nextFollowUp: "", expectedGoLiveDate: "", mid: "", vertical: "", offerPath: "", volume: "", owner: "", company: null };
const dealDraft = (deal: DealRow): DealDraft => ({
  stage: deal.stage, notes: deal.notes ?? "", nextAction: deal.nextAction ?? "",
  nextFollowUp: deal.nextFollowUp ? instantToBusinessInput(deal.nextFollowUp) : "",
  expectedGoLiveDate: deal.expectedGoLiveDate ? new Date(deal.expectedGoLiveDate).toISOString().slice(0, 10) : "",
  mid: deal.mid ?? "", vertical: deal.vertical ?? "", offerPath: deal.offerPath ?? "", volume: volumeInputValue(deal.totalVolume),
  owner: deal.owner?.trim().toLowerCase() ?? "",
  company: deal.companyId ? { id: deal.companyId, name: deal.linkedCompanyName ?? "Linked company" } : null,
});
const sameDraftValue = (key: keyof DealDraft, a: DealDraft, b: DealDraft) => key === "company" ? a.company?.id === b.company?.id : a[key] === b[key];
/** Keeps what the person typed and takes the latest saved value for everything else. */
const rebaseDraft = (draft: DealDraft, opened: DealRow, latest: DealRow): DealDraft => {
  const before = dealDraft(opened), now = dealDraft(latest);
  return Object.fromEntries((Object.keys(draft) as Array<keyof DealDraft>).map((key) => [key, sameDraftValue(key, draft, before) ? now[key] : draft[key]])) as DealDraft;
};
const EMPTY_NEW_DEAL = { contactId: "", pipeline: "sales", stage: "New Lead", offerPath: "", notes: "", vertical: "", totalVolume: "", nextAction: "", company: null as LinkedCompany | null };
/** Days until a usual follow-up after each stage. */
const STAGE_FOLLOWUP_DAYS: Record<string, number> = {
  "Call Booked": 2, "Proposal Sent": 7, "Negotiation / Follow-Up": 3, "Verbal Commit": 1, "Statement Received": 2, "Review In Progress": 5,
};
const SORTS = [
  { value: "past_golive", label: "Past expected go-live" }, { value: "urgency", label: "Most urgent (size and timing)" },
  { value: "volume_desc", label: "Highest processed volume, 30 days" }, { value: "trending_down", label: "Processing volume trending down" },
  { value: "no_activity", label: "No processing activity" },
] as const;
type SortMode = "default" | (typeof SORTS)[number]["value"];
const OUTCOME_LABELS: Record<BulkStageOutcome, string> = { confirmed: "Moved", blocked: "Not moved", unknown: "Not confirmed", unattempted: "Not tried" };

const NOTICE = "rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200";

export default function Pipeline() {

  useAuth();
  return <PipelineWorkspace key={protectedContextToken()} />;
}

function PipelineWorkspace() {
  const archiveReview=useArchiveReview();
  const trashing=useRef(true);
  const trashReview=useRecoveryReview("deal",n=>{setDetailOpen(false);setSelectedDealIds(new Set());toast(trashing.current?{title:`${plural(n,"deal")} moved to Trash`,description:"You can restore it from Trash."}:{title:`${plural(n,"deal")} restored`})});
  const { toast } = useToast();
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === "admin" || user?.role === "manager";
  const [activeDeal, setActiveDeal] = useState<DealRow | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    // A short press starts a drag on touch screens, so a swipe still scrolls the board.
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );
  const [createOpen, setCreateOpen] = useState(false);

  const [selectedDeal, setSelectedDeal] = useState<DealRow | null>(null);
  const selectedDealRef = useRef(selectedDeal);
  selectedDealRef.current = selectedDeal;
  const [quickEditDeal, setQuickEditDeal] = useState<DealRow | null>(null);
  const checklistCommands = useWorkCommands("task");
  const checklistChange = useMutation({
    mutationFn: async ({ dealId, task }: { dealId: number; task: {id:number;authorityFence:number;status:string} }) => {
      const status = task.status === "completed" ? "pending" : "completed";
      const change = checklistCommands.edit(task, { status });
      const result = await (await apiRequest("PATCH", `/api/deals/${dealId}/underwriting-tasks/${task.id}`,change)).json();
      if (result?.id !== task.id || result.status !== status || !Number.isInteger(result.authorityFence)) {
        throw new Error("Checklist update was not confirmed.");
      }
    },
    onError: (_error, {dealId}) => {
      if (selectedDealRef.current?.id === dealId) toast({
        title:"Checklist item not saved",
        description:"Check whether it changed below, then try again.",
        variant:"destructive",
      });
    },
    onSettled: () => invalidateWorkFacts(),
  });
  // #1445 — Underwriting checklist tasks for the currently open deal
  const { data: uwTasks = [], isError: uwTasksError, isLoading: uwTasksLoading, refetch: refetchUwTasks } = useQuery<any[]>({
    queryKey: ["/api/deals", selectedDeal?.id, "underwriting-tasks"],
    queryFn: async ({ signal }) => {
      if (!selectedDeal?.id) return [];
      const res = await fetch(`/api/deals/${selectedDeal.id}/underwriting-tasks`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Underwriting work unavailable");
      const tasks: unknown = await res.json();
      if (!Array.isArray(tasks) || tasks.some(row => !Number.isInteger(row?.id) || !Number.isInteger(row.authorityFence)
        || typeof row.title !== "string" || typeof row.status !== "string")) throw new Error("Invalid underwriting work response");
      return tasks;
    },
    enabled: !!selectedDeal?.id && !!selectedDeal?.stage?.toLowerCase().includes("underwriting"),
    staleTime: 0,
  });
  const [detailOpen, setDetailOpen] = useState(false);
  const [selectingDeals, setSelectingDeals] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [sharingDealId, setSharingDealId] = useState<number | null>(null);
  const search = useSearch();
  const [, navigatePipeline] = useLocation();
  useEffect(()=>{
    const params=new URLSearchParams(search);
    if(params.get("create")!=="deal")return;
    params.delete("create");
    navigatePipeline("/dashboard/pipeline"+(params.size?"?"+params:""),{replace:true});
    setCreateOpen(true);
  },[search]);

  const selectedRecord=useAuthorizedSelectedRecord<DealRow>("/api/deals",search);
  const dealIdParam=selectedRecord.id;
  const [configOpen, setConfigOpen] = useState(false);
  const [configPipeline, setConfigPipeline] = useState("sales");
  const [addStageName, setAddStageName] = useState("");
  const [addStageColor, setAddStageColor] = useState("#6366f1");
  const [editingStage, setEditingStage] = useState<PipelineStage | null>(null);
  const [editStageName, setEditStageName] = useState("");
  const [editStageColor, setEditStageColor] = useState("");
  const [deleteConfirmStage, setDeleteConfirmStage] = useState<PipelineStage | null>(null);

  const [newDeal, setNewDeal] = useState(EMPTY_NEW_DEAL);
  const [createError, setCreateError] = useState("");

  // Terminal economics state
  const [terminalEcon, setTerminalEcon] = useState<{
    available: boolean;
    terminalModel?: string;
    terminalCost?: number;
    msrp?: number;
    estimatedMonthlyGrossProfit?: number;
    paybackMonths?: number | null;
    tier?: "green" | "yellow" | "red";
    greenThreshold?: number;
    yellowThreshold?: number;
    leaseComparison?: { competitorMonthlyLease: number; savingsVsLease3Year: number };
  } | null>(null);
  const [terminalEconLoading, setTerminalEconLoading] = useState(false);
  const [approvalActionPending, setApprovalActionPending] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");

  const loadTerminalEconomics = async (dealId: number) => {
    setTerminalEconLoading(true);
    try {
      const res = await fetch(`/api/deals/${dealId}/terminal-economics`, { credentials: "include" });
      if (res.ok) setTerminalEcon(await res.json());
      else setTerminalEcon(null);
    } catch { setTerminalEcon(null); }
    finally { setTerminalEconLoading(false); }
  };

  const handleTerminalApprove = async () => {
    if (!selectedDeal) return;
    setApprovalActionPending(true);
    try {
      const res = await apiRequest("POST", `/api/deals/${selectedDeal.id}/terminal-economics/approve`, {});
      if (res.ok) {
        toast({ title: "Terminal approved" });
        queryClient.invalidateQueries({ queryKey: ["/api/deals", { pipeline: "sales" }] });
        loadTerminalEconomics(selectedDeal.id);
      } else {
        const data = await res.json();
        toast({ title: data.message || "Approval failed", variant: "destructive" });
      }
    } catch { toast({ title: "Nothing was changed", description: "Check your connection, then try again.", variant: "destructive" }); }
    finally { setApprovalActionPending(false); }
  };

  const handleTerminalReject = async () => {
    if (!selectedDeal) return;
    setApprovalActionPending(true);
    try {
      const res = await apiRequest("POST", `/api/deals/${selectedDeal.id}/terminal-economics/reject`, { reason: approvalReason });
      if (res.ok) {
        toast({ title: "Terminal rejected" });
        queryClient.invalidateQueries({ queryKey: ["/api/deals", { pipeline: "sales" }] });
        loadTerminalEconomics(selectedDeal.id);
        setApprovalReason("");
      } else {
        const data = await res.json();
        toast({ title: data.message || "Rejection failed", variant: "destructive" });
      }
    } catch { toast({ title: "Nothing was changed", description: "Check your connection, then try again.", variant: "destructive" }); }
    finally { setApprovalActionPending(false); }
  };

  const handleCheckTerminalApproval = async (dealId: number) => {
    try {
      const res = await apiRequest("POST", `/api/deals/${dealId}/terminal-economics/check-approval`, {});
      if (res.ok) {
        const data = await res.json();
        if (data.approvalRequired && data.approvalStatus === "pending_approval") {
          toast({ title: "Manager approval required", description: "This terminal has a long payback period. An approval task has been created.", variant: "destructive" });
          queryClient.invalidateQueries({ queryKey: ["/api/deals", { pipeline: "sales" }] });
          loadTerminalEconomics(dealId);
        }
      }
    } catch (err) { console.error("[Pipeline] checkTerminalApproval error:", err); }
  };

  // Co-branded proposal state
  const [generatingProposal, setGeneratingProposal] = useState(false);
  const [dealProposals, setDealProposals] = useState<Array<{
    id: number; merchantName: string; status: string; viewCount: number;
    acceptedAt: string | null; deliveredAt: string | null; token: string; viewerUrl: string;
  }>>([]);
  const [dealProposalsLoading, setDealProposalsLoading] = useState(false);
  const [dealProposalsFailed, setDealProposalsFailed] = useState(false);
  const [proposalPlan, setProposalPlan] = useState("interchangePlus");

  // Cache for deal proposals to show badges on cards
  const [proposalsByDeal, setProposalsByDeal] = useState<Record<string, CoBrandedProposal[]>>({});
  const [proposalsFailedByDeal, setProposalsFailedByDeal] = useState<Record<string, boolean>>({});
  const [proposalsRetryingByDeal, setProposalsRetryingByDeal] = useState<Record<string, boolean>>({});

  const [selectedDealIds, setSelectedDealIds] = useState<Set<number>>(new Set());
  const [bulkStageResults, setBulkStageResults] = useState<BulkStageResult[] | null>(null);
  const [bulkUnresolvedIds, setBulkUnresolvedIds] = useState<Set<number>>(new Set());
  const hasUncertainStageSelection = Array.from(selectedDealIds).some(id => bulkUnresolvedIds.has(id));
  // #191 — Initialise filters from URL so bookmarks and back-nav work
  const _initParams = new URLSearchParams(search);
  const [showArchived, setShowArchivedRaw] = useState(() => _initParams.get("archived") === "true");
  const [sortMode, setSortModeRaw] = useState<SortMode>(
    () => (["default", "volume_desc", "trending_down", "no_activity", "urgency", "past_golive"].includes(_initParams.get("sort") ?? "")
      ? _initParams.get("sort") as any : "default")
  );
  const [groupFilterContactId, setGroupFilterContactIdRaw] = useState<number | null>(() => {
    const v = _initParams.get("group");
    const n = v ? Number(v) : NaN;
    return Number.isFinite(n) ? n : null;
  });

  // Sync filter state to URL
  const syncFiltersToUrl = (overrides: { archived?: boolean; sort?: string; group?: number | null }) => {
    const params = new URLSearchParams(search);
    const a = overrides.archived ?? showArchived;
    const s = overrides.sort ?? sortMode;
    const g = overrides.group !== undefined ? overrides.group : groupFilterContactId;
    if (a) params.set("archived", "true"); else params.delete("archived");
    if (s && s !== "default") params.set("sort", s); else params.delete("sort");
    if (g) params.set("group", String(g)); else params.delete("group");
    navigatePipeline(`/dashboard/pipeline?${params.toString()}`, { replace: true });
  };

  const setShowArchived = (v: boolean) => { setShowArchivedRaw(v); syncFiltersToUrl({ archived: v }); };
  const setSortMode = (v: SortMode) => { setSortModeRaw(v); syncFiltersToUrl({ sort: v }); };
  const setGroupFilterContactId = (v: number | null) => { setGroupFilterContactIdRaw(v); syncFiltersToUrl({ group: v }); };

  // Record editor. One draft, compared with the deal as it was opened, so only what the person changed is saved.
  const [draft, setDraft] = useState<DealDraft>(EMPTY_DRAFT);
  const edit = (patch: Partial<DealDraft>) => setDraft((current) => ({ ...current, ...patch }));
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [editAgentId, setEditAgentId] = useState<string>("none");
  // Won or lost asks for the reason inside the same dialog.
  const [closeReasonOpen, setCloseReasonOpen] = useState(false);
  const [closeReasonDraft, setCloseReasonDraft] = useState("");
  const [payarcApprovalReference, setPayarcApprovalReference] = useState("");
  // Board scope. Owner, search and the archive scope always apply; the filter group combines with "match all" or "match any".
  const [filters, setFilters] = useState<DealFilterState>(NO_DEAL_FILTERS);
  const [searchText, setSearchText] = useState("");
  const [repEmailFilter, setRepEmailFilter] = useState("");
  const changeFilters = (patch: Partial<DealFilterState>) => {
    // An owner and "no owner" can never both be true, so the newer choice wins.
    if (patch.unassigned) setRepEmailFilter("");
    setFilters((current) => ({ ...current, ...patch }));
  };
  const [hideEmptyStages, setHideEmptyStages] = useState(false);
  // Closed and parked stages open on demand; the board starts on the stages a rep works every day.
  const [showSecondaryStages, setShowSecondaryStages] = useState(false);
  const isMobile = useIsMobile();
  const [viewMode, setViewMode] = useUrlParam<"kanban"|"list">("view",window.matchMedia("(max-width:767px)").matches?"list":"kanban",raw=>raw==="kanban"||raw==="list"?raw:undefined);
  // A phone always gets the list: a board wider than the screen cannot be read or dragged there.
  const listView = viewMode === "list" || isMobile;
  const savedPipelineLayout=useSavedViewLayout("deal");
  useEffect(()=>{if(!new URLSearchParams(window.location.search).has("view")&&savedPipelineLayout!==defaultSavedLayout)setViewMode(savedPipelineLayout.viewType==="board"?"kanban":"list");},[savedPipelineLayout]);
  const [listSort, setListSort] = useState<{ column: string; direction: "asc" | "desc" }>({ column: "updated", direction: "desc" });
  const [countsOpen, setCountsOpen] = useState(false);
  const [autoProgressOpen, setAutoProgressOpen] = useState(false);
  const [proposalToSend, setProposalToSend] = useState<{ id: number; merchantName: string } | null>(null);
  const [sendingProposal, setSendingProposal] = useState(false);
  const [repPeriod, setRepPeriod] = useState<30 | 60 | 90>(30);

  const fetchSingleDealProposals = useCallback(async (dealId: number): Promise<CoBrandedProposal[] | null> => {
    const context=protectedContextToken();
    try {
      const pRes = await fetch(`/api/deals/${dealId}/co-branded-proposals`, { credentials: "include",signal:AbortSignal.timeout(10000) });
      if (pRes.ok) {
        const data: CoBrandedProposal[] = await pRes.json();
        if(context!==protectedContextToken()) return null;
        setProposalsByDeal(prev => ({ ...prev, [String(dealId)]: data }));
        setProposalsFailedByDeal(prev => { const next = { ...prev }; delete next[String(dealId)]; return next; });
        return data;
      } else {
        if(context!==protectedContextToken()) return null;
        // Clear stale cached proposals so the failure badge always takes precedence over old data
        setProposalsByDeal(prev => { const next = { ...prev }; delete next[String(dealId)]; return next; });
        setProposalsFailedByDeal(prev => ({ ...prev, [String(dealId)]: true }));
        return null;
      }
    } catch (err) {
      if(context!==protectedContextToken()) return null;
      console.error(`Error fetching proposals for deal ${dealId}:`, err);
      // Clear stale cached proposals so the failure badge always takes precedence over old data
      setProposalsByDeal(prev => { const next = { ...prev }; delete next[String(dealId)]; return next; });
      setProposalsFailedByDeal(prev => ({ ...prev, [String(dealId)]: true }));
      return null;
    }
  }, []);

  const retryDealProposals = useCallback(async (dealId: number) => {
    const context=protectedContextToken();
    setProposalsRetryingByDeal(prev => ({ ...prev, [String(dealId)]: true }));
    await fetchSingleDealProposals(dealId);
    if(context!==protectedContextToken()) return;
    setProposalsRetryingByDeal(prev => { const next = { ...prev }; delete next[String(dealId)]; return next; });
  }, [fetchSingleDealProposals]);

  // Registered cohort selector from the Today "new leads" action; derived from the URL on every render so reload and
  // Back/Forward restore it. Same population as the Today figure: sales deals created in the last 7 days.
  const wonLast30Days = new URLSearchParams(search).get("won")==="30d";
  const createdLast7Days = new URLSearchParams(search).get("created") === "7d";
  const savedSort=savedPipelineLayout.sorts.map(s=>s.field+"."+s.direction).join(",");
  const dealScopeFilters={...(savedSort?{savedSort}:{}),pipeline:"sales",includeArchived:String(showArchived),...(wonLast30Days?{wonLast30Days:"true"}:{}),...(createdLast7Days?{createdLast7Days:"true"}:{}),
    ...(["trending_down","no_activity"].includes(sortMode)?{processingSignal:sortMode}:{}),pastGoLive:String(sortMode==="past_golive"),
    // The combinable filters run on this page, over every loaded row, so "match any" and "match all" read the same deals and need no new request.
    ...(repEmailFilter?{assignedTo:repEmailFilter}:{}),...(groupFilterContactId?{groupContactId:String(groupFilterContactId)}:{})};
  const dealPagesQueryKey = ["/api/deals", dealScopeFilters] as const;
  type DealPage = { data: DealRow[]; total: number; stageDistribution:Record<string,number> };
  const { data: dealPages, isLoading: firstPageLoading, isFetchingNextPage, isFetchNextPageError, hasNextPage, fetchNextPage, isError: dealsError, refetch: refetchDeals } = useCrmInfiniteQuery<
    DealPage,
    Error,
    InfiniteData<DealPage, number>,
    typeof dealPagesQueryKey,
    number
  >({
    queryKey: dealPagesQueryKey,
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params=new URLSearchParams({limit:"250",offset:String(pageParam)});
      for(const [key,value] of Object.entries(dealScopeFilters))if(value!==undefined)params.set(key,value);
      const res = await fetch(`/api/deals?${params}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to fetch deals");
      const result = await res.json();
      if(!result || !Array.isArray(result.data) || !Number.isInteger(result.total) || result.total<0 ||
        !result.stageDistribution || typeof result.stageDistribution!=="object" || Array.isArray(result.stageDistribution) ||
        Object.values(result.stageDistribution).some(value=>!Number.isInteger(value)||Number(value)<0) ||
        result.data.some((deal:Deal)=>!Number.isInteger(deal.id)||typeof deal.stage!=="string"))
        throw new Error("Malformed Pipeline page/count response; no empty state is assumed.");
      return result;
    },
    getNextPageParam: (lastPage, pages) => {
      const offset = pages.reduce((total, page) => total + page.data.length, 0);
      return offset < lastPage.total ? offset : undefined;
    },
  });
  const allDealPages = dealPages?.pages ?? [];
  const dealsResult = allDealPages.length ? {
    data: allDealPages.flatMap(page => page.data),
    total: allDealPages[allDealPages.length - 1].total,
    stageDistribution:allDealPages[allDealPages.length-1].stageDistribution,
  } : undefined;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage && !isFetchNextPageError) void fetchNextPage();
  }, [hasNextPage, isFetchingNextPage, isFetchNextPageError, fetchNextPage, allDealPages.length]);
  const deals = dealsResult?.data;
  const retentionStates=useRecoveryStates("deal",(deals??[]).filter(d=>!!d.archivedAt).map(d=>d.id),isManagerOrAdmin);
  const hasCompleteDealSnapshot = Boolean(deals && dealsResult?.total === deals.length);
  const { data: pipelineMetrics } = useQuery<{
    sales: { total: number; stageDistribution: Record<string, number>; wonLast30Days: number };
  }>({
    // Read only when someone opens the counts; it is the slowest read this page can make.
    enabled:isManagerOrAdmin&&countsOpen,
    queryKey: ["/api/analytics/pipeline"],
    queryFn: async () => {
      const res = await fetch("/api/analytics/pipeline", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch pipeline metrics");
      return res.json();
    },
  });

  // Collect unique non-null contactIds from all loaded deals for the batch hook
  const dealContactIds = useMemo(
    () => (deals ?? []).map((d: Deal) => d.contactId).filter((id): id is number => id != null),
    [deals],
  );
  const { failedMap: confirmationFailedMap } = useConfirmationFailedBatch(dealContactIds);

  const midSummaries=useMemo(()=>Object.fromEntries((deals??[]).flatMap(deal=>{
    const summary=(deal as Deal&{processingSummary?:MidSummary|null}).processingSummary;
    return summary?[[String(deal.id),summary]]:[];
  })),[deals]);

  const [newDealContactChoice,setNewDealContactChoice]=useState<ContactChoice|null>(null);
  const [groupPickerOpen,setGroupPickerOpen]=useState(false);

  const { data: pipelineStages } = useQuery<PipelineStage[]>({
    queryKey: ["/api/pipeline-stages", configPipeline],
    queryFn: async () => {
      const res = await fetch(`/api/pipeline-stages?pipeline=${configPipeline}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch pipeline stages");
      return res.json();
    },
    enabled: configOpen,
  });

  const ownerOptions=useQuery<string[]>({
    queryKey:["/api/pipeline-owner-options?archived="+String(showArchived)],
    enabled:isManagerOrAdmin, staleTime:0,
  });
  const { data: agentsList, isError: agentsError, refetch: refetchAgents } = useQuery<Agent[]>({
    queryKey: ["/api/agents"],
    queryFn: async ({signal}) => {
      const res = await fetch("/api/agents", { credentials: "include",signal });
      if (!res.ok) throw new Error("Rep choices unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid rep choices response");
      return data;
    },
    enabled: isManagerOrAdmin,
  });

  const { data: dealAssignment } = useQuery<AgentMerchant | null>({
    queryKey: ["/api/agent-merchants/deal", selectedDeal?.id],
    queryFn: async () => {
      if (!selectedDeal) return null;
      const res = await fetch(`/api/agent-merchants/deal/${selectedDeal.id}`, { credentials: "include" });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: isManagerOrAdmin && detailOpen && !!selectedDeal,
  });

  const assignAgentMutation = useMutation({
    mutationFn: async ({ dealId, agentId }: { dealId: number; agentId: number | null }) => {
      const res = await apiRequest("PUT", `/api/agent-merchants/deal/${dealId}/assign`, { agentId });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-merchants/deal"] });
      queryClient.invalidateQueries({ queryKey: ["/api/my-day"] });
      toast({ title: "Residual agent saved" });
    },
    onError: (err: Error) => {
      toast({ title: "Residual agent not saved", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const createStageMutation = useMutation({
    mutationFn: async (data: { pipeline: string; stageName: string; color: string; sortOrder: number }) => {
      const res = await apiRequest("POST", "/api/pipeline-stages", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline-stages"] });
      setAddStageName("");
      setAddStageColor("#6366f1");
      toast({ title: "Stage created" });
    },
    onError: (err: Error) => {
      toast({ title: "Stage not created", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const updateStageMutation = useMutation({
    mutationFn: async ({ id, ...data }: { id: number; stageName?: string; color?: string }) => {
      const res = await apiRequest("PUT", `/api/pipeline-stages/${id}`, data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline-stages"] });
      setEditingStage(null);
      toast({ title: "Stage updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Stage not updated", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const deleteStageMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("DELETE", `/api/pipeline-stages/${id}`);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline-stages"] });
      setDeleteConfirmStage(null);
      toast({ title: "Stage deleted" });
    },
    onError: (err: Error) => {
      toast({ title: "Stage not deleted", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const reorderStagesMutation = useMutation({
    mutationFn: async (stages: { id: number; sortOrder: number }[]) => {
      const res = await apiRequest("POST", "/api/pipeline-stages/reorder", { stages });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/pipeline-stages"] });
    },
    onError: (err: Error) => {
      toast({ title: "Stages not reordered", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const pendingChange=useRef<{fingerprint:string;commandId:string}|null>(null);
  const localChange=async(ids:number[],operation:"archive"|"restore")=>{
    const items=ids.map(id=>{
      const row=deals?.find(d=>d.id===id)??(selectedDeal?.id===id?selectedDeal:null);
      if(!row) throw new Error("One of these deals is no longer in the list. Reload the page, then choose them again.");
      return {id,updatedAt:row.updatedAt?new Date(row.updatedAt).toISOString():null};
    });
    if(!await archiveReview.review({kind:"deal",ids,action:operation}))return null;
    const expectedActorId=user?.id,expectedAccountVersion=user?.accountVersion;
    const fingerprint=JSON.stringify([expectedActorId,expectedAccountVersion,operation,items]);
    if(pendingChange.current?.fingerprint!==fingerprint)pendingChange.current={fingerprint,commandId:crypto.randomUUID()};
    const {commandId}=pendingChange.current;
    const response=await (await apiRequest("POST","/api/deals/bulk-"+operation,{commandId,items,expectedActorId,expectedAccountVersion})).json();
    if(pendingChange.current?.commandId===commandId)pendingChange.current=null;
    return response;
  };
  const archiveDealMutation = useMutation({
    mutationFn: async (id: number) => {
      return localChange([id],"archive");
    },
    onSuccess: result => {
      if(!result)return;
      void queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith("/api/local-archive")});
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Deal archived" });
    },
    onError: (err: Error) => {
      toast({ title: "Deal not archived", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const restoreDealMutation = useMutation({
    mutationFn: async (id: number) => {
      return localChange([id],"restore");
    },
    onSuccess: result => {
      if(!result)return;
      void queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith("/api/local-archive")});
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: "Deal restored" });
    },
    onError: (err: Error) => {
      toast({ title: "Deal not restored", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const sortedStages = (pipelineStages || []).slice().sort((a, b) => a.sortOrder - b.sortOrder);
  // Presentation only: retain every actual recorded stage without inventing a
  // transition registry or silently dropping a legal legacy deal from both views.
  const displayStages = [...new Set<string>([
    ...SALES_STAGES, ...Object.keys(dealsResult?.stageDistribution ?? {}),
    ...(deals ?? []).map(deal=>deal.stage).filter((stage):stage is string=>typeof stage==="string"&&stage.length>0),
  ])];

  // Read out by screen readers while a deal is dragged: names and stages, never record numbers.
  const dragName = (id: UniqueIdentifier) => { const deal = deals?.find(row => row.id === id); return deal ? dealNames(deal).title : "Deal"; };
  const dragStage = (id: UniqueIdentifier | undefined) => typeof id === "string" ? id : deals?.find(row => row.id === id)?.stage;
  const dragAnnouncements: Announcements = {
    onDragStart: ({ active }) => `Picked up ${dragName(active.id)}.`,
    onDragOver: ({ active, over }) => over ? `${dragName(active.id)} is over ${dragStage(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) => over ? `${dragName(active.id)} was dropped on ${dragStage(over.id)}.` : `${dragName(active.id)} was not moved.`,
    onDragCancel: ({ active }) => `${dragName(active.id)} was not moved.`,
  };

  const handleDragStart = (event: DragStartEvent) => {
    const deal = deals?.find((d) => d.id === event.active.id);
    setActiveDeal(deal || null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveDeal(null);
    const { active, over } = event;
    if (!over) return;

    const activeDealId = active.id as number;
    const overStage = (over.data.current as any)?.stage || (over.data.current as any)?.sortable?.containerId;

    let newStage: string | null = null;

    if (typeof over.id === "string" && (SALES_STAGES as readonly string[]).includes(over.id)) {
      newStage = over.id;
    } else {
      const overDeal = deals?.find((d) => d.id === over.id);
      if (overDeal) {
        newStage = overDeal.stage;
      } else if (overStage && SALES_STAGES.includes(overStage)) {
        newStage = overStage;
      }
    }

    if (!newStage) return;

    const activeDealObj = deals?.find((d) => d.id === activeDealId);
    if (!activeDealObj || activeDealObj.stage === newStage) return;

    moveDeal(activeDealObj, newStage);
  };

  // Dragging and the card menu both come here. Winning or losing a deal asks why first, the same as changing the stage inside the deal.
  const moveDeal = (deal: DealRow, stage: string) => {
    if (deal.stage === stage) return;
    if (stage === "Closed Won" || stage === "Closed Lost") {
      openDealDetail(deal);
      setDraft({ ...dealDraft(deal), stage });
      setPayarcApprovalReference("");
      setCloseReasonOpen(true);
      return;
    }
    updateDealMutation.mutate({ id: deal.id, stage, expectedStage: deal.stage });
  };

  const getDealsInStage = (stageName: string) => {
    return (deals || []).filter((d) => d.stage === stageName).length;
  };

  const handleAddStage = () => {
    if (!addStageName.trim()) return;
    const maxOrder = sortedStages.length > 0 ? Math.max(...sortedStages.map((s) => s.sortOrder)) : -1;
    createStageMutation.mutate({
      pipeline: configPipeline,
      stageName: addStageName.trim(),
      color: addStageColor,
      sortOrder: maxOrder + 1,
    });
  };

  const handleMoveStage = (stage: PipelineStage, direction: "up" | "down") => {
    const idx = sortedStages.findIndex((s) => s.id === stage.id);
    if (direction === "up" && idx <= 0) return;
    if (direction === "down" && idx >= sortedStages.length - 1) return;
    const swapIdx = direction === "up" ? idx - 1 : idx + 1;
    const reordered = sortedStages.map((s, i) => {
      if (i === idx) return { id: s.id, sortOrder: swapIdx };
      if (i === swapIdx) return { id: s.id, sortOrder: idx };
      return { id: s.id, sortOrder: i };
    });
    reorderStagesMutation.mutate(reordered);
  };

  const handleSaveEditStage = () => {
    if (!editingStage || !editStageName.trim()) return;
    updateStageMutation.mutate({
      id: editingStage.id,
      stageName: editStageName.trim(),
      color: editStageColor,
    });
  };

  const createDealMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/deals", data);
      return res.json();
    },
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      setCreateOpen(false);
      setNewDeal(EMPTY_NEW_DEAL);
      setNewDealContactChoice(null);
      toast(dealCreatedToast(created));
    },
    onError: (err: Error) => setCreateError(getApiErrorMessage(err, "The deal was not created. Check your connection, then try again.")),
  });

  const updateDealMutation = useMutation({
    onMutate: async variables => {
      const context = protectedContextToken();
      const scopedKey = [...dealPagesQueryKey, protectedScope(user)];
      await queryClient.cancelQueries({ queryKey: scopedKey, exact: true });
      if (context !== protectedContextToken()) throw new Error("You switched account while this was saving. Nothing was changed.");
      const previous = queryClient.getQueryData<InfiniteData<DealPage, number>>(scopedKey);
      const previousDeal = previous?.pages.flatMap(page => page.data).find(deal => deal.id === variables.id);
      if (typeof variables.stage === "string") {
        try {
          if(typeof variables.expectedStage!=="string")throw new DealTransitionObservationError("The current stage of this deal could not be confirmed. Nothing was changed. Reload the board, then try again.");
          const observed=await (await apiRequest("GET",`/api/deals/${variables.id}/transition-options`)).json();
          requireDealTransitionObservation(observed,variables.id,variables.expectedStage,variables.stage);
          if(context!==protectedContextToken())throw new DealTransitionObservationError("You switched account while this was saving. Nothing was changed.");
        } catch(error) {
          throw new DealTransitionObservationError(error instanceof DealTransitionObservationError?error.message:
            "The current stage of this deal could not be read. Nothing was changed. Check your connection, then try again.",context);
        }
        queryClient.setQueryData<InfiniteData<DealPage, number>>(scopedKey, old => old ? ({
          ...old, pages: old.pages.map(page => ({
            ...page, data: page.data.map(deal => deal.id === variables.id
              ? { ...deal, stage: variables.stage as string } : deal),
          })),
        }) : old);
      }
      return { context, scopedKey, previousDeal };
    },
    // `opened` is the deal as the person saw it. With it, a save is refused if someone else changed the same fields since.
    mutationFn: async ({ id, opened, keepOpen: _keepOpen, ...data }: { id: number; expectedStage?: string; opened?: DealRow; keepOpen?: boolean } & Record<string, unknown>) => {
      const fields = Object.keys(data).filter(field => !["stage", "expectedStage", "payarcApprovalReference"].includes(field));
      const expectedUpdatedAt = opened ? (await currentDealVersion(opened, fields)).expectedUpdatedAt : undefined;
      const res = await apiRequest("PUT", `/api/deals/${id}`, { ...data, ...(expectedUpdatedAt ? { expectedUpdatedAt } : {}) });
      return res.json();
    },
    onSuccess: (_data, variables, context) => {
      if (context?.context !== protectedContextToken()) return;
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      const shown = selectedDealRef.current;
      if (shown?.id === variables.id && variables.keepOpen) {
        // A single action inside the deal: keep it open with whatever the person has typed.
        const latest = { ...shown, ...(_data as Partial<DealRow>) };
        setDraft(current => rebaseDraft(current, shown, latest));
        setSelectedDeal(latest);
      } else if (shown?.id === variables.id) {
        setDetailOpen(false);
        setSelectedDeal(current => current?.id === variables.id ? null : current);
      }
      toast({ title: typeof variables.stage === "string" ? `Moved to ${variables.stage}` : "Deal saved" });
    },
    onError: async (err: Error, variables, context) => {
      if(err instanceof DealTransitionObservationError){
        if(err.scope===protectedContextToken()&&!variables.opened)toast({title:"Deal not moved",description:err.message,variant:"destructive"});
        return;
      }
      if (context?.context !== protectedContextToken()) return;
      if (context.previousDeal) {
        queryClient.setQueryData<InfiniteData<DealPage, number>>(context.scopedKey, old => old ? ({
          ...old, pages: old.pages.map(page => ({
            ...page, data: page.data.map(deal => deal.id === variables.id ? context.previousDeal! : deal),
          })),
        }) : old);
      }
      let readbackNote = "";
      if (typeof variables.stage === "string" && !(err instanceof DealChangedError)) {
        try {
          const response = await apiRequest("GET", `/api/deals/${variables.id}`);
          const authoritativeDeal = await response.json() as DealRow;
          if (context.context !== protectedContextToken()) return;
          queryClient.setQueryData<InfiniteData<DealPage, number>>(context.scopedKey, old => old ? ({
            ...old,
            pages: old.pages.map(page => ({
              ...page,
              data: page.data.map(deal => deal.id === authoritativeDeal.id ? { ...deal, ...authoritativeDeal } : deal),
            })),
          }) : old);
          if (selectedDealRef.current?.id === authoritativeDeal.id) {
            const shown = selectedDealRef.current;
            setDraft(current => ({ ...rebaseDraft(current, shown, authoritativeDeal), stage: authoritativeDeal.stage }));
            setSelectedDeal({ ...shown, ...authoritativeDeal });
          }
          readbackNote = ` It is in ${authoritativeDeal.stage}.`;
        } catch {
          readbackNote = " Its current stage could not be read, so check the board before moving it again.";
        }
      }
      if (context.context !== protectedContextToken()) return;
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      if (!variables.opened) toast({ title: "Deal not saved", description: `${dealSaveError(err)}${readbackNote}`, variant: "destructive" });
    },
  });

  const autoProgressMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/ai/auto-progress-deals");
      return res.json();
    },
    onSuccess: (data: { progressed: number; progressions: Array<{ dealId: number; from: string; to: string; reason: string }> }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      if (data.progressed === 0) {
        toast({ title: "No deals were ready to move" });
      } else {
        toast({ title: `${plural(data.progressed, "deal")} moved forward`, description: data.progressions.map(p => { const row = deals?.find(deal => deal.id === p.dealId); return `${row ? dealNames(row).title : "A deal"}: ${p.from} to ${p.to}`; }).join(", ") });
      }
    },
    onError: (err: Error) => {
      toast({ title: "Deals were not moved", description: getApiErrorMessage(err, "Check your connection, then try again."), variant: "destructive" });
    },
  });

  const bulkStageMutation = useMutation({
    onMutate:()=>({context:protectedContextToken()}),
    mutationFn: async ({ dealIds, stage }: { dealIds: number[]; stage: string }) => {
      const expectedStages=Object.fromEntries(dealIds.map(id=>{
        const displayed=deals?.find(deal=>deal.id===id);
        if(!displayed)throw new Error("One of the selected deals is no longer in the list. Reload the page, then choose them again.");
        return [id,displayed.stage];
      }));
      const res = await apiRequest("POST", "/api/deals/bulk-stage", { dealIds, stage,expectedStages });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Failed to move deals");
      }
      return res.json() as Promise<BulkStageResponse>;
    },
    onSuccess: (result,_variables,context) => {
      if(context?.context!==protectedContextToken())return;
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      const confirmedIds = new Set(result.confirmedDealIds ?? []);
      const unresolvedIds = new Set(result.unresolvedDealIds ?? result.results
        .filter(row => row.outcome === "unknown" || row.outcome === "unattempted")
        .map(row => row.id));
      setSelectedDealIds(current => new Set([...current].filter(id => !confirmedIds.has(id))));
      setBulkUnresolvedIds(previous => new Set([...previous, ...unresolvedIds]));
      setBulkStageResults(previous => {
        const byDealId = new Map((previous ?? []).map(row => [row.id, row]));
        (result.results ?? []).forEach(row => byDealId.set(row.id, row));
        return Array.from(byDealId.values());
      });
      const unknownCount = result.results.filter(row => row.outcome === "unknown").length;
      const unattemptedCount = result.results.filter(row => row.outcome === "unattempted").length;
      const blockedCount = result.results.filter(row => row.outcome === "blocked").length;
      const confirmedCount = confirmedIds.size;
      toast({
        title: unknownCount || unattemptedCount
          ? `${plural(confirmedCount, "deal")} moved, then the move stopped`
          : `${plural(confirmedCount, "deal")} moved${blockedCount ? `, ${blockedCount} not moved` : ""}`,
        description: unknownCount || unattemptedCount || blockedCount ? "Deals that did not move are still selected. The reasons are listed above the board." : undefined,
        variant: unknownCount || unattemptedCount || blockedCount ? "destructive" : "default",
      });
    },
    onError: (err: Error,variables,context) => {
      if(context?.context!==protectedContextToken())return;
      // Middleware denies these requests before any per-record dispatch.
      // Keep the selection, but do not invent an unknown partial outcome.
      if(/^(401|403):/.test(err.message)){
        toast({title:"You cannot move these deals",description:"No deals moved. Ask a manager to move them, or open one deal to change its stage.",variant:"destructive"});
        return;
      }
      setBulkUnresolvedIds(previous=>new Set([...previous,...variables.dealIds]));
      void queryClient.invalidateQueries({queryKey:["/api/deals"]});
      setBulkStageResults(previous=>[...(previous??[]).filter(row=>!variables.dealIds.includes(row.id)),...variables.dealIds.map(id=>({id,outcome:"unknown" as const,reason:"The answer did not arrive, so this deal may or may not have moved."}))]);
      toast({ title: "The move could not be confirmed", description: "Some deals may have moved. Check their current stages before trying again.", variant: "destructive" });
    },
  });

  const bulkArchiveMutation = useMutation({
    mutationFn: async (dealIds: number[]) => {
      return localChange(dealIds,"archive");
    },
    onSuccess: result => {
      if(!result)return;
      void queryClient.invalidateQueries({predicate:q=>String(q.queryKey[0]).startsWith("/api/local-archive")});
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      setSelectedDealIds(new Set());
      toast({ title: "Deals archived" });
    },
    onError: (err: Error) => {
      toast({ title: "Deals not archived", description: getApiErrorMessage(err, "Nothing was changed. Try again."), variant: "destructive" });
    },
  });

  const toggleDealSelection = (dealId: number) => {
    setSelectedDealIds((prev) => {
      const next = new Set(prev);
      if (next.has(dealId)) {
        next.delete(dealId);
      } else {
        next.add(dealId);
      }
      return next;
    });
  };

  const reconcileUnresolvedBulkMoves = async () => {
    const refreshed = await refetchDeals();
    const pages = refreshed.data?.pages ?? [];
    const latestPage = pages[pages.length - 1];
    const currentDeals = pages.flatMap(page => page.data);
    if (refreshed.isError || !latestPage || latestPage.total !== currentDeals.length) {
      toast({
        title: "Current stages could not be checked",
        description: "Not every deal loaded. The unconfirmed deals stay selected and cannot be moved until the check succeeds.",
        variant: "destructive",
      });
      return;
    }
    const stageById = new Map(currentDeals.map(deal => [deal.id, deal.stage]));
    setBulkStageResults(previous => previous?.map(row =>
      bulkUnresolvedIds.has(row.id) && stageById.has(row.id)
        ? { ...row, currentStage: stageById.get(row.id) }
        : row,
    ) ?? null);
    setBulkUnresolvedIds(new Set());
    toast({ title: "Current stages checked", description: "Look at where each deal is now before moving it again." });
  };

  const handleCreateDeal = () => {
    if(user?.role==="agent"&&!newDeal.contactId){
      setCreateError("Choose one of your contacts first. A deal you create has to belong to a contact assigned to you.");
      return;
    }
    if (!newDeal.contactId && !newDeal.company) {
      setCreateError("Choose a contact or link a company, so the deal has a name.");
      return;
    }
    const volume = parseMonthlyVolume(newDeal.totalVolume);
    if (!volume.ok) { setCreateError(volume.message); return; }
    setCreateError("");
    createDealMutation.mutate({
      pipeline: newDeal.pipeline,
      stage: newDeal.stage,
      notes: newDeal.notes || undefined,
      offerPath: newDeal.offerPath || undefined,
      vertical: newDeal.vertical || undefined,
      nextAction: newDeal.nextAction.trim() || undefined,
      totalVolume: volume.value ?? undefined,
      companyId: newDeal.company?.id,
      contactId: newDeal.contactId ? Number(newDeal.contactId) : undefined,
    });
  };

  const saveDeal = async (reason?: string) => {
    const opened = selectedDeal;
    if (!opened || saving) return;
    const before = dealDraft(opened), context = protectedContextToken();
    const changed = (key: keyof DealDraft) => !sameDraftValue(key, draft, before);
    const updates: Record<string, unknown> = {};
    if (changed("volume")) {
      const volume = parseMonthlyVolume(draft.volume);
      if (!volume.ok) { setCloseReasonOpen(false); setSaveError(volume.message); return; }
      updates.totalVolume = volume.value;
    }
    if (changed("nextAction")) updates.nextAction = draft.nextAction.trim() || null;
    if (changed("nextFollowUp")) {
      const due = draft.nextFollowUp ? businessInputToInstant(draft.nextFollowUp) : null;
      if (draft.nextFollowUp && !due) { setCloseReasonOpen(false); setSaveError("Enter the follow-up as a full date and time, or clear it."); return; }
      updates.nextFollowUp = due?.toISOString() ?? null;
    }
    if (changed("expectedGoLiveDate")) updates.expectedGoLiveDate = draft.expectedGoLiveDate ? new Date(draft.expectedGoLiveDate).toISOString() : null;
    if (changed("vertical")) updates.vertical = draft.vertical || null;
    if (changed("offerPath")) updates.offerPath = draft.offerPath || null;
    if (changed("company")) updates.companyId = draft.company?.id ?? null;
    if (changed("notes")) updates.notes = draft.notes;
    // The reason is added under the notes already on the deal; it never replaces them.
    if (reason?.trim()) updates.notes = [draft.notes.trim(), `${draft.stage}: ${reason.trim()}`].filter(Boolean).join("\n\n");
    const stageChanged = changed("stage"), ownerChanged = changed("owner") && !!draft.owner, midChanged = draft.mid.trim() !== before.mid.trim();
    if (midChanged && !draft.mid.trim()) {
      toast({
        title: "A merchant ID cannot be cleared here",
        description: "Close it in Merchant IDs instead, so it stays in the history.",
        action: (
          <ToastAction altText="Open Merchant IDs" onClick={() => navigatePipeline("/dashboard/boarding?view=mid-registry")} data-testid="toast-action-mid-registry">
            Open Merchant IDs
          </ToastAction>
        ),
        variant: "destructive",
      });
      edit({ mid: before.mid });
      return;
    }
    if (!Object.keys(updates).length && !stageChanged && !ownerChanged && !midChanged) { setCloseReasonOpen(false); setDetailOpen(false); return; }

    setSaving(true); setSaveError("");
    let baseline = opened;
    try {
      // Nothing is written until every field this save touches is known to be as the person saw it.
      if (Object.keys(updates).length || ownerChanged) await currentDealVersion(opened, [...Object.keys(updates), ...(ownerChanged ? ["owner"] : [])]);
      if (midChanged) {
        // REV-05A: MID changes go only through the canonical service, never the generic deal PUT.
        await apiRequest("PUT", `/api/admin/merchants/${opened.id}/mid`, { mid: draft.mid.trim() });
        baseline = { ...baseline, mid: draft.mid.trim() };
      }
      if (ownerChanged) {
        const latest = await readDeal(opened.id);
        await apiRequest("POST", "/api/records/deal-owners", {
          commandId: crypto.randomUUID(), expectedActorId: user?.id, expectedAccountVersion: user?.accountVersion, owner: draft.owner,
          items: [{ id: opened.id, owner: latest.owner ?? null, updatedAt: latest.updatedAt ? new Date(latest.updatedAt).toISOString() : null }],
        });
        baseline = { ...baseline, owner: draft.owner };
      }
      if (Object.keys(updates).length || stageChanged) {
        await updateDealMutation.mutateAsync({
          id: opened.id, ...updates, opened: baseline,
          ...(stageChanged ? { stage: draft.stage, expectedStage: opened.stage } : {}),
          ...(draft.stage === "Closed Won" && stageChanged && payarcApprovalReference.trim() ? { payarcApprovalReference: payarcApprovalReference.trim() } : {}),
        });
      } else {
        await queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
        toast({ title: "Deal saved" });
        setDetailOpen(false); setSelectedDeal(null);
      }
      if (ownerChanged) void queryClient.invalidateQueries({ predicate: q => /^\/api\/(home|collaborations|pipeline-owner-options|search)/.test(String(q.queryKey[0])) });
      if (context === protectedContextToken()) { setCloseReasonOpen(false); setCloseReasonDraft(""); setPayarcApprovalReference(""); }
    } catch (error) {
      if (context !== protectedContextToken() || selectedDealRef.current?.id !== opened.id) return;
      setCloseReasonOpen(false);
      const latest = error instanceof DealChangedError ? error.latest : baseline !== opened ? baseline : null;
      if (latest) { setDraft(current => rebaseDraft(current, opened, latest)); setSelectedDeal(current => current?.id === latest.id ? { ...current, ...latest } : current); }
      setSaveError(dealSaveError(error));
    } finally {
      setSaving(false);
    }
  };

  const dealDirty = !!selectedDeal && (closeReasonDraft.trim() !== "" || (Object.keys(draft) as Array<keyof DealDraft>).some(key => !sameDraftValue(key, draft, dealDraft(selectedDeal))));
  const handleUpdateDeal = () => {
    if (!selectedDeal) return;
    // Winning or losing a deal asks why before it is saved.
    if (draft.stage !== selectedDeal.stage && (draft.stage === "Closed Won" || draft.stage === "Closed Lost")) {
      setPayarcApprovalReference("");
      setSaveError("");
      setCloseReasonOpen(true);
      return;
    }
    void saveDeal();
  };

  const openDealDetail = (deal: DealRow) => {
    setSelectedDeal(deal);
    setDraft(dealDraft(deal));
    setSaveError("");
    setCloseReasonOpen(false);
    setCloseReasonDraft("");
    setEditAgentId("none");
    setDetailOpen(true);
    setTerminalEcon(null);
    setDealProposalsFailed(false);
    if (!Object.prototype.hasOwnProperty.call(proposalsByDeal, String(deal.id)) && !proposalsFailedByDeal[String(deal.id)]) {
      void retryDealProposals(deal.id);
    }
    if ((deal as any).partnerOrgId) {
      setDealProposals([]);
      loadDealProposals(deal.id).catch(err => console.error("[Pipeline] loadDealProposals", err));
    } else {
      setDealProposals([]);
    }
    if ((deal as any).terminalRecommendation) {
      loadTerminalEconomics(deal.id).catch(err => console.error("[Pipeline] loadTerminalEconomics", err));
    }
  };

  const loadDealProposals = async (dealId: number) => {
    setDealProposalsLoading(true);
    setDealProposalsFailed(false);
    try {
      // fetchSingleDealProposals updates the board cache (proposalsByDeal / proposalsFailedByDeal)
      // as a side-effect, keeping the Kanban card and the detail panel in sync via one fetch path.
      const data = await fetchSingleDealProposals(dealId);
      if (data !== null) {
        setDealProposals(data as any);
        setDealProposalsFailed(false);
      } else {
        setDealProposalsFailed(true);
      }
    } catch (err) {
      console.error("[Pipeline] loadDealProposals error:", err);
      setDealProposalsFailed(true);
    } finally { setDealProposalsLoading(false); }
  };

  const handleGenerateCoBrandedProposal = async () => {
    if (!selectedDeal) return;
    if (!(selectedDeal as any).partnerOrgId) {
      toast({ title: "No partner is linked to this deal", description: "Link a partner first, then create the proposal.", variant: "destructive" });
      return;
    }
    setGeneratingProposal(true);
    try {
      const res = await apiRequest("POST", `/api/deals/${selectedDeal.id}/co-branded-proposal`, { pricingPlan: proposalPlan });
      if (!res.ok) {
        const data = await res.json();
        toast({ title: data.message || "Proposal not created", variant: "destructive" });
        return;
      }
      const data = await res.json();
      toast({ title: "Proposal created", description: "Its link is copied. Paste it to share it with the merchant." });
      navigator.clipboard.writeText(data.viewerUrl).catch(() => {});
      loadDealProposals(selectedDeal.id);
    } catch {
      toast({ title: "Proposal not created", description: "Check your connection, then try again.", variant: "destructive" });
    } finally {
      setGeneratingProposal(false);
    }
  };

  // A link opens its deal once. Saving or closing it, or opening another deal, must not bring it back.
  const openedFromLink = useRef<number | null>(null);
  useEffect(() => {
    if (dealIdParam == null) { openedFromLink.current = null; return; }
    if (!selectedRecord.data || openedFromLink.current === dealIdParam) return;
    const deal = selectedRecord.data;
    openedFromLink.current = dealIdParam;
    if (!detailOpen || selectedDeal?.id !== dealIdParam) {
      openDealDetail(deal);
      // #229 — Auto-scroll the kanban card into view
      setTimeout(() => {
        const el = document.querySelector<HTMLElement>(`[data-testid="card-deal-${dealIdParam}"]`);
        el?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
      }, 300);
    }
  }, [dealIdParam, selectedRecord.data]);
  useEffect(()=>{if(selectedRecord.isError || selectedRecord.invalid) {setDetailOpen(false);setSelectedDeal(null);}},
    [selectedRecord.isError,selectedRecord.invalid]);

  // The list already carries the contact's facts. A deal opened from a link may not be in the list, so its contact is read once.
  const needsContact = detailOpen && !!selectedDeal?.contactId && selectedDeal.contactName === undefined;
  const { data: linkedContact, isLoading: contactLoading } = useQuery<{ firstName?: string; lastName?: string; companyName?: string | null; email?: string | null; phone?: string | null; leadSource?: string | null; employeeCount?: number | null }>({
    queryKey: ["/api/contacts", selectedDeal?.contactId],
    enabled: needsContact,
  });
  const listed = selectedDeal as (DealRow & { contactLeadSource?: string | null; contactEmployeeCount?: number | string | null }) | null;
  const contactFacts = needsContact
    ? { name: [linkedContact?.firstName, linkedContact?.lastName].filter(Boolean).join(" ").trim(), company: linkedContact?.companyName?.trim() || null, email: recordedEmail(linkedContact?.email), phone: linkedContact?.phone || null, leadSource: linkedContact?.leadSource || null, employees: linkedContact?.employeeCount ?? null }
    : { name: listed?.contactName?.trim() || "", company: listed?.companyName?.trim() || null, email: recordedEmail(listed?.contactEmail), phone: listed?.contactPhone || null, leadSource: listed?.contactLeadSource || null, employees: listed?.contactEmployeeCount ?? null };

  // Everything the page shows comes from one list: the authorized rows, then the filters and the search on this screen.
  const criteria = dealFilterCriteria(filters);
  const query = searchText.trim().toLowerCase();
  const phoneDigits = /^[\d\s()+.-]+$/.test(query) ? query.replace(/\D/g, "") : "";
  const visibleDeals = useMemo(() => (deals ?? []).filter(deal => {
    if (!showArchived && deal.archivedAt) return false;
    if (!matchesDealFilters(deal, criteria, filters.match)) return false;
    if (sortMode === "past_golive") {
      if (!deal.expectedGoLiveDate || deal.boardingStatus === "live" || deal.boardingStatus === "approved") return false;
      if (new Date(deal.expectedGoLiveDate).getTime() >= Date.now()) return false;
    }
    if (!query) return true;
    const words = [deal.companyName, deal.linkedCompanyName, deal.contactName, deal.name, deal.contactEmail, dealSummary(deal).owner.name].filter(Boolean).join(" ").toLowerCase();
    return words.includes(query) || (phoneDigits.length >= 4 && (deal.contactPhone ?? "").replace(/\D/g, "").includes(phoneDigits));
  }), [deals, showArchived, filters, sortMode, query]);
  const narrowed = !!query || criteria.length > 0;

  const orderedDeals = useMemo(() => {
    if (savedSort) return visibleDeals;
    const rows = [...visibleDeals];
    if (sortMode === "urgency") {
      const score = (deal: DealRow) => (monthlyVolumeAmount(deal.totalVolume) ?? 0) / 10000
        + (deal.expectedGoLiveDate ? Math.max(0, 90 - Math.floor((new Date(deal.expectedGoLiveDate).getTime() - Date.now()) / 86400000)) : 0);
      rows.sort((a, b) => score(b) - score(a));
    } else if (sortMode === "volume_desc") {
      rows.sort((a, b) => (midSummaries[String(b.id)]?.totalVolume ?? -1) - (midSummaries[String(a.id)]?.totalVolume ?? -1));
    } else if (sortMode === "trending_down") {
      rows.sort((a, b) => (midSummaries[String(a.id)]?.trendPct ?? 0) - (midSummaries[String(b.id)]?.trendPct ?? 0));
    }
    return rows;
  }, [visibleDeals, savedSort, sortMode, midSummaries]);
  const dealsByStage = useMemo(() => {
    const groups = new Map<string, DealRow[]>();
    for (const deal of orderedDeals) groups.set(deal.stage, [...(groups.get(deal.stage) ?? []), deal]);
    return groups;
  }, [orderedDeals]);
  const getDealsByStage = (stage: string) => dealsByStage.get(stage) ?? [];
  // While later pages are still loading, the server's own count is the only complete one.
  const stageCount = (stage: string) => hasCompleteDealSnapshot || narrowed ? getDealsByStage(stage).length : dealsResult?.stageDistribution[stage] ?? 0;

  // Closed and parked stages are counted but held back until asked for; an exactly selected deal keeps its own stage visible.
  const stagePin = pipelineStageSelection(search, displayStages);
  const clearUrlSelection = (key: string) => { const params = new URLSearchParams(search); params.delete(key); const qs = params.toString(); navigatePipeline(`/dashboard/pipeline${qs ? `?${qs}` : ""}`); };
  // Registered cohort selector from the Reports "Active Pipeline" count: only the open sales stages, the counted population.
  const pipelineCohort = pipelineCohortState(search);
  const activeCohort = pipelineCohort.cohort === "active";
  const activeCohortCount = dealsResult ? OPEN_SALES_LEAD_STAGES.reduce((total, stage) => total + stageCount(stage), 0) : null;
  const onlyStages: readonly string[] | null = wonLast30Days ? ["Closed Won"] : activeCohort ? OPEN_SALES_LEAD_STAGES : null;
  const focusedStages = focusedBoardStages({
    onlyStages,
    stages: displayStages,
    showAll: showSecondaryStages,
    pinnedStage: stagePin.stage,
    selectedStage: selectedDeal?.stage ?? selectedRecord.data?.stage ?? null,
    countFor: stageCount,
  });
  // A search or filter must never report a match and leave its column closed.
  const opened = new Set(narrowed ? focusedStages.hidden.filter(entry => entry.count > 0).map(entry => entry.stage) : []);
  const boardStages = {
    total: focusedStages.total,
    hidden: focusedStages.hidden.filter(entry => !opened.has(entry.stage)),
    visible: displayStages.filter(stage => opened.has(stage) || focusedStages.visible.includes(stage))
      .filter(stage => !(hideEmptyStages || query || filters.missingRecord) || getDealsByStage(stage).length > 0),
  };
  const listStages = stagePin.stage ? [stagePin.stage] : onlyStages;
  const listRows = listStages ? orderedDeals.filter(deal => listStages.includes(deal.stage)) : orderedDeals;
  const listSortLocked = !!savedPipelineLayout.sorts.length || sortMode !== "default";
  const closedLast = (deal: DealRow) => Number(isMobile && listSort.column === "updated" && ["Closed Won", "Closed Lost", "Nurture / Not Now"].includes(deal.stage));
  const sortedListRows = listSortLocked ? listRows : [...listRows].sort((a, b) => {
    // The phone list has no column headings to sort by, so the deals still being worked come first.
    if (closedLast(a) !== closedLast(b)) return closedLast(a) - closedLast(b);
    const value = (deal: DealRow): string | number | null => {
      switch (listSort.column) {
        case "name": return dealNames(deal).title.toLowerCase();
        case "stage": return displayStages.indexOf(deal.stage);
        case "owner": return deal.owner ? dealSummary(deal).owner.name.toLowerCase() : null;
        case "volume": return monthlyVolumeAmount(deal.totalVolume);
        case "follow-up": return deal.nextFollowUp ? new Date(deal.nextFollowUp).getTime() : null;
        default: return deal.updatedAt ? new Date(deal.updatedAt).getTime() : null;
      }
    };
    const x = value(a), y = value(b);
    if (x === null || y === null) return x === y ? b.id - a.id : x === null ? 1 : -1; // unknown values last, whichever way it is sorted
    const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
    return (listSort.direction === "asc" ? order : -order) || b.id - a.id;
  });
  const wonMissing = (deals ?? []).filter(deal => !deal.archivedAt && wonDealGaps(deal).length > 0).length;
  const clearFilters = () => { setFilters(NO_DEAL_FILTERS); setSearchText(""); setRepEmailFilter(""); if (groupFilterContactId) setGroupFilterContactId(null); if (sortMode !== "default") setSortMode("default"); };
  const activeFilterCount = criteria.length + (groupFilterContactId ? 1 : 0) + (sortMode !== "default" ? 1 : 0) + (isMobile && repEmailFilter ? 1 : 0);

  const dealActions: DealActions = {
    open: openDealDetail,
    edit: setQuickEditDeal,
    move: moveDeal,
    archive: id => archiveDealMutation.mutate(id),
    restore: id => isManagerOrAdmin ? (trashing.current=false,trashReview.review("restore",[id])) : restoreDealMutation.mutate(id),
    trash: isManagerOrAdmin ? id => (trashing.current=true,trashReview.review("trash",[id])) : undefined,
  };
  const selecting = !listView && (selectingDeals || selectedDealIds.size > 0);
  const cardContext: DealCardContext = {
    selecting,
    selectedIds: selectedDealIds, toggleSelection: toggleDealSelection, actions: dealActions, retention: retentionStates as Record<string,string>,
    proposals: proposalsByDeal, proposalsFailed: proposalsFailedByDeal, proposalsRetrying: proposalsRetryingByDeal, retryProposals: id => void retryDealProposals(id),
    confirmationFailed: confirmationFailedMap,
  };
  const ownerNames = new Map<string, string>([
    ...(agentsList ?? []).filter(agent => agent.email).map(agent => [agent.email.toLowerCase(), `${agent.firstName} ${agent.lastName}`.trim()] as const),
    ...(deals ?? []).filter(deal => deal.owner && deal.ownerName).map(deal => [deal.owner!.trim().toLowerCase(), deal.ownerName!] as const),
  ]);
  const ownerFilterOptions = (ownerOptions.data ?? []).map(email => ({ value: email, label: ownerNames.get(email.toLowerCase()) || email }));
  const ownerChoices = [...new Set([...(agentsList ?? []).filter(agent => agent.status === "active" && agent.email).map(agent => agent.email.toLowerCase()), ...(draft.owner ? [draft.owner] : [])])]
    .map(email => ({ value: email, label: ownerNames.get(email) || email }));

  const scopeTotal = dealsResult?.total ?? null;
  // Open sales deals, the number Home gives. Won and lost deals are named beside it, never added to it.
  const isOpenDeal = (deal: DealRow) => !["Closed Won", "Closed Lost"].includes(deal.stage);
  const openCount = (scopeTotal ?? 0) - stageCount("Closed Won") - stageCount("Closed Lost");
  const openOnly = !listStages && !narrowed;
  const totals = dealVolumeTotals(listStages ? listRows : openOnly ? visibleDeals.filter(isOpenDeal) : visibleDeals);
  const notOpen = openOnly ? visibleDeals.filter(deal => !isOpenDeal(deal)).length : 0;
  const newDealButton = <Button onClick={() => { setCreateError(""); setCreateOpen(true); }} data-testid="button-new-deal" className="order-1 shrink-0 xl:order-none"><Plus className="h-4 w-4" aria-hidden="true" />New deal</Button>;
  const ownerFilter = isManagerOrAdmin && (ownerOptions.isError
    ? <Button variant="outline" onClick={() => void ownerOptions.refetch()}>Owners did not load. Try again</Button>
    : <Select value={repEmailFilter || "__all__"} onValueChange={value => { changeFilters({ unassigned: false }); setRepEmailFilter(value === "__all__" ? "" : value); }}>
        <SelectTrigger aria-label="Filter pipeline by representative" className={isMobile ? "" : "order-3 w-[150px] shrink-0 xl:order-none"} data-testid="select-pipeline-rep-filter"><SelectValue placeholder="All owners" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">All owners</SelectItem>
          {ownerFilterOptions.map(option => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>);
  const exportDeals = () => exportToCSV(listRows.map(deal => ({
    // Each column states its own fact, so a file never repeats an email or phone number as a name.
    contact: deal.contactName?.trim() || "", company: deal.linkedCompanyName || deal.companyName || "", deal: deal.name || "",
    stage: deal.stage, owner: deal.owner ? dealSummary(deal).owner.name : "", monthlyVolume: monthlyVolumeAmount(deal.totalVolume) ?? "",
    statedVolume: dealVolume({ totalVolume: null, statedVolumeBand: deal.statedVolumeBand }).kind === "stated" ? dealVolume({ totalVolume: null, statedVolumeBand: deal.statedVolumeBand }).text : "",
    nextStep: deal.nextAction || "", priorityScore: deal.priorityScore ?? "", estProfit: deal.estimatedGrossProfitMonthly || "",
    followUp: deal.nextFollowUp ? formatBusinessDateTime(deal.nextFollowUp) : "", createdAt: deal.createdAt ? formatBusinessDateTime(deal.createdAt) : "",
  })), "deals", [
    { key: "contact", label: "Contact" }, { key: "company", label: "Company" }, { key: "deal", label: "Deal" }, { key: "stage", label: "Stage" }, { key: "owner", label: "Owner" },
    { key: "monthlyVolume", label: "Monthly Volume" }, { key: "statedVolume", label: "Stated Volume" }, { key: "nextStep", label: "Next Step" },
    { key: "priorityScore", label: "Priority Score" }, { key: "estProfit", label: "Est. Profit" }, { key: "followUp", label: "Follow-up" }, { key: "createdAt", label: "Created At" },
  ]);
  const switchRow = (id: string, label: string, control: React.ReactNode) => <div className="flex min-h-11 items-center justify-between gap-3 text-sm sm:min-h-9"><Label htmlFor={id} className="font-normal">{label}</Label>{control}</div>;

  return (
    <CrmPage className="liberty-sales crm-domain-design show-tools">
      {archiveReview.dialog}{trashReview.dialog}
      <ConfirmDialog open={autoProgressOpen} testId="dialog-auto-progress" title="Move ready deals forward?" confirmLabel="Move ready deals"
        description="Each open deal moves one stage if its information shows it is ready: a reviewed statement, a recommendation, or an effective rate. You will see which deals moved."
        onClose={() => setAutoProgressOpen(false)} onConfirm={() => { setAutoProgressOpen(false); autoProgressMutation.mutate(); }} />
      <ConfirmDialog open={!!proposalToSend} testId="dialog-send-proposal" title="Send this proposal?" confirmLabel="Send proposal" busy={sendingProposal}
        description={`The merchant${proposalToSend?.merchantName ? `, ${proposalToSend.merchantName},` : ""} gets an email with a link to the proposal.`}
        onClose={() => setProposalToSend(null)} onConfirm={async () => {
          if (!proposalToSend) return;
          setSendingProposal(true);
          try { await apiRequest("POST", `/api/co-branded-proposals/${proposalToSend.id}/send`, {}); toast({ title: "Proposal sent" }); }
          catch (err) { toast({ title: "Proposal not sent", description: getApiErrorMessage(err, "Check your connection, then try again."), variant: "destructive" }); }
          finally { setSendingProposal(false); setProposalToSend(null); }
        }} />
      {(selectedRecord.isError || selectedRecord.invalid) && <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
        That deal cannot be opened. It may have been removed, or it may belong to someone else.
        {!selectedRecord.invalid && <Button size="sm" variant="outline" onClick={()=>void selectedRecord.refetch()}>Try again</Button>}
      </div>}
      <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap" data-testid="pipeline-toolbar">
        <PageTitle className="shrink-0 whitespace-nowrap text-xl font-semibold" data-testid="text-pipeline-title">
          Sales pipeline
          {scopeTotal !== null && <span className="ml-2 text-base font-normal text-muted-foreground" data-testid="text-pipeline-total-count">({narrowed || sortMode === "past_golive" ? `${visibleDeals.length} of ${scopeTotal}` : `${openCount} open`})</span>}
        </PageTitle>
        <span className="mr-auto"><Popover>
            <PopoverTrigger asChild><Button size="icon" variant="ghost" className="relative md:!h-8 md:!min-h-8 md:!w-8" aria-label="About this page" data-testid="button-pipeline-help"><Info className="h-4 w-4" aria-hidden="true" /></Button></PopoverTrigger>
            <PopoverContent align="start" className="w-[min(360px,calc(100vw-2rem))] space-y-2 text-sm">
              <p>Drag a deal to another stage, use its menu, or open it to change the stage, next step and volume.</p>
              <p>Volume is card sales in a typical month. "Stated volume" is the answer the merchant gave on the website; it is replaced when you record a monthly volume. Totals add recorded amounts only.</p>
              <ProductionScopeNote />
            </PopoverContent>
          </Popover></span>
        <span aria-hidden="true" className="order-2 h-0 basis-full xl:hidden" />
        <div className="relative order-3 min-w-0 flex-1 xl:order-none xl:max-w-[260px]">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input type="search" value={searchText} onChange={event => setSearchText(event.target.value)} className="pl-9" placeholder="Search deals" aria-label="Search deals by company, contact, email, phone or owner" data-testid="input-search-pipeline" />
        </div>
        {!isMobile && ownerFilter}
        {!isMobile && <div className="order-1 flex h-11 shrink-0 items-stretch overflow-hidden rounded-md border xl:order-none" role="group" aria-label="View" data-testid="toggle-view-mode">
          <Button variant={listView ? "ghost" : "secondary"} className="!h-full !min-h-0 rounded-none px-3" onClick={() => setViewMode("kanban")} aria-pressed={!listView} data-testid="button-view-kanban">Board</Button>
          <Button variant={listView ? "secondary" : "ghost"} className="!h-full !min-h-0 rounded-none px-3" onClick={() => setViewMode("list")} aria-pressed={listView} data-testid="button-view-list">List</Button>
        </div>}
        <div className="order-3 flex shrink-0 gap-2 xl:order-none">
          <FiltersButton activeCount={activeFilterCount} onClear={clearFilters} compact={isMobile}>
            <SelectField label="Show deals that match" value={filters.match} onChange={value => changeFilters({ match: value === "any" ? "any" : "all" })} testId="select-pipeline-match"
              options={[{ value: "all", label: "All of these filters" }, { value: "any", label: "Any of these filters" }]} />
            <div>
              {switchRow("filter-unassigned", "No owner", <Switch id="filter-unassigned" checked={filters.unassigned} onCheckedChange={unassigned => changeFilters({ unassigned })} aria-label="Show unassigned deals only" data-testid="switch-unassigned-only" />)}
              {switchRow("filter-no-follow-up", "No follow-up date", <Switch id="filter-no-follow-up" checked={filters.noFollowUp} onCheckedChange={noFollowUp => changeFilters({ noFollowUp })} data-testid="chip-no-followup" />)}
              {switchRow("filter-won-missing", "Won, missing an owner or company", <Switch id="filter-won-missing" checked={filters.missingRecord} onCheckedChange={missingRecord => changeFilters({ missingRecord })} data-testid="switch-won-missing" />)}
            </div>
            <SelectField label="Monthly volume" value={filters.volume === "all" ? "" : filters.volume} onChange={value => changeFilters({ volume: value === "recorded" || value === "missing" ? value : "all" })}
              empty="Any" options={[{ value: "recorded", label: "Recorded" }, { value: "missing", label: "Not recorded" }]} testId="select-pipeline-volume-filter" />
            <SelectField label="Industry" ariaLabel="Filter pipeline by industry" value={industryName(filters.vertical)} onChange={vertical => changeFilters({ vertical })} empty="All industries" options={asOptions(VERTICALS)} testId="select-pipeline-vertical-filter" />
            <SelectField label="Offer path" ariaLabel="Filter pipeline by offer path" value={filters.offerPath} onChange={offerPath => changeFilters({ offerPath })} empty="All offer paths" options={asOptions(OFFER_PATHS)} testId="select-pipeline-offerpath-filter" />
            <div className="space-y-4 border-t pt-4">
              <p className="text-xs text-muted-foreground">These always apply, whichever match you chose above.</p>
              {isMobile && ownerFilter && <div className="space-y-1.5"><p className="text-sm font-medium">Owner</p>{ownerFilter}</div>}
              <SelectField label="Order and processing activity" ariaLabel="Sort pipeline deals" value={sortMode === "default" ? "" : sortMode} onChange={value => setSortMode((value || "default") as SortMode)} empty="Default order" options={SORTS} testId="select-pipeline-sort" />
              {(sortMode === "trending_down" || sortMode === "no_activity") && <p className="text-xs text-muted-foreground">Only merchants with 30 full days of processing data are included. A merchant with gaps in that data is left out.</p>}
              <div className="space-y-1.5"><p className="text-sm font-medium">Account group</p>
                {groupPickerOpen ? <div className="space-y-2 rounded-md border p-2">
                  <AuthorizedContactPicker parentOnly label="account groups" value={null} testId="pipeline-group" onSelect={choice => { setGroupFilterContactId(choice?.id ?? null); setGroupPickerOpen(false); }} />
                  <Button type="button" size="sm" variant="outline" onClick={() => { setGroupFilterContactId(null); setGroupPickerOpen(false); }} data-testid="group-filter-all">All groups</Button>
                </div> : <Button type="button" variant="outline" className="w-full justify-start" onClick={() => setGroupPickerOpen(true)} data-testid="select-pipeline-group-filter">{groupFilterContactId ? "One account group chosen. Change" : "All groups"}</Button>}
              </div>
            </div>
          </FiltersButton>
          <Popover open={moreOpen} onOpenChange={setMoreOpen}>
            <PopoverTrigger asChild><Button variant="outline" className={isMobile ? "shrink-0 px-3" : "shrink-0"} aria-label="More pipeline actions" data-testid="button-pipeline-more"><MoreHorizontal className="h-4 w-4" aria-hidden="true" />{!isMobile && "More"}</Button></PopoverTrigger>
            <PopoverContent align="end" className="max-h-[70dvh] w-[min(320px,calc(100vw-2rem))] space-y-1 overflow-y-auto p-2" data-testid="pipeline-more">
              {!listView && <Button variant="ghost" className="w-full justify-start" onClick={() => { setSelectingDeals(true); setMoreOpen(false); }} data-testid="button-select-deals"><CheckSquare className="h-4 w-4" aria-hidden="true" />Select deals</Button>}
              <Button variant="ghost" className="w-full justify-start" disabled={!hasCompleteDealSnapshot || !listRows.length} onClick={exportDeals} data-testid="button-export-deals"><Download className="h-4 w-4" aria-hidden="true" />Export {plural(listRows.length, "deal")}</Button>
              {isManagerOrAdmin && <Button variant="ghost" className="w-full justify-start" onClick={() => setAutoProgressOpen(true)} disabled={autoProgressMutation.isPending} data-testid="button-ai-auto-progress">
                {autoProgressMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Sparkles className="h-4 w-4" aria-hidden="true" />}Move ready deals forward</Button>}
              {isManagerOrAdmin && <Button variant="ghost" className="w-full justify-start" onClick={() => setConfigOpen(true)} data-testid="button-configure-stages"><Settings className="h-4 w-4" aria-hidden="true" />Stage names</Button>}
              {isManagerOrAdmin && <div className="px-1 py-1"><RecordChangeActions kind="deal" ids={[]} allowFilterSelection /></div>}
              <div className="border-t px-3 pt-1">
                <div data-testid="toggle-show-archived-deals">{switchRow("show-archived-deals", "Include archive and Trash", <Switch id="show-archived-deals" checked={showArchived} onCheckedChange={setShowArchived} aria-label="Include archived opportunities and Trash" data-testid="switch-show-archived-deals" />)}</div>
                <div data-testid="toggle-hide-empty-stages">{switchRow("hide-empty-stages", "Hide empty stages", <Switch id="hide-empty-stages" checked={hideEmptyStages} onCheckedChange={setHideEmptyStages} aria-label="Hide empty stages" data-testid="switch-hide-empty-stages" />)}</div>
              </div>
            </PopoverContent>
          </Popover>
        </div>
        {newDealButton}
      </div>

      <div className="!mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground" data-testid="pipeline-summary-line">
        <SavedFilterBar
          compact
          entityType="deal"
          currentFilters={{showArchived:String(showArchived),verticalFilter:filters.vertical,offerPathFilter:filters.offerPath,repEmailFilter,hideEmptyStages,showUnassignedOnly:filters.unassigned,viewMode,
            match:filters.match,noFollowUpOnly:filters.noFollowUp,missingRecordOnly:filters.missingRecord,volumeFilter:filters.volume}}
          onApplyFilter={(saved) => {
            setSelectedDealIds(new Set());setShowArchived(saved.showArchived==="true");setSearchText("");
            setRepEmailFilter(user?.role==="agent"||saved.showUnassignedOnly===true?"":String(saved.repEmailFilter??""));
            setHideEmptyStages(saved.hideEmptyStages===true);
            // A view saved before a filter existed opens with that filter off.
            setFilters({match:saved.match==="any"?"any":"all",vertical:String(saved.verticalFilter??""),offerPath:String(saved.offerPathFilter??""),unassigned:saved.showUnassignedOnly===true,
              noFollowUp:saved.noFollowUpOnly===true,missingRecord:saved.missingRecordOnly===true,volume:saved.volumeFilter==="recorded"||saved.volumeFilter==="missing"?saved.volumeFilter:"all"});
            setViewMode(saved.viewMode==="list"?"list":"kanban");
          }}
        />
        {dealsResult && (hasCompleteDealSnapshot
          ? <Popover open={countsOpen} onOpenChange={setCountsOpen}>
            <PopoverTrigger asChild><button type="button" className="relative inline-flex items-center gap-1 rounded text-foreground after:absolute after:-inset-2 hover:underline" title="Stage counts, upcoming dates and new deals by owner" data-testid="button-stage-counts">
              <span data-testid="text-pipeline-volume-total">{openOnly ? totals.label.replace(/ deal/, " open deal") : totals.label}{totals.total !== null && `, ${compactMoney(totals.total)} a month`}{listView && notOpen > 0 && `. ${notOpen} closed`}</span><ChevronDown className="h-3 w-3" aria-hidden="true" /></button></PopoverTrigger>
            <PopoverContent align="start" className="max-h-[60dvh] w-[min(360px,calc(100vw-2rem))] space-y-3 overflow-y-auto text-sm">
              <dl data-testid="pipeline-stage-summary">
                {displayStages.map(stage => <div key={stage} className="flex items-center gap-2 py-0.5">
                  <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STAGE_COLORS[stage] || "bg-gray-500"}`} />
                  <dt className="min-w-0 flex-1 truncate">{stage}</dt>
                  <dd className="tabular-nums">{dealsResult ? stageCount(stage) : "—"}{hasCompleteDealSnapshot && dealVolumeTotals(getDealsByStage(stage)).total !== null && <span className="ml-2 text-muted-foreground">{compactMoney(dealVolumeTotals(getDealsByStage(stage)).total)} from {dealVolumeTotals(getDealsByStage(stage)).withVolume}</span>}</dd>
                </div>)}
              </dl>
              {hasCompleteDealSnapshot && (() => {
                const now = Date.now(), day = 86_400_000;
                const within = (value: Date | string | null | undefined, days: number) => { const at = value ? new Date(value).getTime() : NaN; return at >= now && at <= now + days * day; };
                const goingLive = visibleDeals.filter(deal => !deal.archivedAt && !["Closed Won", "Closed Lost"].includes(deal.stage) && within(deal.expectedGoLiveDate, 30)).length;
                const due = visibleDeals.filter(deal => !deal.archivedAt && within(deal.nextFollowUp, 7)).length;
                const perOwner = new Map<string, number>();
                for (const deal of visibleDeals) if (deal.createdAt && new Date(deal.createdAt).getTime() >= now - repPeriod * day) { const name = dealSummary(deal).owner.name; perOwner.set(name, (perOwner.get(name) ?? 0) + 1); }
                return <>
                  <dl className="border-t pt-2">
                    <div className="flex justify-between py-0.5" data-testid="badge-follow-ups-due"><dt>Follow-ups due in the next 7 days</dt><dd className="tabular-nums">{due}</dd></div>
                    <div className="flex justify-between py-0.5" data-testid="badge-go-live-soon"><dt>Expected to go live in 30 days</dt><dd className="tabular-nums">{goingLive}</dd></div>
                    {pipelineMetrics && <div className="flex justify-between py-0.5" data-testid="badge-won-this-month"><dt>Won in the last 30 days, all owners</dt><dd className="tabular-nums">{pipelineMetrics.sales.wonLast30Days}</dd></div>}
                  </dl>
                  <div className="border-t pt-2" data-testid="pipeline-rep-summary">
                    <div className="mb-1 flex items-center gap-1"><span className="mr-auto font-medium">New deals by owner</span>
                      {([30, 60, 90] as const).map(days => <Button key={days} size="sm" variant={repPeriod === days ? "secondary" : "ghost"} aria-pressed={repPeriod === days} aria-label={`Last ${days} days`} onClick={() => setRepPeriod(days)} data-testid={`rep-period-${days}d`}>{days}d</Button>)}
                    </div>
                    {perOwner.size === 0 ? <p className="text-muted-foreground">No deals were created in the last {repPeriod} days.</p>
                      : <dl>{[...perOwner].sort((a, b) => b[1] - a[1]).map(([name, count]) => <div key={name} className="flex justify-between gap-2 py-0.5"><dt className="min-w-0 truncate">{name}</dt><dd className="tabular-nums">{count}</dd></div>)}</dl>}
                  </div>
                </>;
              })()}
            </PopoverContent>
          </Popover>
          : isFetchNextPageError
            ? <span role="alert">Showing {deals?.length} of {dealsResult.total} deals. <button type="button" className="font-medium text-foreground underline" onClick={() => void fetchNextPage()}>Load the rest</button></span>
            : <span role="status">Loading {deals?.length} of {dealsResult.total} deals</span>)}
        {!listView && !stagePin.stage && !onlyStages && boardStages.hidden.length > 0 && (
          <span className="flex flex-wrap items-center gap-x-2" data-testid="pipeline-secondary-stages">
            <span>{boardStages.hidden.some(entry => entry.count > 0) ? "Not shown:" : `${plural(boardStages.hidden.length, "empty stage")} not shown.`}</span>
            {boardStages.hidden.filter(entry => entry.count > 0).map((entry) => (
              <span key={entry.stage} data-testid={`pipeline-hidden-stage-${entry.stage.replace(/\s+/g, "-").toLowerCase()}`}>{entry.stage} <span className="font-medium tabular-nums text-foreground">{entry.count}</span></span>
            ))}
            <button type="button" className="relative rounded font-medium text-foreground underline underline-offset-2 after:absolute after:-inset-2" aria-label={`Show all ${boardStages.total} stages`} onClick={() => setShowSecondaryStages(true)} data-testid="button-show-all-stages">Show all {boardStages.total}</button>
          </span>
        )}
        {!listView && !stagePin.stage && !onlyStages && showSecondaryStages && (
          <span data-testid="pipeline-all-stages-note">Showing all {boardStages.total} stages. <button type="button" className="relative rounded font-medium text-foreground underline underline-offset-2 after:absolute after:-inset-2" onClick={() => setShowSecondaryStages(false)} data-testid="button-focus-active-stages">Focus on active stages</button></span>
        )}
        {wonMissing > 0 && !filters.missingRecord && (
          <button type="button" className="relative inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-medium text-amber-900 !min-h-0 after:absolute after:-inset-y-2.5 after:inset-x-0 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
            onClick={() => changeFilters({ ...NO_DEAL_FILTERS, missingRecord: true })} data-testid="button-won-missing">
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />{wonMissing} won missing owner or company
          </button>
        )}
      </div>

      {(wonLast30Days || createdLast7Days || activeCohort || pipelineCohort.issues.length > 0 || stagePin.stage || stagePin.issues.length > 0) && <div className="!mt-2 flex flex-wrap items-center gap-2 text-sm">
        {wonLast30Days && <Button size="sm" variant="secondary" onClick={()=>clearUrlSelection("won")} aria-label="Won in last 30 days. Clear this filter.">Won in last 30 days<X className="h-3 w-3" aria-hidden="true"/></Button>}
        {createdLast7Days && (
          <Button type="button" size="sm" variant="secondary" onClick={()=>clearUrlSelection("created")} data-testid="pipeline-created-cohort" aria-label="Showing sales deals created in the last 7 days. Clear this filter.">
            Created in last 7 days<X className="h-3 w-3" aria-hidden="true"/>
          </Button>
        )}
        {(activeCohort || pipelineCohort.issues.length > 0) && (
          <div className="flex flex-wrap items-center gap-2" role="status" data-testid="pipeline-active-cohort">
            <span data-testid="text-pipeline-active-cohort">
              {activeCohort ? `Open pipeline: ${activeCohortCount ?? "—"} deals in open stages, the same stages Reports counts. Closed and parked deals are not shown.` : pipelineCohort.issues[0].reason}
            </span>
            {activeCohort && <Button type="button" size="sm" variant="outline" onClick={()=>clearUrlSelection("cohort")} data-testid="button-clear-active-cohort">Show the full board</Button>}
          </div>
        )}
        {(stagePin.stage || stagePin.issues.length > 0) && (
          <div className="flex flex-wrap items-center gap-2" role="status" data-testid="pipeline-stage-pin">
            <span data-testid="text-pipeline-stage-pin">
              {stagePin.stage ? `Showing only ${stagePin.stage}: ${plural(getDealsByStage(stagePin.stage).length, "deal")}.` : stagePin.issues[0].reason.replace("Showing .", "Showing the focused board.")}
            </span>
            {stagePin.stage && <Button type="button" size="sm" variant="outline" onClick={()=>clearUrlSelection("stage")} data-testid="button-clear-stage-pin">Show all stages</Button>}
          </div>
        )}
      </div>}
      {agentsError&&<CrmDataState state="unavailable" message="The team list did not load, so owner names and owner changes may be missing." onRetry={()=>void refetchAgents()}/>}

      {selecting && selectedDealIds.size === 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-md border bg-card p-2 text-sm shadow-xs" role="status" data-testid="pipeline-selecting">
          <span className="mr-auto pl-1">Tick the deals you want to change.</span>
          <Button variant="ghost" size="sm" onClick={() => setSelectingDeals(false)} data-testid="button-stop-selecting">Done</Button>
        </div>
      )}
      {selectedDealIds.size > 0 && (
        <div className="sticky top-0 z-20 flex flex-wrap items-center gap-3 rounded-md border bg-card p-2 shadow-xs" data-testid="pipeline-bulk-bar">
          {!isManagerOrAdmin && <p className="text-sm text-muted-foreground">
            Only a manager can move several deals at once. Open a deal to change its stage.
          </p>}
          <span className="text-sm text-muted-foreground" data-testid="text-selected-count">
            {plural(selectedDealIds.size, "deal")} selected
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="button-bulk-actions">
                Actions
                <ChevronDown className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              <DropdownMenuSub>
                <DropdownMenuSubTrigger className="focus:text-accent-foreground data-[state=open]:text-accent-foreground" disabled={!isManagerOrAdmin || hasUncertainStageSelection}
                  title={!isManagerOrAdmin ? "Only a manager can move several deals at once." : undefined}
                  data-testid="button-bulk-move-stage">
                  Move to stage
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {SALES_STAGES.map((stage) => (
                    <DropdownMenuItem
                      key={stage}
                      disabled={hasUncertainStageSelection || bulkStageMutation.isPending}
                      data-testid={`button-bulk-stage-${stage.replace(/\s+/g, "-").toLowerCase()}`}
                      onClick={() => bulkStageMutation.mutate({ dealIds: Array.from(selectedDealIds), stage })}
                    >
                      {stage}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              {/* #574 — Bulk assign to agent */}
              {isManagerOrAdmin && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger className="focus:text-accent-foreground data-[state=open]:text-accent-foreground" data-testid="button-bulk-assign-agent">
                    Assign to a rep
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {(agentsList || []).filter(a => a.status === "active").map(agent => (
                      <DropdownMenuItem
                        key={agent.id}
                        data-testid={`button-bulk-assign-${agent.id}`}
                        onClick={async () => {
                           if (!agent.email) {
                             toast({ title: "This rep cannot own deals yet", description: "Their team record has no email address. Add one on the Team page first.", variant: "destructive" });
                             return;
                           }
                          const chosen=(deals??[]).filter(r=>selectedDealIds.has(r.id));
                          if(chosen.length!==selectedDealIds.size||chosen.length>500||chosen.some(r=>r.archivedAt)){
                            toast({title:"These deals cannot be reassigned together",description:"Choose up to 500 deals that are not archived, then try again.",variant:"destructive"});return;
                          }
                          if(!window.confirm("Assign "+plural(chosen.length,"deal")+" to "+agent.firstName+" "+agent.lastName+"? Existing deal shares end when ownership changes. Contact and task owners stay the same."))return;
                          try{
                            const items=chosen.map(r=>({id:r.id,owner:r.owner??null,updatedAt:r.updatedAt?new Date(r.updatedAt).toISOString():null}));
                            const result=await(await apiRequest("POST","/api/records/deal-owners",{commandId:crypto.randomUUID(),expectedActorId:user?.id,expectedAccountVersion:user?.accountVersion,owner:agent.email,items})).json();
                            setSelectedDealIds(new Set());
                            toast({title:plural(result.changed,"deal")+" reassigned",description:result.unchanged?result.unchanged+" already belonged to them":undefined});
                          }catch(error){toast({title:"Owner not changed",description:getApiErrorMessage(error,"Check the owners on the board, then try again."),variant:"destructive"});}
                          finally{await queryClient.invalidateQueries({predicate:q=>/^\/api\/(deals|home|collaborations|pipeline-owner-options|search)/.test(String(q.queryKey[0]))})}
                        }}
                      >
                        {agent.firstName} {agent.lastName}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {!isManagerOrAdmin && <DropdownMenuItem
                data-testid="button-bulk-archive"
                onClick={() => {bulkArchiveMutation.mutate(Array.from(selectedDealIds))}}
              >
                <Archive className="w-4 h-4 mr-2" />
                Archive
              </DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          <RecordChangeActions kind="deal" ids={Array.from(selectedDealIds)} onChanged={()=>setSelectedDealIds(new Set())}/>
          {isManagerOrAdmin && <RecoveryActions kind="deal" ids={Array.from(selectedDealIds)}
            onChanged={n=>{setSelectedDealIds(new Set());toast({title:plural(n,"deal")+" updated"});}}/>}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => { setSelectedDealIds(new Set()); setSelectingDeals(false); }}
            data-testid="button-clear-selection"
          >
            Clear selection
          </Button>
          {hasUncertainStageSelection && <span className="basis-full text-xs text-amber-800 dark:text-amber-300" role="status">
            Some selected deals may already have moved. Check their current stages before moving them again.
          </span>}
        </div>
      )}

      {bulkStageResults && bulkStageResults.length > 0 && (
        <Card className="border-amber-300" data-testid="pipeline-bulk-stage-results">
          <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
            <div>
              <CardTitle className="text-sm">Results of your move</CardTitle>
              <p className="mt-1 text-xs text-muted-foreground">
                Deals that moved are no longer selected. The others are still selected.
              </p>
            </div>
            {bulkUnresolvedIds.size === 0 && <Button size="sm" variant="ghost" onClick={() => setBulkStageResults(null)} data-testid="button-dismiss-bulk-results">Dismiss</Button>}
            {bulkUnresolvedIds.size > 0 && (
              <Button size="sm" variant="outline" disabled={firstPageLoading || isFetchingNextPage}
                onClick={() => void reconcileUnresolvedBulkMoves()} data-testid="button-reconcile-bulk-stage">
                {firstPageLoading || isFetchingNextPage ? "Checking" : "Check current stages"}
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2">
            {bulkStageResults.map(row => (
              <div key={row.id} className="flex flex-wrap items-start justify-between gap-2 border-t pt-2 text-xs" data-testid={`bulk-stage-result-${row.id}`}>
                <div>
                  <span className="font-semibold">{(()=>{const found=deals?.find(deal=>deal.id===row.id);return found?dealNames(found).title:"Deal no longer in this list"})()}</span>
                  <Badge variant={row.outcome === "confirmed" ? "secondary" : row.outcome === "blocked" ? "outline" : "destructive"} className="ml-2">
                    {OUTCOME_LABELS[row.outcome]}
                  </Badge>
                  {row.currentStage && <span className="ml-2 text-muted-foreground">Current stage: {row.currentStage}</span>}
                  {row.reason && <p className="mt-1 text-muted-foreground">{bulkStageReason(row.reason)}</p>}
                </div>
                {bulkUnresolvedIds.has(row.id) && <span className="text-amber-800 dark:text-amber-300">Check its stage before moving it again</span>}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <NewRequestsLane variant="pipeline"/>

      {dealsError ? (
        <DashboardErrorState title="Pipeline unavailable" message="Your deals could not be loaded. Nothing has changed. Check your connection, then try again." onRetry={() => void refetchDeals()} />
      ) : firstPageLoading ? (
        <div className="!mt-2 flex gap-3 overflow-hidden" role="status" aria-label="Loading deals">
          {Array.from({ length: isMobile ? 1 : 5 }).map((_, column) => (
            <div key={column} className="w-full shrink-0 space-y-2 md:w-[272px]">
              <Skeleton className="h-11 w-full" />
              {Array.from({ length: 3 }).map((_, card) => <Skeleton key={card} className="h-32 w-full" />)}
            </div>
          ))}
        </div>
      ) : listView ? (
        <div className="!mt-2" data-testid="pipeline-list-view">
          {sortedListRows.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm" data-testid="pipeline-list-empty">
              <p>{narrowed || repEmailFilter || listStages ? "No deals match what you chose." : "There are no deals yet. Create one, or wait for a website request to be made into a deal."}</p>
              {(narrowed || repEmailFilter) && <Button className="mt-3" variant="outline" onClick={clearFilters}>Clear search and filters</Button>}
            </div>
          ) : (
            <SavedDealsTable caption="Deals in this view" rows={sortedListRows} density="standard" pinIdentity
              className="xl:[&>.crm-table-scroll-cue]:!hidden max-md:!max-h-none max-md:!overflow-visible max-md:!border-0 max-md:[&>div]:!p-0" testId="pipeline-deals" onRowClick={openDealDetail}
              sortedColumn={listSortLocked ? undefined : listSort.column} sortDirection={listSort.direction}
              onSortChange={listSortLocked ? undefined : (column, direction) => setListSort({ column, direction })}
              columns={[
                {id:"name",label:"Deal",sortable:!listSortLocked,render:deal=>{const {title,subtitle}=dealNames(deal);return <div className="w-[220px]"><button className="block !min-h-0 max-w-full truncate text-left font-medium leading-5 underline-offset-4 hover:underline"
                  title={title} data-testid={`list-row-deal-${deal.id}`} onClick={()=>openDealDetail(deal)}>{title}</button>
                  <span className="block truncate text-xs leading-4 text-muted-foreground" title={subtitle??undefined}>{deal.archivedAt?`${retentionLabel(retentionStates[deal.id])}${subtitle?`. ${subtitle}`:""}`:subtitle}</span></div>}},
                {id:"stage",label:"Stage",sortable:!listSortLocked,render:deal=><span className="inline-flex max-w-[170px] items-center gap-1.5 whitespace-nowrap"><span aria-hidden="true" className={`inline-block h-2 w-2 shrink-0 rounded-full ${STAGE_COLORS[deal.stage] || "bg-slate-400"}`}/>{deal.stage}</span>},
                {id:"owner",label:"Owner",sortable:!listSortLocked,render:deal=><span className={`block max-w-[140px] truncate ${deal.owner?"":"text-muted-foreground"}`} title={deal.owner??undefined}>{dealSummary(deal).owner.name}</span>},
                {id:"volume",label:"Volume",sortable:!listSortLocked,render:deal=>{const volume=dealVolume(deal);return <span className={`block whitespace-nowrap leading-5 ${volume.kind==="none"?"text-muted-foreground":"tabular-nums"}`}>{volume.text}{volume.kind==="stated"&&<span className="block text-xs leading-4 text-muted-foreground">Stated volume</span>}</span>}},
                {id:"follow-up",label:"Next step",sortable:!listSortLocked,render:deal=>{const {next}=dealSummary(deal);return next.state==="closed"?<span className="text-muted-foreground" title="Closed deals have no next step">—</span>:<NextStepText next={next} dealId={deal.id} className="w-[180px] text-sm leading-5"/>}},
                {id:"updated",label:"Updated",sortable:!listSortLocked,render:deal=><span className="whitespace-nowrap" title={deal.updatedAt?formatBusinessDateTime(deal.updatedAt):undefined}>{deal.updatedAt?formatBusinessDate(deal.updatedAt):"Not recorded"}</span>},
                {id:"actions",label:"Actions",render:deal=><DealActionsMenu deal={deal} actions={dealActions} trashTestId={`list-trash-deal-${deal.id}`}/>},
              ]}
              mobileCard={deal=>{const {title,subtitle}=dealNames(deal),summary=dealSummary(deal);return <div className="crm-pipeline-mobile-record cursor-pointer rounded-lg border bg-card p-3" onClick={()=>openDealDetail(deal)}>
                <div className="flex items-start gap-2">
                  <button className="crm-record-name min-h-11 min-w-0 flex-1 text-left" onClick={event=>{event.stopPropagation();openDealDetail(deal)}} data-testid={`mobile-open-deal-${deal.id}`}>
                    <span className="block break-words font-semibold">{title}</span>{subtitle&&<span className="block truncate text-xs font-normal text-muted-foreground">{subtitle}</span>}</button>
                  <DealActionsMenu deal={deal} actions={dealActions} trashTestId={`mobile-trash-deal-${deal.id}`}/>
                </div>
                <dl className="mt-1 space-y-1 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="sr-only">Stage</dt><dd className="flex min-w-0 items-baseline gap-2"><span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${STAGE_COLORS[deal.stage] || "bg-slate-400"}`}/>{deal.stage}</dd>
                    <dt className="sr-only">Owner</dt><dd className={`min-w-0 truncate ${summary.warning===NO_OWNER?NO_OWNER_TONE:"text-muted-foreground"}`}>{summary.owner.state==="none"?NO_OWNER:summary.owner.name}</dd>
                  </div>
                  {summary.volume.kind!=="none"&&<div className="flex gap-2"><dt className="text-muted-foreground">{summary.volume.label}</dt><dd className="tabular-nums">{summary.volume.text}</dd></div>}
                  {summary.next.state!=="closed"&&<div><dt className="sr-only">Next step</dt><dd className="min-w-0"><NextStepText next={summary.next} dealId={deal.id}/></dd></div>}
                </dl>
                {(deal.archivedAt||(summary.warning&&summary.warning!==NO_OWNER))&&<p className="mt-2 text-xs font-medium text-amber-800 dark:text-amber-300">{deal.archivedAt?retentionLabel(retentionStates[deal.id]):summary.warning}</p>}
              </div>}}
            />
          )}
        </div>
      ) : (
      <DndContext accessibility={{ announcements: dragAnnouncements }} sensors={sensors} collisionDetection={closestCorners} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <ScrollArea className="!mt-2 w-full" data-testid="pipeline-board">
          {boardStages.visible.length === 0 ? (
            <div className="rounded-md border border-dashed p-6 text-center text-sm">
              <p>No deals match what you chose.</p>
              <Button className="mt-3" variant="outline" onClick={() => { clearFilters(); setHideEmptyStages(false); }}>Clear search and filters</Button>
            </div>
          ) : <div className="flex gap-3 pb-4">
            {boardStages.visible.map((stage) => (
              <DealColumn key={stage} stage={stage} colorClass={STAGE_COLORS[stage] || "bg-gray-500"} deals={getDealsByStage(stage)} context={cardContext} filtered={narrowed || !!repEmailFilter}
                onAddDeal={stage === "New Lead" ? () => { setCreateError(""); setCreateOpen(true); } : undefined} />
            ))}
          </div>}
          <ScrollBar orientation="horizontal" />
        </ScrollArea>
        <DragOverlay>
          {activeDeal && <div className="w-[272px] cursor-grabbing rounded-md border bg-card p-3 text-sm font-semibold shadow-lg">{dealNames(activeDeal).title}</div>}
        </DragOverlay>
      </DndContext>
      )}

      <DealQuickEditSheet deal={quickEditDeal} open={quickEditDeal !== null} onClose={() => setQuickEditDeal(null)} />

      <RecordEditDrawer open={createOpen} onOpenChange={setCreateOpen} title="New deal" description="The deal starts in New Lead. Change the stage after it is created." testId="dialog-create-deal"
        dirty={JSON.stringify(newDeal) !== JSON.stringify(EMPTY_NEW_DEAL)} saving={createDealMutation.isPending} savingLabel="Creating" onSubmit={handleCreateDeal} submitLabel="Create deal"
        submitTestId="button-submit-deal" cancelTestId="button-cancel-create">
        {createError && <p role="alert" className="rounded-md border border-destructive/50 p-3 text-sm">{createError}</p>}
            <div className="space-y-1.5">
              <Label>Contact</Label>
              <AuthorizedContactPicker value={newDeal.contactId?newDealContactChoice:null} testId="new-deal-contact"
                onSelect={choice=>{setNewDealContactChoice(choice);setNewDeal(current=>({...current,contactId:choice?String(choice.id):""}));}}/>
            </div>
            <div className="space-y-1.5"><p className="text-sm font-medium">Company</p>
              {user?.role==="agent"
                ? <p className="text-sm text-muted-foreground">You can link a company once the deal is created.</p>
                : <DealCompanyPicker value={newDeal.company} onChange={company=>setNewDeal(current=>({...current,company}))} testId="new-deal-company"/>}</div>
            <MonthlyVolumeField value={newDeal.totalVolume} onChange={totalVolume=>setNewDeal(current=>({...current,totalVolume}))} testId="input-new-deal-volume"/>
            <div className="space-y-1.5"><Label htmlFor="new-deal-next-step">Next step</Label>
              <Input id="new-deal-next-step" value={newDeal.nextAction} onChange={event=>setNewDeal(current=>({...current,nextAction:event.target.value}))} placeholder="Call to ask for a processing statement" data-testid="input-new-deal-next-step"/></div>
            <div className="grid gap-4 sm:grid-cols-2">
              <SelectField label="Offer path" value={newDeal.offerPath} onChange={offerPath=>setNewDeal(current=>({...current,offerPath}))} empty="Not chosen" options={asOptions(OFFER_PATHS)} testId="select-offer-path"/>
              <SelectField label="Industry" value={newDeal.vertical} onChange={vertical=>setNewDeal(current=>({...current,vertical}))} empty="Not chosen" options={asOptions(VERTICALS)} testId="select-deal-vertical"/>
            </div>
            <div className="space-y-1.5"><Label htmlFor="new-deal-notes">Notes</Label>
              <Textarea id="new-deal-notes" value={newDeal.notes} onChange={event=>setNewDeal(current=>({...current,notes:event.target.value}))} data-testid="input-notes"/></div>
      </RecordEditDrawer>

      <Sheet open={detailOpen} onOpenChange={open => { if (open || (!saving && mayDiscard(dealDirty))) { setDetailOpen(open); setSharingDealId(null); } }}>
        <SheetContent style={isMobile ? { width: "100vw", maxWidth: "none", height: "100dvh", maxHeight: "none" } : { width: "min(760px, 100vw)", maxWidth: "none" }} className="flex flex-col gap-0 overflow-hidden p-0" onEscapeKeyDown={keepDialogForPicker} data-testid="dialog-deal-detail">
          <SheetHeader className="shrink-0 border-b px-5 py-3 pr-16 text-left">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <div className="min-w-0 flex-1 basis-60">
                <p className="text-xs text-muted-foreground">Deal details</p>
                <SheetTitle className="break-words text-lg leading-6">{selectedDeal ? dealNames(selectedDeal).title : "Deal"}</SheetTitle>
                <SheetDescription className="sr-only">Next step, contact and volume come first. Changes are saved when you choose Save changes.</SheetDescription>
              </div>
              {selectedDeal && !closeReasonOpen && <Button variant="outline" aria-expanded={sharingDealId === selectedDeal.id} onClick={() => setSharingDealId(sharingDealId === selectedDeal.id ? null : selectedDeal.id)} data-testid="share-record">{sharingDealId === selectedDeal.id ? "Back to deal" : "Share deal"}</Button>}
            </div>
          </SheetHeader>
          {selectedDeal && closeReasonOpen && (
            <section className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4" aria-labelledby="close-reason-title" data-testid="dialog-close-reason">
              <h3 id="close-reason-title" className="text-base font-semibold">{draft.stage === "Closed Won" ? "Mark as won" : "Mark as lost"}</h3>
              {draft.stage === "Closed Won" && wonGapMessage({ owner: draft.owner || selectedDeal.owner, companyId: draft.company?.id ?? null }) && (
                <p role="status" className={NOTICE} data-testid="notice-won-gaps">{wonGapMessage({ owner: draft.owner || selectedDeal.owner, companyId: draft.company?.id ?? null })!.replace(" here, then save.", " before you save, or come back to it on this deal.")}</p>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="close-reason">{draft.stage === "Closed Won" ? "What won the deal?" : "Why was the deal lost?"}</Label>
                <Textarea id="close-reason" autoFocus rows={3} value={closeReasonDraft} onChange={event => setCloseReasonDraft(event.target.value)}
                  placeholder={draft.stage === "Closed Won" ? "Rate match, fast approval, referral" : "Pricing, chose a competitor, no budget"} data-testid="textarea-close-reason" />
                <p className="text-xs text-muted-foreground">Optional. It is added under the notes on this deal.</p>
              </div>
              {draft.stage === "Closed Won" && selectedDeal.pipeline === "sales" && selectedDeal.contactId && isManagerOrAdmin && (
                <div className="space-y-1.5">
                  <Label htmlFor="payarc-approval-reference">Verified Payarc approval ticket (optional)</Label>
                  <Input id="payarc-approval-reference" inputMode="numeric" maxLength={12} value={payarcApprovalReference} onChange={event => setPayarcApprovalReference(event.target.value)} />
                  <p className="text-xs text-muted-foreground">Enter the Payarc ticket number if you verified this merchant was already approved. The CRM skips the application email.</p>
                </div>
              )}
            </section>
          )}
          {selectedDeal && !closeReasonOpen && sharingDealId === selectedDeal.id && (
            <section className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4" aria-labelledby="share-deal-title">
              <h3 id="share-deal-title" className="text-base font-semibold">Share this deal</h3>
              <p className="text-sm text-muted-foreground">Give a teammate access for a limited time, or remove it.</p>
              <ShareRecordPanel kind="deal" recordId={selectedDeal.id}/>
            </section>
          )}
          {selectedDeal && !closeReasonOpen && sharingDealId !== selectedDeal.id && (
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
              {selectedDeal.archivedAt && (
                <div className="flex flex-wrap items-center gap-2 rounded-md bg-muted p-2 text-sm">
                  <Archive className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                  <span className="flex-1 text-muted-foreground">{retentionLabel(retentionStates[selectedDeal.id])}. This deal is not on the board.</span>
                  <Button size="sm" variant="outline" onClick={() => { setDetailOpen(false); dealActions.restore(selectedDeal.id); }} data-testid="button-restore-deal-detail"><RotateCcw className="h-4 w-4" aria-hidden="true" />Restore</Button>
                </div>
              )}
              {wonDealGaps(selectedDeal).length > 0 && <p role="status" className={NOTICE} data-testid="notice-won-gaps">{wonGapMessage(selectedDeal)}</p>}
              <OriginalRequestCard dealId={selectedDeal.id}/>

              <div className="grid gap-x-6 gap-y-5 md:grid-cols-2">
                <section className="space-y-3" aria-labelledby="deal-next-step">
                  <h3 id="deal-next-step" className="text-sm font-semibold">Next step</h3>
                  <Input aria-label="Next step" value={draft.nextAction} onChange={event => edit({ nextAction: event.target.value })} placeholder="What happens next?" data-testid="input-edit-next-action" />
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="deal-follow-up">Due</Label>
                      <span className="flex gap-1">
                        {!draft.nextFollowUp && STAGE_FOLLOWUP_DAYS[draft.stage] && <Button type="button" size="sm" variant="ghost" data-testid="button-suggest-followup"
                          onClick={() => edit({ nextFollowUp: instantToBusinessInput(new Date(Date.now() + STAGE_FOLLOWUP_DAYS[draft.stage] * 86_400_000)) })}>In {plural(STAGE_FOLLOWUP_DAYS[draft.stage], "day")}</Button>}
                        {draft.nextFollowUp && <Button type="button" size="sm" variant="ghost" onClick={() => edit({ nextFollowUp: "" })} data-testid="button-clear-followup">Clear</Button>}
                      </span>
                    </div>
                    <Input id="deal-follow-up" type="datetime-local" aria-label="Next follow-up" value={draft.nextFollowUp} onChange={event => edit({ nextFollowUp: event.target.value })} data-testid="input-edit-followup" />
                    {dealSummary(selectedDeal).next.due && <p className={`text-xs ${dealSummary(selectedDeal).next.state === "overdue" ? "text-destructive" : "text-muted-foreground"}`} data-testid="text-detail-followup">{dealSummary(selectedDeal).next.due}. Times are Eastern.</p>}
                  </div>
                </section>

                <section className="space-y-3" aria-labelledby="deal-contact">
                  <h3 id="deal-contact" className="text-sm font-semibold">Contact and company</h3>
                  <dl className="space-y-2 text-sm">
                    <div>
                      <dt className="text-xs text-muted-foreground">Contact</dt>
                      <dd>
                        {selectedDeal.contactId
                          ? <DashboardLink href={`/dashboard/contacts/${selectedDeal.contactId}`} className="font-medium underline underline-offset-4" data-testid="text-detail-contact">{contactFacts.name || (contactLoading ? "Loading" : "Name not recorded")}</DashboardLink>
                          : <span className="text-muted-foreground" data-testid="text-detail-contact">No contact is linked</span>}
                        {(contactFacts.phone || contactFacts.email) && <span className="block break-words text-muted-foreground">{[contactFacts.phone && formatPhone(contactFacts.phone), contactFacts.email].filter(Boolean).join(", ")}</span>}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">Company</dt>
                      <dd className="space-y-1.5">
                        {selectedDeal.companyId && draft.company?.id === selectedDeal.companyId
                          ? <DashboardLink state={companyOrigin()} href={`/dashboard/companies/${selectedDeal.companyId}`} className="font-medium underline underline-offset-4" data-testid="text-detail-company">{draft.company.name}</DashboardLink>
                          : <span className={draft.company || contactFacts.company ? "font-medium" : "text-muted-foreground"} data-testid="text-detail-company">{draft.company?.name || contactFacts.company || "Not recorded"}</span>}
                        {!draft.company && <span className="block text-xs text-muted-foreground">{contactFacts.company ? "From the contact. No company record is linked to this deal yet." : "No company record is linked to this deal yet."}</span>}
                        {draft.company?.id !== (selectedDeal.companyId ?? undefined) && <span className="block text-xs text-muted-foreground">Not saved yet.</span>}
                        <DealCompanyPicker key={selectedDeal.id} showName={false} value={draft.company} onChange={company => edit({ company })} disabled={saving} />
                      </dd>
                    </div>
                  </dl>
                </section>

                <section aria-label="Volume" data-testid="deal-volume">
                  <MonthlyVolumeField key={selectedDeal.id} value={draft.volume} onChange={volume => edit({ volume })} disabled={saving} statedVolumeBand={selectedDeal.statedVolumeBand} testId="input-edit-volume" />
                </section>

                <div className="grid grid-cols-2 gap-3">
                  <SelectField label="Stage" ariaLabel="Deal stage" value={draft.stage} onChange={stage => edit({ stage })} testId="select-edit-stage"
                    options={asOptions((SALES_STAGES as readonly string[]).includes(selectedDeal.stage) ? SALES_STAGES : [selectedDeal.stage, ...SALES_STAGES])} />
                  {isManagerOrAdmin
                    ? <SelectField label="Owner" ariaLabel="Deal owner" value={draft.owner} onChange={owner => edit({ owner })} options={ownerChoices} testId="select-edit-owner" />
                    : <div className="space-y-1.5"><p className="text-sm font-medium">Owner</p><p className="text-sm" data-testid="text-detail-owner">{dealSummary(selectedDeal).owner.name}</p></div>}
                </div>
              </div>

              <div className="space-y-1.5"><Label htmlFor="deal-notes">Notes</Label>
                <Textarea id="deal-notes" value={draft.notes} onChange={event => edit({ notes: event.target.value })} data-testid="input-edit-notes" /></div>

              {showsManagerReview(selectedDeal) && !selectedDeal.archivedAt && (selectedDeal.boardingStatus === "pending_review"
                ? <p className="text-sm text-muted-foreground" data-testid="text-review-pending">Sent for manager review.</p>
                : <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3" data-testid="section-manager-review">
                    <p className="min-w-0 flex-1 basis-60 text-sm">When the merchant is ready to board, send the deal to a manager for review first.</p>
                    <Button variant="outline" disabled={updateDealMutation.isPending || saving} onClick={() => updateDealMutation.mutate({ id: selectedDeal.id, boardingStatus: "pending_review", keepOpen: true })} data-testid="button-submit-for-review">Send for review</Button>
                  </div>)}
              {showsHandoffReview(selectedDeal) && <OpportunityHandoffReview key={`handoff:${selectedDeal.id}`} dealId={selectedDeal.id}/>}

              {/* #1445 — Underwriting Checklist: auto-created when deal enters an underwriting stage */}
              {selectedDeal?.stage?.toLowerCase().includes("underwriting") && (
                <div className="border rounded-md p-3 space-y-2" data-testid="card-underwriting-checklist">
                  <p className="text-sm font-medium flex items-center gap-2">
                    <ListChecks className="w-4 h-4 text-primary" />
                    Underwriting checklist
                    {!uwTasksError && !uwTasksLoading && uwTasks.length > 0 && (
                      <Badge variant="secondary" className="ml-auto text-xs">
                        {uwTasks.filter((t: any) => t.status === "completed").length}/{uwTasks.length} done
                      </Badge>
                    )}
                  </p>
                  {uwTasksError ? (
                    <div role="alert" className="text-sm">
                      The underwriting checklist did not load.
                      <Button size="sm" variant="outline" className="ml-2" onClick={() => void refetchUwTasks()}>Try again</Button>
                    </div>
                  ) : uwTasksLoading ? <p role="status">Loading the underwriting checklist</p> : uwTasks.length === 0 ? (
                    <p className="text-xs text-muted-foreground">
                      This deal has no underwriting checklist items yet.
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {uwTasks.map((task: any) => (
                        <div key={task.id} className="flex items-start gap-2 text-sm">
                          <button
                            type="button"
                            className={`size-11 rounded border flex-shrink-0 flex items-center justify-center transition-colors ${
                              task.status === "completed"
                                ? "bg-green-500 border-green-500 text-white"
                                : "border-muted-foreground/40 hover:border-primary"
                            }`}
                            aria-label={`${task.status === "completed" ? "Reopen" : "Complete"} ${task.title}`}
                            disabled={checklistChange.isPending}
                            onClick={() => checklistChange.mutate({dealId:selectedDeal.id,task})}
                            data-testid={`uw-task-toggle-${task.id}`}
                          >
                            {task.status === "completed" && <CheckCircle2 className="w-3 h-3" />}
                          </button>
                          <div className="min-w-0 flex-1">
                            <span className={task.status === "completed" ? "line-through text-muted-foreground" : ""}>
                              {task.title}{task.status === "skipped" ? " (skipped)" : ""}
                            </span>
                            {task.dueDate && (
                              <span className="text-xs text-muted-foreground ml-1.5">
                                (due {formatBusinessDateTime(task.dueDate)})
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <section className="space-y-3 border-t pt-4" aria-labelledby="deal-more">
                <h3 id="deal-more" className="text-sm font-semibold">Other details</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  <SelectField label="Industry" ariaLabel="Deal industry" value={draft.vertical} onChange={vertical => edit({ vertical })} empty="Not chosen" options={asOptions(VERTICALS)} testId="select-edit-vertical" />
                  <SelectField label="Offer path" value={draft.offerPath} onChange={offerPath => edit({ offerPath })} empty="Not chosen" options={asOptions(OFFER_PATHS)} testId="text-detail-offer" />
                  <div className="space-y-1.5"><Label htmlFor="deal-go-live">Expected go-live date</Label>
                    <Input id="deal-go-live" type="date" value={draft.expectedGoLiveDate} onChange={event => edit({ expectedGoLiveDate: event.target.value })} data-testid="input-edit-expected-go-live" /></div>
                  {isManagerOrAdmin
                    ? <div className="space-y-1.5"><Label htmlFor="deal-mid">Merchant ID (MID)</Label>
                        <Input id="deal-mid" value={draft.mid} onChange={event => edit({ mid: event.target.value })} className="font-mono" autoComplete="off" data-testid="input-edit-mid" />
                        <p className="text-xs text-muted-foreground">Matches residual reports to this deal.</p></div>
                    : <div className="space-y-1.5"><p className="text-sm font-medium">Merchant ID (MID)</p><p className="text-sm text-muted-foreground">{selectedDeal.mid || "Not assigned"}</p></div>}
                  {isManagerOrAdmin && <div>
                    <SelectField label="Residual agent" ariaLabel="Assigned agent" empty="Not assigned" testId="select-assign-agent" disabled={assignAgentMutation.isPending}
                      value={editAgentId !== "none" ? editAgentId : dealAssignment ? String(dealAssignment.agentId) : ""}
                      options={(agentsList ?? []).filter(agent => agent.status === "active").map(agent => ({ value: String(agent.id), label: `${agent.firstName} ${agent.lastName}`.trim() }))}
                      onChange={value => { setEditAgentId(value || "none"); assignAgentMutation.mutate({ dealId: selectedDeal.id, agentId: value ? Number(value) : null }); }} />
                    <p className="mt-1 text-xs text-muted-foreground">Who is paid residuals for this merchant. This saves as soon as you choose, and does not change the deal owner.</p>
                  </div>}
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
                  <div><dt className="text-xs text-muted-foreground">Created</dt><dd title={selectedDeal.createdAt ? formatBusinessDateTime(selectedDeal.createdAt) : undefined} data-testid="text-detail-created">{selectedDeal.createdAt ? formatBusinessDate(selectedDeal.createdAt) : "Not recorded"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Deal age</dt><dd data-testid="text-deal-age">{selectedDeal.createdAt ? plural(Math.max(0, Math.floor((Date.now() - new Date(selectedDeal.createdAt).getTime()) / 86400000)), "day") : "—"}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Lead source</dt><dd className="break-words">{plainLabel(contactFacts.leadSource)}</dd></div>
                  <div><dt className="text-xs text-muted-foreground">Employees</dt><dd>{contactFacts.employees ?? "Not recorded"}</dd></div>
                </dl>
                {midSummaries[String(selectedDeal.id)] && <div><p className="mb-1 text-xs text-muted-foreground">Processing, last 30 days</p><DealMidBadge summary={midSummaries[String(selectedDeal.id)]} /></div>}
              </section>

              <div className="empty:hidden">
                <TerminalEconomicsCard dealId={selectedDeal.id} terminalRecommendation={(selectedDeal as any).terminalRecommendation}
                  monthlyVolume={(selectedDeal as any).totalVolume} isManagerOrAdmin={isManagerOrAdmin} />
              </div>

              {/* Co-branded proposal section — only shows when deal has a partner org */}
              {(selectedDeal as any).partnerOrgId && (
                <div className="border-t pt-4 space-y-3" data-testid="section-co-branded-proposals">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <h4 className="text-sm font-semibold flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-blue-600" />
                        Partner proposals
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">Create a proposal with the partner's branding.</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Select value={proposalPlan} onValueChange={setProposalPlan}>
                        <SelectTrigger className="h-8 text-xs w-[180px]" data-testid="select-proposal-plan">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="interchangePlus">Interchange plus</SelectItem>
                          <SelectItem value="cashDiscount">Cash discount</SelectItem>
                          <SelectItem value="flatRate">Flat rate</SelectItem>
                          <SelectItem value="tieredReduction">Tiered reduction</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        size="sm"
                        className="h-8 gap-1.5 text-xs"
                        onClick={handleGenerateCoBrandedProposal}
                        disabled={generatingProposal}
                        data-testid="button-generate-co-branded-proposal"
                      >
                        {generatingProposal ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <><Plus className="w-3.5 h-3.5" /> Create</>
                        )}
                      </Button>
                    </div>
                  </div>

                  {dealProposalsLoading ? (
                    <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Loading...
                    </div>
                  ) : dealProposalsFailed ? (
                    <div
                      className="flex items-center justify-between gap-2 p-2.5 border border-dashed rounded-md bg-muted/30"
                      data-testid="badge-proposal-detail-unavailable"
                    >
                      <span className="text-xs text-muted-foreground">The proposals for this deal did not load.</span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-xs shrink-0"
                        onClick={() => loadDealProposals(selectedDeal.id)}
                        disabled={dealProposalsLoading}
                        data-testid="button-retry-deal-proposals"
                      >
                        <RotateCcw className="w-3 h-3 mr-1" /> Retry
                      </Button>
                    </div>
                  ) : dealProposals.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No proposals yet. Choose a plan, then Create.</p>
                  ) : (
                    <div className="space-y-2">
                      {dealProposals.map(p => (
                        <div
                          key={p.id}
                          className="flex items-center justify-between gap-2 p-2.5 border rounded-md bg-muted/30 text-sm"
                          data-testid={`row-deal-proposal-${p.id}`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-xs truncate">{p.merchantName}</span>
                              {p.acceptedAt ? (
                                <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 px-1.5 py-0.5 rounded-full border border-green-200">
                                  <CheckCircle2 className="w-3 h-3" />Accepted
                                </span>
                              ) : p.viewCount > 0 ? (
                                <span className="inline-flex items-center gap-1 text-xs text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded-full border border-blue-200">
                                  Viewed {p.viewCount}×
                                </span>
                              ) : p.deliveredAt ? (
                                <span className="inline-flex items-center gap-1 text-xs text-sky-700 bg-sky-50 px-1.5 py-0.5 rounded-full border border-sky-200">
                                  <Send className="w-3 h-3" />Sent
                                </span>
                              ) : (
                                <span className="inline-flex text-xs text-muted-foreground bg-muted px-1.5 py-0.5 rounded-full border">Draft</span>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                              onClick={() => setProposalToSend({ id: p.id, merchantName: p.merchantName })}
                              title="Send by email" aria-label="Send this proposal by email"
                              data-testid={`button-send-ghl-deal-proposal-${p.id}`}
                            >
                              <Send className="w-3.5 h-3.5" />
                            </Button>
                            <button
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                              onClick={() => { navigator.clipboard.writeText(p.viewerUrl); toast({ title: "Link copied" }); }}
                              title="Copy link" aria-label="Copy the proposal link"
                              data-testid={`button-copy-deal-proposal-${p.id}`}
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <a href={p.viewerUrl} target="_blank" rel="noopener noreferrer" aria-label="Open proposal in a new tab" title="Open proposal"
                              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground" data-testid={`button-view-deal-proposal-${p.id}`}>
                              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            </a>
                            {/* #476 — Manually mark proposal as viewed */}
                            {!p.acceptedAt && p.viewCount === 0 && p.deliveredAt && (
                              <button
                                className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
                                title="Mark as viewed" aria-label="Mark this proposal as viewed"
                                data-testid={`button-mark-viewed-proposal-${p.id}`}
                                onClick={() => {
                                  updateDealMutation.mutate({ id: selectedDeal.id, proposalStatus: "viewed", keepOpen: true });
                                }}
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {(selectedDeal as any).terminalRecommendation && (
                <div className="border-t pt-4 space-y-3" data-testid="section-terminal-economics">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h4 className="text-sm font-semibold flex items-center gap-1.5">
                      <Monitor className="w-4 h-4 text-primary" />
                      Terminal cost
                    </h4>
                    <Badge variant="outline" className="text-xs no-default-hover-elevate no-default-active-elevate">
                      {(selectedDeal as any).terminalRecommendation}
                    </Badge>
                  </div>

                  {terminalEconLoading ? (
                    <div className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" /> Working out the payback
                    </div>
                  ) : terminalEcon && terminalEcon.available ? (
                    <div className="space-y-3">
                      <div className="grid grid-cols-2 gap-2 text-sm">
                        <div className="bg-muted/40 rounded-md p-2.5">
                          <div className="text-xs text-muted-foreground mb-0.5">Terminal cost</div>
                          <div className="font-semibold">{formatMoney(terminalEcon.terminalCost)}</div>
                          <div className="text-xs text-muted-foreground">List price {formatMoney(terminalEcon.msrp)}</div>
                        </div>
                        <div className="bg-muted/40 rounded-md p-2.5">
                          <div className="text-xs text-muted-foreground mb-0.5">Monthly gross profit</div>
                          <div className="font-semibold">{terminalEcon.estimatedMonthlyGrossProfit && terminalEcon.estimatedMonthlyGrossProfit > 0 ? formatMoney(terminalEcon.estimatedMonthlyGrossProfit) : "Not recorded"}</div>
                        </div>
                      </div>

                      <div className={`rounded-md p-3 flex items-center justify-between gap-2 ${
                        terminalEcon.tier === "green" ? "bg-green-50 border border-green-200 dark:bg-green-950/20 dark:border-green-800" :
                        terminalEcon.tier === "yellow" ? "bg-amber-50 border border-amber-200 dark:bg-amber-950/20 dark:border-amber-800" :
                        "bg-red-50 border border-red-200 dark:bg-red-950/20 dark:border-red-800"
                      }`} data-testid="terminal-payback-result">
                        <div className="flex items-center gap-2">
                          <Clock className="w-4 h-4 shrink-0 opacity-70" />
                          <div>
                            <div className="text-sm font-semibold">
                              {terminalEcon.paybackMonths != null ? `Pays back in ${plural(terminalEcon.paybackMonths, "month")}` : "Payback not known"}
                            </div>
                            <div className="text-xs text-muted-foreground">
                              Up to {terminalEcon.greenThreshold} months is on track. Over {terminalEcon.yellowThreshold} months needs a manager.
                            </div>
                          </div>
                        </div>
                        {terminalEcon.tier === "green" && <Badge className="bg-green-100 text-green-700 border-green-200 no-default-hover-elevate no-default-active-elevate">On track</Badge>}
                        {terminalEcon.tier === "yellow" && <Badge className="bg-amber-100 text-amber-700 border-amber-200 no-default-hover-elevate no-default-active-elevate">Caution</Badge>}
                        {terminalEcon.tier === "red" && <Badge className="bg-red-100 text-red-700 border-red-200 no-default-hover-elevate no-default-active-elevate">Needs approval</Badge>}
                      </div>

                      {terminalEcon.leaseComparison && (
                        <div className="text-xs text-muted-foreground bg-muted/30 rounded-md p-2.5">
                          Leasing at {formatMoney(terminalEcon.leaseComparison.competitorMonthlyLease)} a month costs {formatMoney(terminalEcon.leaseComparison.savingsVsLease3Year)} over 3 years.
                          Buying saves <strong>{formatMoney(terminalEcon.leaseComparison.savingsVsLease3Year - (terminalEcon.terminalCost || 0))}</strong>.
                        </div>
                      )}

                      {(() => {
                        const apStatus = (selectedDeal as any).terminalApprovalStatus;
                        if (!apStatus || apStatus === "not_required") return null;
                        return (
                          <div className="flex items-center gap-2 flex-wrap" data-testid="terminal-approval-status">
                            {apStatus === "approved" && <span className="inline-flex items-center gap-1 text-xs text-green-700 bg-green-50 border border-green-200 px-2 py-1 rounded-md"><ShieldCheck className="w-3.5 h-3.5" /> Manager approved</span>}
                            {apStatus === "pending_approval" && <span className="inline-flex items-center gap-1 text-xs text-amber-700 bg-amber-50 border border-amber-200 px-2 py-1 rounded-md"><ShieldAlert className="w-3.5 h-3.5" /> Waiting for manager approval</span>}
                            {apStatus === "rejected" && <span className="inline-flex items-center gap-1 text-xs text-red-700 bg-red-50 border border-red-200 px-2 py-1 rounded-md"><ShieldX className="w-3.5 h-3.5" /> Manager said no. Choose a different terminal</span>}
                          </div>
                        );
                      })()}

                      {isManagerOrAdmin && (selectedDeal as any).terminalApprovalStatus === "pending_approval" && (
                        <div className="space-y-2" data-testid="terminal-approval-actions">
                          <Input
                            value={approvalReason}
                            onChange={(e) => setApprovalReason(e.target.value)}
                            placeholder="Rejection reason (optional)"
                            className="text-sm h-8"
                            data-testid="input-rejection-reason"
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              className="gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                              onClick={handleTerminalApprove}
                              disabled={approvalActionPending}
                              data-testid="button-approve-terminal"
                            >
                              {approvalActionPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                              Approve
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="gap-1.5 border-red-300 text-red-700 hover:bg-red-50"
                              onClick={handleTerminalReject}
                              disabled={approvalActionPending}
                              data-testid="button-reject-terminal"
                            >
                              {approvalActionPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldX className="w-3.5 h-3.5" />}
                              Reject
                            </Button>
                          </div>
                        </div>
                      )}

                      {terminalEcon.tier === "red" && (!(selectedDeal as any).terminalApprovalStatus || (selectedDeal as any).terminalApprovalStatus === "not_required") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="gap-1.5 w-full border-amber-300 text-amber-700"
                          onClick={() => handleCheckTerminalApproval(selectedDeal.id)}
                          data-testid="button-request-terminal-approval"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" /> Ask for manager approval
                        </Button>
                      )}
                    </div>
                  ) : terminalEcon && !terminalEcon.available ? (
                    <p className="text-xs text-muted-foreground">This terminal has no cost recorded. Add it to the equipment catalog to see the payback.</p>
                  ) : null}
                </div>
              )}

              <DealCompetitorsSection dealId={selectedDeal.id} />

              <div className="border-t pt-4">
                <Comments entityType="deal" entityId={selectedDeal.id} />
              </div>

              <div className="border-t pt-4" data-testid="deal-history-section">
                <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><History className="h-4 w-4" aria-hidden="true" />Change history</h3>
                <DealChangeHistory dealId={selectedDeal.id} />
              </div>
            </div>
          )}
          {selectedDeal && (closeReasonOpen || sharingDealId !== selectedDeal.id) && (
            <div className="shrink-0 border-t bg-background px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {saveError && <p role="alert" className="mb-2 text-sm text-destructive" data-testid="text-deal-save-error">{saveError}</p>}
              {closeReasonOpen ? (
                <div className="flex justify-end gap-2">
                  <Button variant="outline" disabled={saving} onClick={() => { setCloseReasonOpen(false); setCloseReasonDraft(""); }} data-testid="button-close-reason-cancel">Back</Button>
                  <Button onClick={() => void saveDeal(closeReasonDraft)} disabled={saving || (!!payarcApprovalReference.trim() && !/^\d{4,12}$/.test(payarcApprovalReference.trim()))} data-testid="button-close-reason-save">
                    {saving ? "Saving" : `Save as ${draft.stage}`}
                  </Button>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  {!selectedDeal.archivedAt && <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button variant="ghost" className="mr-auto" disabled={saving} data-testid="button-deal-detail-more"><MoreHorizontal className="h-4 w-4" aria-hidden="true" />More</Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuItem onSelect={() => { if (!mayDiscard(dealDirty)) return; setDetailOpen(false); dealActions.archive(selectedDeal.id); }} data-testid="button-archive-deal-detail"><Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive</DropdownMenuItem>
                      {dealActions.trash && <DropdownMenuItem className="text-destructive" onSelect={() => { if (!mayDiscard(dealDirty)) return; setDetailOpen(false); dealActions.trash!(selectedDeal.id); }} data-testid="button-trash-deal-detail"><Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Delete to Trash</DropdownMenuItem>}
                    </DropdownMenuContent>
                  </DropdownMenu>}
                  <Button variant="outline" className="ml-auto" disabled={saving} onClick={() => { if (mayDiscard(dealDirty)) setDetailOpen(false); }} data-testid="button-cancel-edit">Cancel</Button>
                  <Button onClick={handleUpdateDeal} disabled={saving || updateDealMutation.isPending} data-testid="button-save-deal">{saving ? "Saving" : "Save changes"}</Button>
                </div>
              )}
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Dialog open={configOpen} onOpenChange={setConfigOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto" data-testid="dialog-configure-stages">
          <DialogHeader>
            <DialogTitle>Stage names</DialogTitle>
            <DialogDescription>A reference list of extra stage names. The sales board always shows its own 12 stages, so changes here do not move deals or add columns.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label>Pipeline</Label>
              <Select value={configPipeline} onValueChange={setConfigPipeline}>
                <SelectTrigger aria-label="Pipeline" data-testid="select-config-pipeline">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sales">Sales</SelectItem>
                  <SelectItem value="onboarding">Onboarding</SelectItem>
                  <SelectItem value="support">Support</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium">Saved names</p>
              {sortedStages.length === 0 ? (
                <div className="text-sm text-muted-foreground py-4 text-center" data-testid="text-no-stages">
                  No extra names saved for this pipeline.
                </div>
              ) : (
                <div className="space-y-2" data-testid="stage-list">
                  {sortedStages.map((stage, idx) => {
                    const dealCount = getDealsInStage(stage.stageName);
                    return (
                      <div
                        key={stage.id}
                        className="flex items-center gap-2 p-2 border rounded-md"
                        data-testid={`stage-config-item-${stage.id}`}
                      >
                        <div
                          className="w-4 h-4 rounded-sm flex-shrink-0"
                          style={{ backgroundColor: stage.color || "#6366f1" }}
                          data-testid={`stage-color-${stage.id}`}
                        />
                        {editingStage?.id === stage.id ? (
                          <div className="flex-1 flex items-center gap-2 flex-wrap">
                            <Input
                              aria-label="Stage name" value={editStageName}
                              onChange={(e) => setEditStageName(e.target.value)}
                              className="flex-1"
                              data-testid="input-edit-stage-name"
                            />
                            <div className="flex items-center gap-1 flex-wrap">
                              {PRESET_COLORS.map((c) => (
                                <button
                                  key={c}
                                  type="button" aria-label={`Color ${PRESET_COLORS.indexOf(c) + 1}`} aria-pressed={editStageColor === c}
                                  className={`w-11 h-11 md:w-8 md:h-8 md:min-h-0! rounded-sm border-2 ${editStageColor === c ? "border-foreground" : "border-transparent"}`}
                                  style={{ backgroundColor: c }}
                                  onClick={() => setEditStageColor(c)}
                                  data-testid={`color-edit-${c.replace("#", "")}`}
                                />
                              ))}
                            </div>
                            <div className="flex gap-1">
                              <Button size="sm" onClick={handleSaveEditStage} disabled={updateStageMutation.isPending} data-testid="button-save-stage-edit">
                                Save
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => setEditingStage(null)} data-testid="button-cancel-stage-edit">
                                Cancel
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <span className="flex-1 text-sm font-medium" data-testid={`text-stage-name-${stage.id}`}>
                              {stage.stageName}
                            </span>
                            {dealCount > 0 && (
                              <Badge variant="secondary" className="text-xs no-default-hover-elevate no-default-active-elevate" data-testid={`badge-stage-deals-${stage.id}`}>
                                {plural(dealCount, "deal")}
                              </Badge>
                            )}
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Move stage up"
                              onClick={() => handleMoveStage(stage, "up")}
                              disabled={idx === 0 || reorderStagesMutation.isPending}
                              data-testid={`button-move-up-${stage.id}`}
                            >
                              <ArrowUp className="w-4 h-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Move stage down"
                              onClick={() => handleMoveStage(stage, "down")}
                              disabled={idx === sortedStages.length - 1 || reorderStagesMutation.isPending}
                              data-testid={`button-move-down-${stage.id}`}
                            >
                              <ArrowDown className="w-4 h-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Edit stage"
                              onClick={() => {
                                setEditingStage(stage);
                                setEditStageName(stage.stageName);
                                setEditStageColor(stage.color || "#6366f1");
                              }}
                              data-testid={`button-edit-stage-${stage.id}`}
                            >
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button
                              size="icon"
                              variant="ghost"
                              aria-label="Delete stage"
                              onClick={() => setDeleteConfirmStage(stage)}
                              data-testid={`button-delete-stage-${stage.id}`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t pt-4">
              <Label htmlFor="add-stage-name">Add a name</Label>
              <div className="flex items-center gap-2">
                <Input id="add-stage-name"
                  value={addStageName}
                  onChange={(e) => setAddStageName(e.target.value)}
                  placeholder="Stage name"
                  className="flex-1"
                  data-testid="input-add-stage-name"
                  onKeyDown={(e) => { if (e.key === "Enter") handleAddStage(); }}
                />
                <Button
                  onClick={handleAddStage}
                  disabled={!addStageName.trim() || createStageMutation.isPending}
                  data-testid="button-add-stage"
                  className="gap-1"
                >
                  {createStageMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Add
                </Button>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {PRESET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button" aria-label={`Color ${PRESET_COLORS.indexOf(c) + 1}`} aria-pressed={addStageColor === c}
                    className={`w-11 h-11 md:w-8 md:h-8 md:min-h-0! rounded-sm border-2 ${addStageColor === c ? "border-foreground" : "border-transparent"}`}
                    style={{ backgroundColor: c }}
                    onClick={() => setAddStageColor(c)}
                    data-testid={`color-add-${c.replace("#", "")}`}
                  />
                ))}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteConfirmStage} onOpenChange={(open) => { if (!open) setDeleteConfirmStage(null); }}>
        <AlertDialogContent data-testid="dialog-delete-stage-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this stage name?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteConfirmStage && getDealsInStage(deleteConfirmStage.stageName) > 0
                ? `${plural(getDealsInStage(deleteConfirmStage.stageName), "deal")} in ${deleteConfirmStage.stageName} will stay where they are. This cannot be undone.`
                : `${deleteConfirmStage?.stageName ?? "This name"} is removed from the list. This cannot be undone.`
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-cancel-delete-stage">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => { if (deleteConfirmStage) deleteStageMutation.mutate(deleteConfirmStage.id); }}
              data-testid="button-confirm-delete-stage"
            >
              {deleteStageMutation.isPending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CrmPage>
  );
}
