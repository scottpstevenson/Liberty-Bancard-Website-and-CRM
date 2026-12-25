import { useEffect, useMemo, useState } from "react";
import { Link } from "wouter";
import { ArrowUpRight } from "lucide-react";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { decodeInboxSourcePage, type InboxSourcePage } from "@/lib/inbox-source";
import { decodeTaskRows } from "@/lib/task-source";
import {
  appointmentRow, cockpitPermissions, cockpitRowText, intakeRow, unassignedRow, unreadRow,
  type AppointmentRangeRead, type CockpitRow, type CockpitTask, type IntakeSummaryRead,
} from "@/lib/today-cockpit";

type AttentionLine = { key: string; label: string; href: string; state: CockpitRow["state"]; count: number | null; text: string; note: string | null };
type SideRead<T> = { isError: boolean; data: T | undefined };

const lineOf = (row: CockpitRow): AttentionLine => ({ key: row.key, label: row.label, href: row.href, state: row.state, count: row.value,
  text: row.value === null ? "\u2013" : row.qualifier ? `${row.value}+` : String(row.value), note: row.state === "ready" ? null : row.note });
function sideLine(key: string, label: string, href: string, read: { isError: boolean }, count: number | null, note: string | null = null): AttentionLine {
  const state = count !== null ? "ready" : read.isError ? "unavailable" : "loading";
  return { key, label, href, state, count, text: count === null ? "\u2013" : String(count), note: state === "unavailable" ? "This count could not be loaded." : note };
}
function releaseLine(read: SideRead<{ holds: Record<string, number>; sequenceReleasePending: boolean }>) {
  const held = read.data ? Object.values(read.data.holds ?? {}).reduce((sum, count) => sum + count, 0) : null;
  return sideLine("release", "Campaign messages on hold", "/dashboard/outbound-center?tab=release", read, held, read.data?.sequenceReleasePending ? "Sending is waiting for approval." : null);
}
const alertLine = (read: SideRead<Array<{ id: number }>>) =>
  sideLine("alerts", "Merchant alerts", "/dashboard/merchant-risk?tab=health", read, Array.isArray(read.data) ? read.data.length : null);

/** A line per queue with something in it, or whose count is not known. Queues at zero share one line, so the list stays short. */
function AttentionLines({ lines, clear }: { lines: AttentionLine[]; clear: Array<{ key: string; label: string; href: string }> }) {
  const empty = [...clear, ...lines.filter((line) => line.state === "ready" && line.count === 0 && !line.note)];
  const open = lines.filter((line) => !empty.includes(line));
  return <div data-testid="today-work-queue">
    {open.map((line) => <Link key={line.key} href={line.href} className="liberty-step" data-testid={`today-queue-row-${line.key}`} data-row-state={line.state}>
      <span className="font-semibold tabular-nums" data-testid={`today-queue-value-${line.key}`}>{line.text}</span>
      <span>{line.label}{line.state === "loading" ? <small>Loading…</small> : line.note && <small data-testid={`today-queue-note-${line.key}`}>{line.note}</small>}</span>
    </Link>)}
    {empty.length > 0 && <div className="flex flex-wrap items-center gap-x-4 px-4 py-1 text-sm text-muted-foreground" data-testid="today-queue-clear">
      <span className="py-2">Nothing waiting in</span>
      {empty.map((line) => <Link key={line.key} href={line.href} className="inline-flex min-h-11 items-center underline underline-offset-4 hover:text-foreground md:min-h-9">{line.label}</Link>)}
    </div>}
  </div>;
}

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

/**
 * The part of Today that answers "what needs me now" beyond due tasks: unread conversations, new website requests,
 * unassigned review (managers only) and upcoming appointments. Each row has its own read, so one failing source says
 * "Unavailable" for that row only. Counts are actionable: every row opens the exact cohort it counted.
 */
