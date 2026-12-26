import { useRef, useState } from "react";
import { Link, useLocation } from "wouter";
import { ChevronDown, MoreHorizontal } from "lucide-react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { apiRequest } from "@/lib/queryClient";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RequestCardFacts, RequestCells, RequestHeadCells, REQUEST_TABLE_CLASS } from "@/components/intake/RequestFacts";
import { ApproveRequestsForm, NEW_REQUESTS_PATH, RejectRequestsForm, requestName } from "./NewRequestDecision";
import { formatAge, formatBusinessDateTime, formatPhone } from "@shared/crm-format";
import { NEW_REQUEST_REJECT_LABELS, type NewRequestPage, type NewRequestRow } from "@shared/new-requests";

const SUBMISSIONS = "/dashboard/intake?tab=forms";
type Decision = { kind: "approve" | "reject"; rows: NewRequestRow[] };

const requestHref = (row: NewRequestRow) => `${SUBMISSIONS}&reviewKind=forms&reviewId=${row.requestId}`;

function Hints({ row }: { row: NewRequestRow }) {
  return (
    <>
      {row.likelySpam && !row.rejectedReason && <Badge variant="outline" className="shrink-0 border-amber-300 bg-amber-100 text-xs text-amber-900 dark:border-amber-700 dark:bg-amber-900/30 dark:text-amber-200" title={row.spamReasons.join(". ")}>Possible spam</Badge>}
      {row.possibleTest && <Badge variant="secondary" className="shrink-0 text-xs">Possible staff test</Badge>}
      {row.dealOnly && <Badge variant="outline" className="shrink-0 text-xs" title="The contact is already approved. Approving here brings its deal into the Pipeline.">Deal not in Pipeline yet</Badge>}
      {row.rejectedReason && <Badge variant="secondary" className="shrink-0 text-xs">{NEW_REQUEST_REJECT_LABELS[row.rejectedReason]}</Badge>}
    </>
  );
}

