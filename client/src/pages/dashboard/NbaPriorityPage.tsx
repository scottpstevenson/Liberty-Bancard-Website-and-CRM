import { useState } from "react";
import { useLocation, Link } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { nbaPriorityResponseSchema, type NbaPriorityFilter, type NbaPriorityItem, type NbaPriorityResponse } from "@shared/nba-priority";
import { formatBusinessDateTime, formatDurationMinutes, formatMoney, plural } from "@shared/crm-format";
import { apiRequest } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { plainLabel } from "@/lib/plain-label";
import { CrmDataTable, CrmPage, CrmPageHeader, type CrmDataColumn } from "@/components/crm/CrmPresentation";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { useToast } from "@/hooks/use-toast";

const PAGE_SIZE = 50;
const VIEWS: Array<{ value: "all" | NbaPriorityFilter; label: string; empty: string }> = [
  { value: "all", label: "All open actions", empty: "No recommended actions right now. New ones appear here as contacts move through the sales process. Your tasks and replies are on Home." },
  { value: "highest_value", label: "Highest value", empty: "No open action has a recorded monthly value." },
  { value: "overdue", label: "Overdue", empty: "Nothing is overdue." },
  { value: "human_required", label: "Needs a person", empty: "No open action is waiting for a person." },
  { value: "at_risk", label: "At-risk merchants", empty: "No merchant is flagged at risk." },
];
const URGENCY: Record<string, { label: string; className: string }> = {
  critical: { label: "Critical", className: "border-red-300 text-red-800 dark:border-red-800 dark:text-red-300" },
  high: { label: "High", className: "border-amber-300 text-amber-800 dark:border-amber-800 dark:text-amber-300" },
  normal: { label: "Normal", className: "" },
  low: { label: "Low", className: "text-muted-foreground" },
};
const CHANNEL: Record<string, string> = { email: "email", sms: "text message", call: "phone", phone: "phone", voice: "phone", meeting: "meeting" };

const personName = (item: NbaPriorityItem) => [item.firstName, item.lastName].filter(Boolean).join(" ") || item.companyName || item.email || "Name not recorded";
const minutesUntil = (dueAt: string) => (new Date(dueAt).getTime() - Date.now()) / 60_000;
const dueText = (dueAt: string | null) => {
  if (!dueAt) return "No due date";
  const minutes = minutesUntil(dueAt);
  return minutes < 0 ? `${formatDurationMinutes(minutes)} overdue` : `Due in ${formatDurationMinutes(minutes).toLowerCase()}`;
};

function Due({ item }: { item: NbaPriorityItem }) {
  const overdue = item.dueAt !== null && minutesUntil(item.dueAt) < 0;
  return <span className={overdue ? "font-medium text-destructive" : undefined} title={item.dueAt ? formatBusinessDateTime(item.dueAt) : undefined}>{dueText(item.dueAt)}</span>;
}
function Urgency({ value }: { value: string }) {
  const urgency = URGENCY[value] ?? { label: plainLabel(value), className: "" };
  return <Badge variant="outline" className={urgency.className}>{urgency.label}</Badge>;
}

