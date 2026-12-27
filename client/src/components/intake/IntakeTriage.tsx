import { Link as DashboardLink } from "wouter";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useUrlParam } from "@/hooks/use-url-param";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { IntakeRecordActions, intakeDeliveryStateLabel, type IntakeKind } from "./IntakeRecordActions";

type TriageRow = {
  id: string;
  name: string | null;
  status: string;
  received_at: string;
  owner: string | null;
  due_at: string | null;
  response_due_at?:string|null;response_overdue?:boolean;
  deadline_open: boolean;
  receipt_state: string | null;
  staff_alert_state: string | null;
  staff_alert_waiting?: boolean | null;
  meta_issue?: "intake" | "unlinked" | null;
  task_id: number | null;
};
const views = [
  { key: "attention", label: "Needs attention" }, { key: "unassigned", label: "Unassigned" },
  { key: "due_today", label: "Due today" }, { key: "overdue", label: "Overdue" },
  { key:"response_overdue",label:"Response overdue" },
  { key: "delivery", label: "Delivery issues" }, { key: "recent", label: "Recent" },
  { key: "tests", label: "Staff tests" },
] as const;

const deadlineFormat = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/New_York",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZoneName: "short",
});

export function IntakeTriage({ kind }: { kind: IntakeKind }) {
  const [view, setView] = useUrlParam<typeof views[number]["key"]>("intakeQueue", "attention", raw => views.find(item => item.key === raw)?.key);
  // Website requests keep their tests in the Staff tests tab beside this queue.
  const shown = kind === "forms" ? views.filter(item => item.key !== "tests" || view === "tests") : views;
  const path = `/api/intake-center/triage/${kind}`;
  const triage = useCrmQuery<TriageRow[]>({
    queryKey: [path, view],
    queryFn: async ({ signal }) => (await apiRequest("GET", `${path}?view=${view}`, undefined, undefined, signal)).json(),
  });
  return (
    <section className="liberty-triage min-w-0 overflow-hidden rounded-xl border bg-card" aria-labelledby={`intake-triage-${kind}`}>
      <div className="border-b bg-muted/40 px-4 py-3 text-foreground sm:px-5">
        <h3 id={`intake-triage-${kind}`} className="font-semibold tracking-tight">
          {kind === "merchant_referrals" ? "Merchant referral follow-up" : "Follow-up queue"}
        </h3>
      </div>
      <div className="p-4 sm:p-5">
      <label className="flex items-center gap-3 text-sm font-medium sm:hidden">View
        <select className="min-w-0 flex-1 rounded-lg border bg-card px-3" value={view} onChange={e=>{
          const next = views.find(item=>item.key===e.target.value);
          if (next) setView(next.key);
        }}>{shown.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select>
      </label>
      <div className="hidden sm:flex flex-wrap gap-1 rounded-lg bg-muted/40 p-1" role="group" aria-label="Filter follow-up">
        {shown.map(item => <Button key={item.key} size="sm" variant={view === item.key ? "default" : "ghost"}
          aria-pressed={view === item.key} className="min-h-11" onClick={() => setView(item.key)}>{item.label}</Button>)}
      </div>
      {triage.isLoading ? <Skeleton className="mt-3 h-24" /> : triage.isError ? (
        <CrmDataState state="unavailable" message="Follow-up status could not be loaded." onRetry={() => void triage.refetch()} />
      ) : !triage.data?.length ? (
        <p className="mt-3 text-sm text-muted-foreground">{view === "attention" ? "Nothing needs attention right now." : "Nothing matches this filter."}</p>
      ) : (
        <ul className="mt-2 divide-y" data-testid="intake-triage">
          {triage.data.map(row => {
            const due = row.due_at ? Date.parse(row.due_at) : NaN;
            const missed = row.deadline_open && due < Date.now();
            return (
              <li key={row.id} className="grid gap-3 py-3 text-sm sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.1fr)_auto] xl:items-center">
                <div className="min-w-0">
                  <p className="break-words font-medium">{row.name || "Submission"}</p>
                  <p className="text-muted-foreground">{plainLabel(row.status)}</p>
                </div>
                <div className="min-w-0">
                  <p className="break-words">{row.owner || "Unassigned"}</p>
                  <p className="text-muted-foreground">{Number.isFinite(due) ? `Due ${deadlineFormat.format(due)}` : "No due date"}</p>
                  {row.response_due_at&&<p className="text-muted-foreground">Response target {deadlineFormat.format(Date.parse(row.response_due_at))}</p>}
                  {row.response_overdue&&<Badge variant="destructive">Response overdue</Badge>}
                  {row.meta_issue && <p className="text-destructive">{row.meta_issue === "intake" ? "Meta intake incomplete" : "HighLevel contact not linked"}</p>}
                  {missed && <Badge variant="destructive" className="mt-1">Deadline missed</Badge>}
                </div>
                <details className="text-muted-foreground" open={row.staff_alert_waiting || ["failed", "uncertain"].includes(row.staff_alert_state ?? "") || undefined}>
                  <summary className="cursor-pointer py-2 font-medium">Email status</summary>
                  <p>Confirmation email · {row.receipt_state ? intakeDeliveryStateLabel(row.receipt_state) : "None sent"}</p>
                  <p>Staff alert · {row.staff_alert_waiting ? "Not sent yet" : row.staff_alert_state ? intakeDeliveryStateLabel(row.staff_alert_state) : "None sent"}</p>
                </details>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 xl:flex-col xl:items-end">
                  <IntakeRecordActions kind={kind} id={row.id} label="Review" />
                  {row.task_id && <DashboardLink className="inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4"
                    href={`/dashboard/tasks-appointments?tab=tasks&taskId=${row.task_id}`}>Open task</DashboardLink>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      </div>
    </section>
  );
}