function RequestActions({ row, canReview, rejected, onDecide }: { row: NewRequestRow; canReview: boolean; rejected: boolean; onDecide: (decision: Decision) => void }) {
  const name = requestName(row);
  return (
    <div className="flex shrink-0 items-center gap-1" onClick={(event) => event.stopPropagation()}>
      {canReview && !(rejected && row.rejectedReason === "test") && (
        <Button size="sm" variant="outline" className="min-h-11 whitespace-nowrap md:min-h-9" aria-label={`Approve and assign ${name}`} onClick={() => onDecide({ kind: "approve", rows: [row] })} data-testid={`button-approve-request-${row.shortRef}`}>
          {rejected ? "Approve after all" : "Approve and assign"}
        </Button>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-11 w-11 md:h-9 md:w-9" aria-label={`More actions for ${name}`}><MoreHorizontal className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {canReview && <DropdownMenuItem asChild><Link href={requestHref(row)}>Open request</Link></DropdownMenuItem>}
          <DropdownMenuItem asChild><Link href={`/dashboard/contacts/${row.contactId}`}>Open contact</Link></DropdownMenuItem>
          {canReview && !rejected && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive" onSelect={() => onDecide({ kind: "reject", rows: [row] })}>Reject…</DropdownMenuItem></>}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** Two quiet lines per lead: who, then how to reach them and what they said. */
function CompactRow({ row, ...actions }: { row: NewRequestRow; canReview: boolean; onDecide: (decision: Decision) => void }) {
  const facts = [row.phone ? formatPhone(row.phone) : null, row.email, row.statedVolume ?? "Volume not recorded", row.source].filter(Boolean).join(" · ");
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:flex-nowrap md:py-1" data-testid={`new-request-${row.shortRef}`}>
      <div className="min-w-0 flex-1 basis-full md:basis-auto">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm md:flex-nowrap">
          <span className="min-w-0 break-words font-medium md:truncate" title={requestName(row)}>{requestName(row)}</span>
          {row.businessName && row.contactName && <span className="min-w-0 break-words text-muted-foreground md:truncate" title={row.contactName}>{row.contactName}</span>}
          <Hints row={row} />
        </div>
        <p className="break-words text-sm text-muted-foreground md:truncate" title={facts}>{facts}</p>
      </div>
      <span className="shrink-0 text-sm text-muted-foreground" title={`Received ${formatBusinessDateTime(row.createdAt)}`}>{formatAge(row.createdAt)} ago</span>
      <div className="ml-auto"><RequestActions row={row} rejected={false} {...actions} /></div>
    </li>
  );
}

function FullList({ rows, canReview, rejected, selected, onToggle, onToggleAll, onDecide }: {
  rows: NewRequestRow[]; canReview: boolean; rejected: boolean; selected: ReadonlySet<string>;
  onToggle: (id: string) => void; onToggleAll: () => void; onDecide: (decision: Decision) => void;
}) {
  const [, navigate] = useLocation();
  const mobile = useIsMobile(1280);
  const selectable = canReview && !rejected;
  const check = (row: NewRequestRow) => (
    <label className="grid h-11 w-8 shrink-0 cursor-pointer place-items-center lg:h-9 lg:w-4" onClick={(event) => event.stopPropagation()}>
      <Checkbox checked={selected.has(row.requestId)} onCheckedChange={() => onToggle(row.requestId)} aria-label={`Select ${requestName(row)}`} />
    </label>
  );
  if (mobile) return (
    <ul className="divide-y" data-testid="new-requests-cards">
      {rows.map((row) => (
        <li key={row.requestId} className="flex gap-1 p-3" data-testid={`new-request-${row.shortRef}`}>
          {selectable && check(row)}
          <div className="min-w-0 flex-1 space-y-3">
            <RequestCardFacts row={row} badges={(row.likelySpam || row.possibleTest || row.dealOnly || row.rejectedReason) ? <Hints row={row} /> : undefined} />
            {row.likelySpam && <p className="text-sm text-amber-800 dark:text-amber-300">{row.spamReasons.join(". ")}.</p>}
            <RequestActions row={row} canReview={canReview} rejected={rejected} onDecide={onDecide} />
          </div>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="crm-dense-worklist" data-testid="new-requests-table">
      <Table className={REQUEST_TABLE_CLASS}>
        <TableHeader><TableRow>
          {selectable && <TableHead className="w-10"><Checkbox checked={rows.every((row) => selected.has(row.requestId))} onCheckedChange={onToggleAll} aria-label="Select all requests on this page" /></TableHead>}
          <RequestHeadCells />
          <TableHead className="w-[210px]"><span className="sr-only">Actions</span></TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.requestId} className={canReview ? "cursor-pointer" : undefined} onClick={canReview ? () => navigate(requestHref(row)) : undefined} data-testid={`new-request-${row.shortRef}`}>
              {selectable && <TableCell>{check(row)}</TableCell>}
              <RequestCells row={row} badges={<Hints row={row} />} />
              <TableCell><RequestActions row={row} canReview={canReview} rejected={rejected} onDecide={onDecide} /></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/**
 * Website leads that nobody has approved yet. Until then their contact and deal stay out of the Pipeline, revenue figures
 * and outreach, so this lane is where they are seen and decided. "pipeline" is the short version above the board; "page" is
 * the full queue in Submissions.
 */
export function NewRequestsLane({ variant }: { variant: "pipeline" | "page" }) {
  const compact = variant === "pipeline";
  const mobile = useIsMobile();
  // Above the board a phone has room for one lead; the rest are one tap away.
  const size = compact ? (mobile ? 1 : 3) : mobile ? 10 : 25;
  const [open, setOpen] = useState(true);
  const [rejected, setRejected] = useState(false);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [decision, setDecision] = useState<Decision | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // The row that was decided is gone, so the keyboard carries on from the result instead of the top of the page.
  const resultRef = useRef<HTMLDivElement>(null);
  const requests = useCrmQuery<NewRequestPage>({
    queryKey: [NEW_REQUESTS_PATH, rejected ? "rejected" : "waiting", size, page],
    queryFn: async ({ signal }) => (await apiRequest("GET", `${NEW_REQUESTS_PATH}?${new URLSearchParams({ limit: String(size), offset: String(page * size), view: rejected ? "rejected" : "waiting" })}`, undefined, undefined, signal)).json(),
  });
  const data = requests.data;
  const rows = data?.data ?? [];
  const canReview = data?.canReview ?? false;
  const show = (next: { page?: number; rejected?: boolean }) => { setSelected(new Set()); setMessage(null); setPage(next.page ?? 0); if (next.rejected !== undefined) setRejected(next.rejected); };
  const finish = (text: string) => { setDecision(null); setSelected(new Set()); setPage(0); setMessage(text); };
  const chosen = rows.filter((row) => selected.has(row.requestId));

  // The board needs its space back when there is nothing to decide.
  if (compact && !requests.isLoading && !requests.isError && !data?.total && !message) return null;

  const title = rejected ? `Rejected requests${data ? ` (${data.total})` : ""}` : `New requests to review${data ? ` (${data.total})` : ""}`;
  return (
    <section className={`min-w-0 overflow-hidden rounded-lg border bg-card text-card-foreground ${compact ? "mb-3" : ""}`} aria-label={rejected ? "Rejected requests" : "New requests to review"} data-testid="new-requests-lane">
      <div className={`flex items-center gap-x-2 gap-y-1 border-b px-4 py-1 ${compact ? "" : "flex-wrap"}`}>
        <h2 className="mr-auto min-w-0 text-base font-semibold" data-testid="text-new-requests-title">{title}</h2>
        {compact ? (
          <>
            {(data?.total ?? 0) > size && canReview && <Link href={SUBMISSIONS} className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium underline underline-offset-4 md:min-h-9">Review all {data!.total}</Link>}
            <Button size="sm" variant="ghost" className="min-h-11 gap-1 px-1 md:min-h-9 md:px-3" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Hide" : "Show"}<ChevronDown className={`h-4 w-4 ${open ? "rotate-180" : ""}`} aria-hidden /></Button>
          </>
        ) : canReview && (
          <>
            {chosen.length > 0 && (
              <>
                <Button size="sm" className="min-h-11 md:min-h-9" onClick={() => setDecision({ kind: "approve", rows: chosen })} data-testid="button-review-selected">Review {chosen.length} selected</Button>
                <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={() => setDecision({ kind: "reject", rows: chosen })}>Reject selected…</Button>
              </>
            )}
            <Button size="sm" variant="ghost" className="min-h-11 md:min-h-9" onClick={() => show({ rejected: !rejected })} data-testid="button-toggle-rejected">{rejected ? "Back to waiting" : "Show rejected"}</Button>
          </>
        )}
      </div>
      {message && (
        <div role="status" tabIndex={-1} ref={resultRef} className="flex flex-wrap items-center gap-x-3 border-b bg-muted/50 px-4 py-2 text-sm" data-testid="text-new-requests-result">
          <span className="min-w-0 break-words">{message}</span>
          <button type="button" className="min-h-11 underline underline-offset-4 md:min-h-0" onClick={() => setMessage(null)}>Dismiss</button>
        </div>
      )}
      {(!compact || open) && (requests.isLoading ? (
        <div className="space-y-2 p-4" role="status" aria-label="Loading new requests">{Array.from({ length: compact ? 1 : 4 }, (_, index) => <Skeleton key={index} className="h-11" />)}</div>
      ) : requests.isError ? (
        <div className="flex flex-wrap items-center gap-3 p-4 text-sm" role="alert"><span>New requests could not be loaded, so there may be leads waiting.</span><Button size="sm" variant="outline" className="min-h-11 md:min-h-9" onClick={() => void requests.refetch()}>Try again</Button></div>
      ) : !rows.length ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{rejected ? "No requests have been rejected." : "No new leads are waiting for approval. New website requests appear here first."}</p>
      ) : compact ? (
        <ul className="divide-y">{rows.map((row) => <CompactRow key={row.requestId} row={row} canReview={canReview} onDecide={setDecision} />)}</ul>
      ) : (
        <FullList rows={rows} canReview={canReview} rejected={rejected} selected={selected} onDecide={setDecision}
          onToggle={(id) => setSelected((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; })}
          onToggleAll={() => setSelected(rows.every((row) => selected.has(row.requestId)) ? new Set() : new Set(rows.map((row) => row.requestId)))} />
      ))}
      {!compact && data && data.total > size && (
        <nav aria-label="New request pages" className="flex items-center justify-between gap-3 border-t px-4 py-2 text-sm">
          <span className="text-muted-foreground">{page * size + 1}–{Math.min(data.total, (page + 1) * size)} of {data.total}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" disabled={page === 0} onClick={() => show({ page: page - 1 })}>Previous</Button>
            <Button size="sm" variant="outline" className="min-h-11 md:min-h-9" disabled={(page + 1) * size >= data.total} onClick={() => show({ page: page + 1 })}>Next</Button>
          </div>
        </nav>
      )}
      <Dialog open={!!decision} onOpenChange={(next) => { if (!next) setDecision(null); }}>
        <DialogContent onCloseAutoFocus={(event) => { if (resultRef.current) { event.preventDefault(); resultRef.current.focus(); } }} className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0" data-testid="dialog-new-request-decision">
          <DialogHeader className="shrink-0 border-b px-5 py-4 pr-14 text-left">
            <DialogTitle>{decision?.kind === "reject" ? "Reject" : "Approve and assign"}{(decision?.rows.length ?? 0) > 1 ? ` ${decision!.rows.length} requests` : " request"}</DialogTitle>
            <DialogDescription>{decision?.kind === "reject" ? "The request leaves the queue. Nothing is deleted." : "Check what changes, choose the owner, then approve."}</DialogDescription>
          </DialogHeader>
          {decision?.kind === "approve" && <ApproveRequestsForm ids={decision.rows.map((row) => row.requestId)} onDone={finish} onCancel={() => setDecision(null)} />}
          {decision?.kind === "reject" && <RejectRequestsForm rows={decision.rows} onDone={finish} onCancel={() => setDecision(null)} />}
        </DialogContent>
      </Dialog>
    </section>
  );
}
