import { memo, type ReactNode } from "react";
import { useLocation } from "wouter";
import { formatDistanceToNow } from "date-fns";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AlertTriangle, Archive, ArrowRight, Bell, Bot, Clock, Eye, FileText, Loader2, MoreVertical, Pencil, Plus, RefreshCw, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { retentionLabel } from "@/hooks/use-recovery-states";
import { getDealCardIdentity } from "@/lib/deal-identity";
import type { DealRow } from "@/lib/save-deal";
import type { ConfirmationFailedStatus } from "@/hooks/use-confirmation-failed-batch";
import { plural } from "@shared/crm-format";
import { compactMoney, dealIdleDays, dealSummary, dealVolumeTotals, type DealSummary } from "@shared/deal-summary";
import { SALES_STAGES, type CoBrandedProposal } from "@shared/schema";
import { apiRequest } from "@/lib/queryClient";
import { useCrmQuery } from "@/hooks/use-crm-query";

/** What a deal is called everywhere on this page, and the other name worth knowing (never an email or phone number). */
export function dealNames(deal: DealRow): { title: string; subtitle: string | null } {
  const { primary } = getDealCardIdentity(deal, deal.contactId == null ? undefined : {
    firstName: deal.contactName, companyName: deal.companyName, email: deal.contactEmail, phone: deal.contactPhone,
  });
  const same = (value: string | null | undefined) => !value?.trim() || value.trim().toLowerCase() === primary.toLowerCase();
  const subtitle = [deal.linkedCompanyName, deal.companyName, deal.contactName, deal.name].find((value) => !same(value))?.trim() ?? null;
  return { title: primary, subtitle };
}

export type DealActions = {
  open: (deal: DealRow) => void;
  edit: (deal: DealRow) => void;
  /** Moves the deal, or asks for the reason first when the stage closes it. */
  move: (deal: DealRow, stage: string) => void;
  archive: (id: number) => void;
  restore: (id: number) => void;
  /** Present only for people who may move deals to Trash. */
  trash?: (id: number) => void;
};

