import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { PersonAvatar } from "@/components/crm/PersonAvatar";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useUrlParam } from "@/hooks/use-url-param";
import { taskSelectionHref } from "@/lib/crm-destination-state";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";
import {
  submissionHome, submissionKindLabels, submissionTypeLabels, submissionTypes, submissionViewLabels, submissionViews,
  type SubmissionPage, type SubmissionRow, type SubmissionType, type SubmissionView,
} from "@shared/submissions";
import { IntakeRecordActions } from "./IntakeRecordActions";

const selectClass = "min-h-11 min-w-0 rounded-md border bg-background px-3 text-base md:min-h-9 md:text-sm";
const oneOf = <T extends string>(values: readonly T[]) => (raw: string) => (values as readonly string[]).includes(raw) ? raw as T : undefined;
const REPLACE = { history: "replace" } as const;

function status(row: SubmissionRow) {
  if (row.kind === "forms" && row.status === "claimed") return "Received";
  return row.status ? plainLabel(row.status) : "Not recorded";
}

function Row({ row }: { row: SubmissionRow }) {
  const home = row.is_new ? null : submissionHome(row);
  return (
    <li className="grid gap-x-4 gap-y-2 px-4 py-3 text-sm md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-center" data-testid={`submission-${row.kind}-${row.id}`}>
      <div className="min-w-0">
        <p className="break-words font-medium">{row.about && row.kind !== "forms" ? row.about : row.name || "No name given"}</p>
        <p className="break-words text-muted-foreground">
          {row.kind === "forms" ? row.about ?? submissionKindLabels.forms : submissionKindLabels[row.kind]}{row.about && row.kind !== "forms" && row.name ? ` from ${row.name}` : ""}
        </p>
        {row.stated_volume && <p className="break-words text-muted-foreground">Card volume: {row.stated_volume}</p>}
        {row.is_new && row.deal_waiting && <Badge variant="outline" className="mt-1 text-xs" title="The contact is already approved. Approving this request brings its deal into the Pipeline.">Deal not in Pipeline yet</Badge>}
      </div>
      <div className="min-w-0">
        <p>{status(row)}</p>
        <p className="text-muted-foreground"><time dateTime={row.received_at} title={formatBusinessDateTime(row.received_at)}>Received {formatBusinessDate(row.received_at)}</time></p>
      </div>
      <div className="flex min-w-0 items-center gap-2">
        {row.owner && <PersonAvatar name={row.owner_name ?? row.owner} size="sm" />}
        <div className="min-w-0">
          <p className="break-words">{row.owner_name ?? "Nobody yet"}</p>
          {row.overdue ? <Badge variant="destructive">Overdue</Badge> : row.response_overdue ? <Badge variant="destructive">Reply overdue</Badge>
            : row.is_new && row.due_at ? <p className="text-muted-foreground">Due {formatBusinessDate(row.due_at)}</p> : null}
          {row.meta_issue && <p className="text-destructive">{row.meta_issue === "intake" ? "Meta intake incomplete" : "HighLevel contact not linked"}</p>}
          {row.email_problem && <p className="text-destructive">Email not sent</p>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 md:justify-end">
        {home && <Link className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4 md:min-h-9" href={home.href}>Open in {home.label}</Link>}
        {row.is_new && row.task_id && <Link className="inline-flex min-h-11 items-center px-1 text-primary underline underline-offset-4 md:min-h-9" href={taskSelectionHref(row.task_id)}>Task</Link>}
        <IntakeRecordActions kind={row.kind} id={row.id} label="Review" />
      </div>
    </li>
  );
}

/** Everything that has come in, in one list. A decided item leaves "New" and keeps a link to where it lives now. */
export function SubmissionList() {
  const { user } = useAuth();
  const [type, setType] = useUrlParam<SubmissionType>("tab", "all", oneOf(submissionTypes), REPLACE);
  const [view, setView] = useUrlParam<SubmissionView>("intakeQueue", "new", oneOf(submissionViews), REPLACE);
  const [owner, setOwner] = useUrlParam<string>("owner", "", (raw) => raw.length <= 200 ? raw : undefined, REPLACE);
  const [page, setPage] = useUrlParam<number>("submissionPage", 1, (raw) => /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : undefined, REPLACE);
  const [typed, setTyped] = useState("");
  const q = useDebouncedValue(typed.trim());
  useEffect(() => { if (q) setPage(1); }, [q]);
  const change = (apply: () => void) => { setPage(1); apply(); };
  const params = new URLSearchParams({ type, view, page: String(page), ...(owner ? { owner } : {}), ...(q ? { q } : {}) }).toString();
  const list = useCrmQuery<SubmissionPage>({
    queryKey: ["/api/intake-center/submissions", params], refetchInterval: 60_000,
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/intake-center/submissions?${params}`, undefined, undefined, signal)).json(),
  });
  const data = list.data;
  const filtered = type !== "all" || view !== "new" || !!owner || !!q;
  const overdue = view === "overdue";
  const me = user?.email?.toLowerCase();
  const owners = data?.owners ?? [];

  return (
    <section className="min-w-0 space-y-3" aria-label="Submissions">
      <div className="grid grid-cols-2 gap-2 md:flex md:flex-wrap md:items-center" data-testid="submission-filters">
        <div className="relative col-span-2 min-w-0 md:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Search submissions" placeholder="Name or reference" className="min-h-11 pl-9 md:min-h-9" maxLength={100} value={typed} onChange={(event) => setTyped(event.target.value)} data-testid="input-submission-search" />
        </div>
        <select aria-label="Type" className={selectClass} value={type} onChange={(event) => change(() => setType(event.target.value as SubmissionType))} data-testid="select-submission-type">
          {submissionTypes.map((value) => <option key={value} value={value}>{submissionTypeLabels[value]}{data ? ` (${data.counts[value]})` : ""}</option>)}
        </select>
        <select aria-label="Owner" className={selectClass} value={owner} onChange={(event) => change(() => setOwner(event.target.value))} data-testid="select-submission-owner">
          <option value="">Any owner</option>
          <option value="unassigned">Nobody yet</option>
          {me && <option value={me}>Me</option>}
          {owners.filter((person) => person.email !== me).map((person) => <option key={person.email} value={person.email}>{person.name}</option>)}
          {owner && owner !== "unassigned" && owner !== me && !owners.some((person) => person.email === owner) && <option value={owner}>{owner}</option>}
        </select>
        <select aria-label="Show" className={selectClass} value={view} onChange={(event) => change(() => setView(event.target.value as SubmissionView))} data-testid="select-submission-view">
          {submissionViews.map((value) => <option key={value} value={value}>{submissionViewLabels[value]}</option>)}
        </select>
        <Button type="button" variant={overdue ? "default" : "outline"} aria-pressed={overdue} className="min-h-11 md:min-h-9" onClick={() => change(() => setView(overdue ? "new" : "overdue"))} data-testid="button-submission-overdue">Overdue</Button>
        {filtered && <Button type="button" variant="ghost" className="col-span-2 min-h-11 md:min-h-9" onClick={() => change(() => { setTyped(""); setType("all"); setView("new"); setOwner(""); })} data-testid="button-submission-clear">Clear filters</Button>}
      </div>

      {list.isError ? <CrmDataState state="unavailable" message="Submissions could not be loaded. This does not mean there are none." onRetry={() => void list.refetch()} />
        : !data ? <div className="space-y-2" role="status" aria-label="Loading submissions">{[1, 2, 3, 4].map((n) => <Skeleton key={n} className="h-16" />)}</div>
          : <>
            <p className="text-sm text-muted-foreground" role="status">{plural(data.total, "submission")}{view === "new" && !filtered ? " waiting for a decision or a reply" : ""}</p>
            {data.rows.length === 0 ? (
              <div className="rounded-lg border bg-card px-4 py-12 text-center text-sm" data-testid="submissions-empty">
                <p className="font-medium">{filtered ? "Nothing matches these filters" : "Nothing new is waiting"}</p>
                <p className="mt-1 text-muted-foreground">{filtered ? "Change or clear a filter to see more." : "New website requests, applications and referrals show here as they arrive."}</p>
                {!filtered && <Button variant="outline" className="mt-4 min-h-11" onClick={() => change(() => setView("recent"))}>Show everything</Button>}
              </div>
            ) : <ul className="divide-y rounded-lg border bg-card" data-testid="submission-list">{data.rows.map((row) => <Row key={`${row.kind}:${row.id}`} row={row} />)}</ul>}
            {(page > 1 || data.total > data.pageSize) && (
              <nav aria-label="Submission pages" className="flex flex-wrap items-center gap-3 text-sm">
                <Button variant="outline" className="min-h-11 md:min-h-9" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <span>Page {page} of {Math.max(page, Math.ceil(data.total / data.pageSize))}</span>
                <Button variant="outline" className="min-h-11 md:min-h-9" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</Button>
              </nav>
            )}
          </>}
    </section>
  );
}