export default function NbaPriorityPage() {
  const { toast } = useToast();
  const pause = useOutboundPauseObservation();
  const qc = useQueryClient();
  const [, navigate] = useLocation();
  const [view, setView] = useState<(typeof VIEWS)[number]["value"]>("all");
  const [page, setPage] = useState(0);

  const queue = useCrmQuery<NbaPriorityResponse>({
    queryKey: ["/api/nba/priority", view, page],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(page * PAGE_SIZE), ...(view === "all" ? {} : { filter: view }) });
      return nbaPriorityResponseSchema.parse(await (await apiRequest("GET", `/api/nba/priority?${params}`, undefined, undefined, signal)).json());
    },
    refetchInterval: 60_000,
  });
  const data = queue.data;

  const executeMutation = useMutation({
    mutationFn: (contactId: number) => {
      if (pause.blocked) throw new Error(pause.reason);
      return apiRequest("POST", `/api/contacts/${contactId}/nba/execute`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["/api/nba/priority"] });
      toast({ title: "Action marked as done" });
    },
    onError: (error) => toast({ title: "Action was not completed", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const dismissMutation = useMutation({
    mutationFn: (contactId: number) => apiRequest("POST", `/api/contacts/${contactId}/nba/dismiss`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["/api/nba/priority"] });
      toast({ title: "Recommendation dismissed" });
    },
    onError: (error) => toast({ title: "Recommendation was not dismissed", description: humanErrorMessage(error), variant: "destructive" }),
  });

  const actions = (item: NbaPriorityItem) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="sm" className="min-h-11 md:min-h-9" aria-label={`Actions for ${personName(item)}`}>Actions</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-w-xs">
        <DropdownMenuItem asChild><Link href={`/dashboard/contacts/${item.contactId}`}>Open contact</Link></DropdownMenuItem>
        <DropdownMenuItem disabled={pause.blocked || executeMutation.isPending} onSelect={() => executeMutation.mutate(item.contactId)}>Mark as done</DropdownMenuItem>
        <DropdownMenuItem disabled={dismissMutation.isPending} onSelect={() => dismissMutation.mutate(item.contactId)}>Dismiss</DropdownMenuItem>
        {pause.blocked && <p className="px-2 py-1.5 text-xs text-muted-foreground">Marking as done is off while outreach is paused.</p>}
      </DropdownMenuContent>
    </DropdownMenu>
  );
  const details = (item: NbaPriorityItem) => [item.channel && `By ${CHANNEL[item.channel.toLowerCase()] ?? plainLabel(item.channel).toLowerCase()}`, item.humanRequired && "Needs a person"].filter(Boolean).join(". ");

  const columns: Array<CrmDataColumn<NbaPriorityItem>> = [
    { id: "contact", label: "Contact", render: (item) => (
      <div className="w-[190px] xl:w-[220px]"><Link href={`/dashboard/contacts/${item.contactId}`} className="block truncate font-medium hover:underline">{personName(item)}</Link>
        <span className="block truncate text-xs text-muted-foreground">{item.companyName ?? plainLabel(item.lifecycleState)}</span></div>
    ) },
    { id: "action", label: "Recommended action", render: (item) => (
      <div className="w-[300px] 2xl:w-[460px]"><span className="block truncate font-medium">{plainLabel(item.actionType)}{details(item) && <span className="font-normal text-muted-foreground"> · {details(item)}</span>}</span>
        {item.explanation && <span className="block truncate text-xs text-muted-foreground" title={item.explanation}>{item.explanation}</span>}</div>
    ) },
    { id: "due", label: "Due", cellClassName: "whitespace-nowrap", render: (item) => <Due item={item} /> },
    { id: "urgency", label: "Urgency", render: (item) => <Urgency value={item.urgency} /> },
    { id: "value", label: "Monthly value", cellClassName: "whitespace-nowrap", render: (item) => formatMoney(item.opportunityValueCents === null ? null : item.opportunityValueCents / 100) },
    { id: "actions", label: "Actions", render: actions },
  ];
  const current = VIEWS.find((option) => option.value === view)!;
  const lastPage = data ? Math.max(0, Math.ceil(data.total / PAGE_SIZE) - 1) : 0;

  return (
    <CrmPage className="space-y-4">
      <CrmPageHeader title="Next best action" description={data ? plural(data.total, "open action") : undefined}
        primaryAction={<ReadAge asOf={data?.asOf} refreshing={queue.isFetching} failed={queue.isError} onRefresh={() => void queue.refetch()} />} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Select value={view} onValueChange={(value) => { setView(value as typeof view); setPage(0); }}>
          <SelectTrigger className="min-h-11 w-56" aria-label="View" data-testid="select-nba-view"><SelectValue /></SelectTrigger>
          <SelectContent>{VIEWS.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}</SelectContent>
        </Select>
        {data && data.total > 0 && (
          <p className="text-sm text-muted-foreground" data-testid="nba-urgency-counts">
            {data.urgency.critical} critical, {data.urgency.high} high, {data.urgency.normal} normal, {data.urgency.low} low
          </p>
        )}
        <p role="status" className="text-xs text-muted-foreground" data-testid="nba-pause-reason">{pause.blocked ? "Outreach is paused, so actions cannot be marked as done here." : ""}</p>
      </div>

      {!data ? (
        queue.isError
          ? <ReadProblem error={queue.error} subject="Recommended actions" onRetry={() => void queue.refetch()} retrying={queue.isFetching} testId="nba-problem" />
          : <div className="space-y-2" role="status" aria-label="Loading recommended actions">{[1, 2, 3, 4, 5].map((n) => <div key={n} className="h-14 animate-pulse rounded-md bg-muted" />)}</div>
      ) : data.items.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground" data-testid="nba-empty">{current.empty}</div>
      ) : (
        <CrmDataTable<NbaPriorityItem> rows={data.items} columns={columns} caption="Recommended actions" testId="nba"
          onRowClick={(item) => navigate(`/dashboard/contacts/${item.contactId}`)}
          mobileCard={(item) => (
            <div className="space-y-2 p-1" data-testid={`nba-card-${item.id}`}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0"><Link href={`/dashboard/contacts/${item.contactId}`} className="block truncate font-medium">{personName(item)}</Link>
                  <p className="text-xs text-muted-foreground">{item.companyName ?? plainLabel(item.lifecycleState)}</p></div>
                <Urgency value={item.urgency} />
              </div>
              <p className="text-sm font-medium">{plainLabel(item.actionType)}</p>
              {item.explanation && <p className="text-sm text-muted-foreground">{item.explanation}</p>}
              <div className="flex items-center justify-between gap-2 text-sm"><Due item={item} />{actions(item)}</div>
            </div>
          )} />
      )}
      {data && data.total > PAGE_SIZE && (
        <nav className="flex items-center justify-between gap-2 text-sm" aria-label="Pages">
          <Button variant="outline" className="min-h-11" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
          <span className="text-muted-foreground">Page {page + 1} of {lastPage + 1}</span>
          <Button variant="outline" className="min-h-11" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </nav>
      )}
    </CrmPage>
  );
}
