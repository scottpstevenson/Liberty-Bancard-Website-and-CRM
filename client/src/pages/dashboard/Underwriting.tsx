import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link, Redirect, useSearch } from "wouter";
import type { MerchantApplication } from "@shared/schema";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { OperationsTaskContext } from "@/components/crm/OperationsTaskContext";
import { RecordClassBadge } from "@/components/crm/RecordClass";
import { SelectedApplication } from "@/components/applications/SelectedApplication";
import { useSelectedApplication } from "@/components/applications/use-selected-application";
import { PageTitle } from "@/components/ui/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PAGE_SIZE = 50;
const VIEWS = [
  { value: "waiting", label: "To decide", empty: "No merchant is waiting for a decision", hint: "An application appears here as soon as a merchant submits it." },
  { value: "approved", label: "Approved", empty: "No merchant has been approved yet", hint: "Merchants you approve are listed here." },
  { value: "declined", label: "Declined", empty: "No merchant has been declined", hint: "Merchants you decline are listed here with the reason." },
] as const;

/** Applicants type amounts freely: a plain number is formatted, anything else is shown as written. */
const volume = (value: string | null) => !value ? "Not given" : /^[$\d,.\s]+$/.test(value) ? formatMoney(value.replace(/[$,\s]/g, "")) : value;

/** Where Liberty approves or declines a merchant. Statement checks before a proposal are on Statement Analysis. */
export default function UnderwritingPage() {
  const search = useSearch(), params = new URLSearchParams(search);
  const selection = useSelectedApplication();
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("waiting");
  const [term, setTerm] = useState(""), [page, setPage] = useState(0), [showHidden, setShowHidden] = useState(false);
  useEffect(() => setPage(0), [view, term, showHidden]);
  const list = useQuery<{ applications: MerchantApplication[]; total: number; hiddenByRecordClass?: number }>({
    queryKey: ["/api/merchant-applications", "underwriting", view, term, page, showHidden],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const query = new URLSearchParams({ status: view, limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), recordScope: showHidden ? "all" : "production", ...(term.trim() ? { search: term.trim() } : {}) });
      const res = await fetch(`/api/merchant-applications?${query}`, { credentials: "include" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
  });
  const rows = list.data?.applications ?? [], total = list.data?.total ?? 0, hidden = list.data?.hiddenByRecordClass ?? 0;
  useEffect(() => { if (list.data && !rows.length && total > 0 && page > 0) setPage(Math.ceil(total / PAGE_SIZE) - 1); }, [list.data]);

  // Older links opened the statement checks here.
  if (params.has("underwritingView")) {
    params.set("statementView", "checks");
    return <Redirect to={`/dashboard/statement-review?${params}`} replace />;
  }
  if (selection.id !== null) return <SelectedApplication selection={selection} mode="underwriting" />;

  const task = params.get("operationsTask"), company = params.get("operationsCompany"), record = /^[1-9]\d{0,9}$/;
  const current = VIEWS.find((v) => v.value === view)!;
  return (
    <CrmPage className="space-y-4" data-testid="page-underwriting">
      {task && record.test(task) && <OperationsTaskContext key={task} taskId={Number(task)} companyId={company && record.test(company) ? Number(company) : undefined} underwriting />}
      <div>
        <PageTitle className="text-2xl font-semibold tracking-tight" data-testid="heading-underwriting">Underwriting</PageTitle>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Approve or decline merchants. Nothing goes to the processor until Liberty approves. Checking statements before a proposal is in <Link href="/dashboard/statement-review?statementView=checks" className="underline underline-offset-4">Statement Analysis</Link>.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={view} onValueChange={(next) => setView(next as typeof view)}>
          <TabsList data-testid="tabs-underwriting">{VIEWS.map((v) => <TabsTrigger key={v.value} value={v.value} data-testid={`tab-underwriting-${v.value}`}>{v.label}{v.value === view && list.data ? ` (${total})` : ""}</TabsTrigger>)}</TabsList>
        </Tabs>
        <Input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by business name or email" aria-label="Search merchants by business name or email" className="min-h-11 w-full sm:max-w-xs" data-testid="input-search-underwriting" />
      </div>
      {list.isError ? <CrmDataState state="unavailable" message="The merchants could not be loaded, so some may be waiting." onRetry={() => void list.refetch()} />
        : list.isLoading ? <div className="space-y-2">{[1, 2, 3].map((n) => <Skeleton key={n} className="h-16 w-full" />)}</div>
        : rows.length === 0 ? (
          <div className="rounded-lg border bg-card p-6 text-center" data-testid="text-underwriting-empty">
            <p className="font-medium">{term ? "No merchant matches this search" : current.empty}</p>
            {!term && <p className="mt-1 text-sm text-muted-foreground">{current.hint}</p>}
          </div>
        ) : (
          <ul className="divide-y rounded-lg border bg-card" data-testid="list-underwriting">
            {rows.map((app) => {
              const business = app.legalBusinessName || app.dba || "Business name not recorded";
              const when = view === "approved" ? app.approvedAt && `Approved ${formatBusinessDate(app.approvedAt)}` : view === "declined" ? app.declinedAt && `Declined ${formatBusinessDate(app.declinedAt)}` : app.submittedAt && `Submitted ${formatBusinessDate(app.submittedAt)}`;
              return (
                <li key={app.id}>
                  <button type="button" onClick={() => selection.open(app)} className="flex min-h-16 w-full flex-wrap items-center justify-between gap-x-6 gap-y-1 px-4 py-3 text-left hover:bg-muted/50" data-testid={`row-underwriting-${app.id}`}>
                    <span className="min-w-0 flex-1 basis-60">
                      <span className="block break-words font-medium">{business}<RecordClassBadge recordClass={(app as any).contactRecordClass} className="ml-2 align-middle" /></span>
                      <span className="block text-sm text-muted-foreground">{[app.vertical, `Monthly card sales: ${volume(app.estimatedMonthlyVolume as string | null)}`].filter(Boolean).join(". ")}</span>
                      {view === "declined" && app.declineReason && <span className="block text-sm">Reason: {app.declineReason}</span>}
                    </span>
                    <span className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
                      {view === "waiting" && <Badge variant="outline">{app.underwritingStatus === "documents_needed" ? "Waiting for the merchant" : app.status === "submitted" ? "New" : "In review"}</Badge>}
                      <span>{when || "Date not recorded"}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      {!list.isError && total > PAGE_SIZE && (
        <div className="flex items-center justify-between gap-2" data-testid="pager-underwriting">
          <span className="text-sm text-muted-foreground">Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}</span>
          <div className="flex gap-2">
            <Button variant="outline" className="min-h-11" disabled={page <= 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button variant="outline" className="min-h-11" disabled={(page + 1) * PAGE_SIZE >= total} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </div>
      )}
      {!list.isError && (hidden > 0 || showHidden) && (
        <p className="text-sm text-muted-foreground" data-testid="underwriting-record-scope">
          {showHidden ? "Showing test, archived and unreviewed contacts too." : `${plural(hidden, "application")} hidden: a test, archived or unreviewed contact.`}
          <Button variant="ghost" size="sm" className="min-h-11 px-2 underline underline-offset-4" onClick={() => setShowHidden(!showHidden)}>{showHidden ? "Hide them" : "Show them"}</Button>
        </p>
      )}
    </CrmPage>
  );
}