export function TodayWorkQueue({ role, embedded }: { role: string | null | undefined;
  /** Inside Home's "Needs attention" list: the same reads as plain lines, without what that page already shows. */
  embedded?: { clear: Array<{ key: string; label: string; href: string }>; appointments: boolean } }) {
  const permitted = cockpitPermissions(role);
  const campaigns = useQuery<{ holds: Record<string, number>; sequenceReleasePending: boolean }>({
    queryKey: ["/api/canonical-enrichment/release"],
    enabled: role === "admin",
    staleTime: 45_000,
  });
  const merchantAlerts = useQuery<Array<{ id: number }>>({
    queryKey: ["/api/health-alerts"],
    enabled: permitted.intake,
    staleTime: 60_000,
  });
  // "Now" advances every minute while Today is open, so an appointment that has just started leaves the count instead of
  // being evaluated against the instant the page mounted. The read window is hour-anchored so the query identity stays
  // stable; it reaches one hour before and after the counted window, and the count itself uses the minute anchor.
  const [nowMs, setNowMs] = useState(() => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS);
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS), MINUTE_MS);
    return () => clearInterval(timer);
  }, []);
  const hourStart = Math.floor(nowMs / HOUR_MS) * HOUR_MS;
  const range = useMemo(() => ({
    start: new Date(hourStart).toISOString(), end: new Date(hourStart + 7 * 24 * HOUR_MS + HOUR_MS).toISOString(),
  }), [hourStart]);

  const unread = useQuery<InboxSourcePage>({
    queryKey: ["/api/inbox/items", "today-queue", { channel: "all", filter: "unread", limit: 30 }],
    queryFn: async ({ signal }) => decodeInboxSourcePage(
      await (await apiRequest("GET", "/api/inbox/items?channel=all&filter=unread&limit=30", undefined, undefined, signal)).json(),
    ),
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  const intake = useQuery<IntakeSummaryRead>({
    queryKey: ["/api/lead-ops/inbound-requests/summary"],
    enabled: permitted.intake && !embedded,
    refetchInterval: 60_000,
  });
  const tasks = useQuery<CockpitTask[]>({
    queryKey: ["/api/tasks", "all"],
    queryFn: async ({ signal }) => decodeTaskRows(await (await apiRequest("GET", "/api/tasks", undefined, undefined, signal)).json()),
    enabled: permitted.unassigned,
    staleTime: 60_000,
  });
  const appointments = useQuery<AppointmentRangeRead>({
    queryKey: ["/api/appointments/range", "today-queue", range.start, range.end, "sales"],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ start: range.start, end: range.end, purpose: "sales" });
      const response = await fetch(`/api/appointments/range?${params}`, { credentials: "include", signal });
      // 409 is the reader's explicit "calendar not configured" answer; it is stated, never counted as zero.
      if (response.status === 409) return { appointments: [], configured: false, status: "not_configured" };
      if (!response.ok) throw new Error("Appointments are unavailable.");
      return response.json();
    },
    enabled: !embedded || embedded.appointments,
    staleTime: 5 * 60_000,
  });

  if (embedded) return <AttentionLines clear={embedded.clear} lines={[
    ...(permitted.unassigned ? [{ ...lineOf(unassignedRow(tasks)), label: "All unassigned open tasks" }] : []),
    lineOf(unreadRow(unread)),
    ...(embedded.appointments ? [lineOf(appointmentRow(appointments, new Date(nowMs)))] : []),
    ...(role === "admin" ? [releaseLine(campaigns)] : []),
    ...(permitted.intake ? [alertLine(merchantAlerts)] : []),
  ]} />;

  const rows: CockpitRow[] = [
    unreadRow(unread),
    ...(permitted.intake ? [intakeRow(intake)] : []),
    ...(permitted.unassigned ? [unassignedRow(tasks)] : []),
    appointmentRow(appointments, new Date(nowMs)),
  ];
  const stamps = [unread.dataUpdatedAt, permitted.intake ? intake.dataUpdatedAt : 0, permitted.unassigned ? tasks.dataUpdatedAt : 0, appointments.dataUpdatedAt].filter(Boolean);
  const asOf = stamps.length ? new Date(Math.min(...stamps)) : null;

  return (
    <section aria-labelledby="today-work-queue-heading" className="overflow-hidden rounded-xl border bg-card" data-testid="today-work-queue">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-3">
        <h2 id="today-work-queue-heading" className="text-base font-semibold">Conversations, intake and appointments</h2>
        <span className="text-xs text-muted-foreground" data-testid="today-work-queue-asof">
          {asOf ? `Updated ${asOf.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Loading…"}
        </span>
      </div>
      <ul className="divide-y px-4">
        {rows.map((row) => (
          <li key={row.key} className="flex min-h-11 flex-wrap items-center justify-between gap-2 py-2" data-testid={`today-queue-row-${row.key}`} data-row-state={row.state}>
            <span className="min-w-0 text-sm">
              {row.label}{" "}<span className="font-semibold tabular-nums" data-testid={`today-queue-value-${row.key}`}>{cockpitRowText(row)}</span>
              {row.note && <span className="block text-xs text-muted-foreground" data-testid={`today-queue-note-${row.key}`}>{row.note}</span>}
            </span>
            <Link href={row.href} className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-2">{row.cta}</Link>
          </li>
        ))}
      </ul>
      {(permitted.intake || role === "admin") && <div className="grid gap-2 border-t bg-muted/35 p-3 sm:grid-cols-2">
        {permitted.intake && <Link href="/dashboard/intake?tab=forms&intakeQueue=attention" className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span><span className="block font-semibold">Intake priorities</span><span className="text-xs text-muted-foreground">Owners, deadlines and delivery issues</span></span>
          <ArrowUpRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
        </Link>}
        {role === "admin" && <Link href="/dashboard/outbound-center?tab=release" className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span><span className="block font-semibold">Campaign release</span><span className="text-xs text-muted-foreground">
            {campaigns.isError ? "This could not be loaded" : campaigns.data
              ? `${Object.values(campaigns.data.holds ?? {}).reduce((sum, count) => sum + count, 0)} held journeys${campaigns.data.sequenceReleasePending ? " · Sending approval pending" : ""}`
              : "Checking release status…"}
          </span></span>
          <ArrowUpRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
        </Link>}
        {permitted.intake && <Link href="/dashboard/merchant-risk?tab=health" className="flex min-h-11 items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 text-sm hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span><span className="block font-semibold">Merchant alerts</span><span className="text-xs text-muted-foreground">
            {merchantAlerts.isPending ? "Checking alerts…" : Array.isArray(merchantAlerts.data)
              ? `${merchantAlerts.data.length} active alert${merchantAlerts.data.length === 1 ? "" : "s"}` : "This could not be loaded"}
          </span></span>
          <ArrowUpRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
        </Link>}
      </div>}
    </section>
  );
}