/** The stages this deal may move to, read when the list opens. The server checks the move again. */
function MoveStageItems({ deal, onMove }: { deal: DealRow; onMove: (stage: string) => void }) {
  const { data, isError } = useCrmQuery<{ stages: string[] }>({
    queryKey: ["/api/deals", deal.id, "transition-options"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/deals/${deal.id}/transition-options`, undefined, undefined, signal)).json(),
    staleTime: 0,
  });
  if (isError) return <p className="px-2 py-1.5 text-sm" role="alert">The stages did not load. Close this menu and try again.</p>;
  if (!data) return <p className="px-2 py-1.5 text-sm text-muted-foreground" role="status">Loading stages</p>;
  const stages = SALES_STAGES.filter((stage) => data.stages.includes(stage));
  if (!stages.length) return <p className="px-2 py-1.5 text-sm text-muted-foreground">This deal cannot move from {deal.stage}.</p>;
  return stages.map((stage) => (
    <DropdownMenuItem key={stage} onSelect={() => onMove(stage)} data-testid={`menu-move-deal-${deal.id}-${stage.replace(/\s+/g, "-").toLowerCase()}`}>{stage}</DropdownMenuItem>
  ));
}

export function DealActionsMenu({ deal, actions, trashTestId, trigger }: { deal: DealRow; actions: DealActions; trashTestId?: string; trigger?: ReactNode }) {
  const [, navigate] = useLocation();
  const vertical = deal.vertical || deal.contactVertical;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <Button variant="ghost" size="icon" className="relative h-7 w-7 shrink-0 after:absolute after:-inset-2 md:-mr-1 md:!h-7 md:!min-h-0 md:!w-7 md:!min-w-0" aria-label={`Actions for ${dealNames(deal).title}`}
            onClick={(event) => event.stopPropagation()} data-testid={`button-deal-actions-${deal.id}`}>
            <MoreVertical className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(event) => event.stopPropagation()}>
        <DropdownMenuItem onSelect={() => actions.edit(deal)} data-testid={`menu-quick-edit-deal-${deal.id}`}>
          <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />Edit deal
        </DropdownMenuItem>
        {!deal.archivedAt && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger className="focus:text-accent-foreground data-[state=open]:text-accent-foreground" data-testid={`menu-move-deal-${deal.id}`}><ArrowRight className="mr-2 h-4 w-4" aria-hidden="true" />Move to stage</DropdownMenuSubTrigger>
            <DropdownMenuSubContent collisionPadding={12} className="max-h-[min(24rem,var(--radix-dropdown-menu-content-available-height))] overflow-y-auto">
              <MoveStageItems deal={deal} onMove={(stage) => actions.move(deal, stage)} />
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        <DropdownMenuItem onSelect={() => navigate(`/dashboard/chat${vertical ? `?vertical=${encodeURIComponent(vertical)}` : ""}`)} data-testid={`menu-ai-advisor-deal-${deal.id}`}>
          <Bot className="mr-2 h-4 w-4" aria-hidden="true" />Ask the AI advisor
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {deal.archivedAt ? (
          <DropdownMenuItem onSelect={() => actions.restore(deal.id)} data-testid={`menu-restore-deal-${deal.id}`}>
            <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />Restore
          </DropdownMenuItem>
        ) : (
          <>
            <DropdownMenuItem onSelect={() => actions.archive(deal.id)} data-testid={`menu-archive-deal-${deal.id}`}>
              <Archive className="mr-2 h-4 w-4" aria-hidden="true" />Archive
            </DropdownMenuItem>
            {actions.trash && (
              <DropdownMenuItem className="text-destructive" onSelect={() => actions.trash!(deal.id)} data-testid={trashTestId ?? `menu-trash-deal-${deal.id}`}>
                <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Delete to Trash
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function NextStepText({ next, dealId, className = "" }: { next: DealSummary["next"]; dealId: number; className?: string }) {
  const tone = next.state === "overdue" ? "text-destructive" : next.state === "today" ? "text-amber-800 dark:text-amber-300" : "text-muted-foreground";
  return (
    <div className={`min-w-0 ${className}`} data-testid={`deal-fact-next-${dealId}`} data-state={next.state} data-due-at={next.dueAt ?? undefined}
      title={[next.step, next.dueAt && `Due ${next.dueAt}`].filter(Boolean).join(". ")}>
      <span className={`block max-md:line-clamp-2 md:truncate ${next.state === "none" ? "text-muted-foreground" : ""}`}>{next.step}</span>
      {next.due && <span className={`block truncate font-medium ${tone}`}>{next.due}</span>}
    </div>
  );
}

export const NO_OWNER = "No owner";
export const NO_OWNER_TONE = "font-medium text-amber-800 dark:text-amber-300";

const chip = "inline-flex max-w-full items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-medium";
const TONES = {
  warn: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200",
  good: "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200",
  plain: "border-border bg-muted text-foreground",
} as const;

const BOARDING: Record<string, { label: string; tone: keyof typeof TONES }> = {
  pending_review: { label: "Waiting for manager review", tone: "warn" },
  submitted: { label: "Boarding submitted", tone: "plain" },
  under_review: { label: "Boarding under review", tone: "plain" },
  approved: { label: "Boarding approved", tone: "good" },
  declined: { label: "Boarding declined", tone: "warn" },
  live: { label: "Live", tone: "good" },
};

/** One status per card: something to fix first, otherwise the latest proposal or boarding news. */
function DealStatus({ deal, warning, retention, proposals, proposalsFailed, proposalsRetrying, onRetryProposals, confirmationFailed }: {
  deal: DealRow; warning: string | null; retention?: string; proposals?: CoBrandedProposal[]; proposalsFailed?: boolean; proposalsRetrying?: boolean;
  onRetryProposals?: (id: number) => void; confirmationFailed?: ConfirmationFailedStatus | null;
}) {
  const [, navigate] = useLocation();
  if (deal.archivedAt) return <span className={`${chip} ${TONES.plain}`} data-testid={`badge-archived-deal-${deal.id}`}><Archive className="h-3 w-3" aria-hidden="true" />{retentionLabel(retention as any)}</span>;
  if (warning) return <span className={`${chip} ${TONES.warn}`} data-testid={`deal-fact-blockers-${deal.id}`}><AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />{warning}</span>;
  if (confirmationFailed && deal.contactId) {
    return (
      <button type="button" className={`${chip} ${TONES.warn}`} data-testid={`badge-confirmation-failed-deal-${deal.id}`}
        onClick={(event) => { event.stopPropagation(); navigate(`/dashboard/contacts/${deal.contactId}#confirmation-status`); }}>
        <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />Confirmation not sent
      </button>
    );
  }
  if (proposals?.some((proposal) => proposal?.status === "accepted")) {
    return <span className={`${chip} ${TONES.good}`} data-testid={`badge-proposal-accepted-${deal.id}`}><FileText className="h-3 w-3" aria-hidden="true" />Proposal accepted</span>;
  }
  const seen = (proposals ?? [])
    .filter((proposal) => proposal?.viewedAt && Date.now() - new Date(proposal.viewedAt).getTime() <= 7 * 86_400_000)
    .sort((a, b) => new Date(b.viewedAt!).getTime() - new Date(a.viewedAt!).getTime())[0];
  if (seen) {
    const fresh = Date.now() - new Date(seen.viewedAt!).getTime() <= 86_400_000;
    const Icon = fresh ? Bell : Eye;
    return (
      <span className={`${chip} ${fresh ? TONES.warn : TONES.plain}`} title={seen.viewCount ? `Proposal viewed ${plural(seen.viewCount, "time")}, last ${formatDistanceToNow(new Date(seen.viewedAt!), { addSuffix: true })}` : undefined}
        data-testid={fresh ? `badge-proposal-alert-${deal.id}` : `badge-proposal-viewed-${deal.id}`}>
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />Proposal viewed {formatDistanceToNow(new Date(seen.viewedAt!), { addSuffix: true })}
      </span>
    );
  }
  if (proposalsFailed) {
    return (
      <span className="flex items-center gap-1">
        <span className={`${chip} ${TONES.plain}`} data-testid={`badge-proposal-unavailable-${deal.id}`}>Proposal status not loaded</span>
        <Button variant="ghost" size="icon" className="relative h-6 w-6 after:absolute after:-inset-2" aria-label="Load the proposal status again" disabled={proposalsRetrying}
          data-testid={`button-retry-proposals-${deal.id}`} onClick={(event) => { event.stopPropagation(); onRetryProposals?.(deal.id); }}>
          {proposalsRetrying ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <RefreshCw className="h-3 w-3" aria-hidden="true" />}
        </Button>
      </span>
    );
  }
  const boarding = BOARDING[deal.boardingStatus ?? ""];
  if (boarding) return <span className={`${chip} ${TONES[boarding.tone]}`} data-testid={`badge-boarding-${deal.id}`}><Clock className="h-3 w-3 shrink-0" aria-hidden="true" />{boarding.label}</span>;
  const idle = dealIdleDays(deal);
  if (idle !== null) return <span className={`${chip} ${TONES.plain}`} data-testid={`badge-stage-age-${deal.id}`}><Clock className="h-3 w-3 shrink-0" aria-hidden="true" />No change for {idle} days</span>;
  return null;
}

export type DealCardContext = {
  /** Tick boxes show only while someone is choosing deals. */
  selecting: boolean;
  selectedIds: Set<number>;
  toggleSelection: (id: number) => void;
  actions: DealActions;
  retention: Record<string, string>;
  proposals: Record<string, CoBrandedProposal[]>;
  proposalsFailed: Record<string, boolean>;
  proposalsRetrying: Record<string, boolean>;
  retryProposals: (id: number) => void;
  confirmationFailed?: Map<number, ConfirmationFailedStatus>;
};

export const DealCard = memo(function DealCard({ deal, context }: { deal: DealRow; context: DealCardContext }) {
  const { listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id, data: { stage: deal.stage } });
  const { title, subtitle } = dealNames(deal);
  const summary = dealSummary(deal);
  const key = String(deal.id);
  // A missing owner is marked on the Owner line itself, so the card does not say it twice.
  const noOwner = summary.warning === NO_OWNER;
  return (
    // The name button is the keyboard and screen-reader way in; the rest of the card is a larger pointer target for it.
    <article ref={setNodeRef} {...listeners} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : deal.archivedAt ? 0.7 : 1 }}
      className="cursor-pointer rounded-md border bg-card p-3 text-xs text-card-foreground shadow-xs hover:border-ring focus-within:border-ring"
      onClick={() => context.actions.open(deal)} data-testid={`card-deal-${deal.id}`}>
      <div className="flex items-start gap-2">
        <button type="button" className="min-w-0 flex-1 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          data-testid={`button-open-deal-${deal.id}`} onClick={(event) => { event.stopPropagation(); context.actions.open(deal); }}>
          <span className="line-clamp-2 text-sm font-semibold leading-5" title={title} data-testid={`text-deal-contact-${deal.id}`}>{title}</span>
          {subtitle && <span className="block truncate text-muted-foreground" title={subtitle} data-testid={`text-deal-company-${deal.id}`}>{subtitle}</span>}
        </button>
        <span className="flex shrink-0 items-center gap-3">
        {context.selecting && <Checkbox aria-label={`Select ${title}`} checked={context.selectedIds.has(deal.id)}
          onCheckedChange={() => context.toggleSelection(deal.id)} onClick={(event) => event.stopPropagation()} data-testid={`checkbox-deal-${deal.id}`} />}
        <DealActionsMenu deal={deal} actions={context.actions} /></span>
      </div>
      <dl className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2 gap-y-0.5" data-testid={`deal-card-facts-${deal.id}`}>
        <dt className="text-muted-foreground">{summary.volume.label}</dt>
        <dd className={`truncate tabular-nums ${summary.volume.kind === "none" ? "text-muted-foreground" : "font-medium"}`} data-testid={`deal-fact-volume-${deal.id}`} title={summary.volume.text}>{summary.volume.text}</dd>
        <dt className="text-muted-foreground">Owner</dt>
        <dd className={`truncate ${noOwner ? NO_OWNER_TONE : summary.owner.state === "none" ? "text-muted-foreground" : ""}`} data-testid={`deal-fact-owner-${deal.id}`} data-state={summary.owner.state} title={summary.owner.email ?? undefined}>{summary.owner.name}</dd>
        <dt className="text-muted-foreground">{summary.next.state === "closed" ? "Status" : "Next step"}</dt>
        <dd className="min-w-0"><NextStepText next={summary.next} dealId={deal.id} /></dd>
      </dl>
      <div className="mt-1.5 empty:hidden">
        <DealStatus deal={deal} warning={noOwner ? null : summary.warning} retention={context.retention[key]} proposals={context.proposals[key]} proposalsFailed={context.proposalsFailed[key]}
          proposalsRetrying={context.proposalsRetrying[key]} onRetryProposals={context.retryProposals}
          confirmationFailed={deal.contactId != null ? context.confirmationFailed?.get(deal.contactId) : undefined} />
      </div>
    </article>
  );
});

export function DealColumn({ stage, colorClass, deals, context, onAddDeal, filtered }: {
  stage: string; colorClass: string; deals: DealRow[]; context: DealCardContext; onAddDeal?: () => void; filtered: boolean;
}) {
  const slug = stage.replace(/\s+/g, "-").toLowerCase();
  const totals = dealVolumeTotals(deals);
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return (
    <section className={`${deals.length ? "w-[272px]" : "w-[132px]"} shrink-0`} aria-label={`${stage}, ${totals.label}`} data-testid={`stage-column-${slug}`}>
      <header className={`mb-1.5 rounded-md border bg-muted py-1 text-foreground md:min-h-[66px] ${deals.length ? "px-3" : "px-2"}`}>
        <div className="flex items-center gap-2">
          <span aria-hidden="true" className={`${colorClass} h-2 w-2 shrink-0 rounded-full`} />
          <h2 className="min-w-0 flex-1 text-sm font-semibold leading-5">{stage}</h2>
          <span className="text-sm font-semibold tabular-nums" data-testid={`badge-count-${slug}`}>{deals.length}</span>
        </div>
        <p className="truncate text-xs text-muted-foreground" data-testid={`text-stage-revenue-${slug}`}>
          {deals.length === 0 ? "No deals" : totals.total === null ? "No volume recorded" : `${compactMoney(totals.total)} a month${totals.withoutVolume ? `, ${totals.withoutVolume} without volume` : ""}`}
        </p>
      </header>
      <SortableContext items={deals.map((deal) => deal.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={`min-h-[160px] space-y-2 rounded-md ${isOver ? "bg-muted/60" : ""}`} data-droppable-stage={stage}>
          {deals.map((deal) => <DealCard key={deal.id} deal={deal} context={context} />)}
          {deals.length === 0 && (
            <div className="flex flex-col items-center gap-2 rounded-md border border-dashed px-2 py-6 text-center text-xs text-muted-foreground" data-testid={`empty-state-${slug}`}>
              <p>{filtered ? "No matches" : "Drop a deal here"}</p>
              {onAddDeal && !filtered && (
                <Button variant="outline" size="sm" onClick={onAddDeal} data-testid={`button-add-deal-${slug}`}><Plus className="h-4 w-4" aria-hidden="true" />New deal</Button>
              )}
            </div>
          )}
        </div>
      </SortableContext>
    </section>
  );
}
