import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiRequest } from "@/lib/queryClient";
import { blockedContactsHref } from "@/lib/mobile-destination";
import { decodeTaskRows } from "@/lib/task-source";
import { decodeInboxSourcePage, type InboxSourcePage } from "@/lib/inbox-source";
import {
  decodeLiveHealth, healthFreshness, healthSummary, inboxSummary, taskSummary,
  type LiveHealth,
} from "@/lib/mobile-more-summary";
import type { Task } from "@shared/schema";
import { Activity, BarChart3, CheckSquare, ChevronRight, Mail, MapPin, MessageSquare, Monitor, ShieldAlert, Smartphone, TrendingUp, Users } from "lucide-react";
import { MobileHeader } from "./mobile-parts";
import { plainLabel } from "@/lib/plain-label";

/** Everyday names for the checks the server runs. */
const CHECK_NAME: Record<string, string> = {
  db: "Database", sequenceWorker: "Sequence sending", slaWorker: "Response-time checks", ghlSync: "GoHighLevel sync", redis: "Background jobs", ai: "AI",
  dbBackup: "Database backup", kpiQuery: "Report totals", outboundPause: "Outreach pause", productionSeedConvergence: "Record setup",
};
const checkName = (name: string) => CHECK_NAME[name] ?? plainLabel(name.replace(/([A-Z])/g, " $1"));

function Row({ icon: Icon, label, sublabel, onPress, badge }: { icon: React.ElementType; label: string; sublabel?: string; onPress: () => void; badge?: string }) {
  return (
    <button type="button" onClick={onPress} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left active:bg-muted">
      <Icon className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium">{label}</span>
        {sublabel && <span className="block text-xs text-muted-foreground">{sublabel}</span>}
      </span>
      {badge && <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground" aria-hidden="true">{badge}</span>}
      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
    </button>
  );
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section className="px-4 pt-5"><h2 className="mb-2 text-sm font-semibold">{title}</h2><div className="divide-y overflow-hidden rounded-lg border bg-card">{children}</div></section>
);

const PREFER_DESKTOP_KEY = "prefer_desktop";

export default function MobileMore() {
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const isAdmin = (user as any)?.role === "admin";
  const isManager = (user as any)?.role === "manager";
  const canSeeOps = isAdmin || isManager;

  const { data: fieldSalesStatus } = useQuery<{ enabled: boolean; eligible: boolean }>({
    queryKey: ["/api/field-sales/status"],
    staleTime: 1000 * 60 * 5,
    retry: false,
  });

  // Same task collection and open-task rule as mobile Home and Tasks.
  const tasksRead = useQuery<Task[]>({
    queryKey: ["/api/tasks"],
    queryFn: async ({ signal }) => decodeTaskRows(await (await apiRequest("GET", "/api/tasks", undefined, undefined, signal)).json()),
    staleTime: 1000 * 60 * 2,
  });

  // Unread work comes from the inbox authority (the feed the Inbox screen opens), not from notification totals.
  const inboxRead = useQuery<InboxSourcePage>({
    queryKey: ["/api/inbox/items", "more-summary", { channel: "all", filter: "unread", limit: 30 }],
    queryFn: async ({ signal }) => decodeInboxSourcePage(
      await (await apiRequest("GET", "/api/inbox/items?channel=all&filter=unread&limit=30", undefined, undefined, signal)).json(),
    ),
    staleTime: 1000 * 30,
  });

  // The health read is admin-only; a failed or malformed answer is "unavailable", never healthy.
  const healthRead = useQuery<LiveHealth>({
    queryKey: ["/api/admin/live-health"],
    queryFn: async ({ signal }) => decodeLiveHealth(await (await apiRequest("GET", "/api/admin/live-health", undefined, undefined, signal)).json()),
    staleTime: 1000 * 60 * 10,
    enabled: isAdmin,
    retry: false,
  });
  const health = healthRead.data;

  function switchToDesktop() {
    openDesktop("/dashboard");
  }
  function openDesktop(href: string) {
    localStorage.setItem(PREFER_DESKTOP_KEY, "true");
    window.location.href = href;
  }
  function switchToMobile() {
    localStorage.removeItem(PREFER_DESKTOP_KEY);
    window.location.href = "/mobile";
  }

  const taskState = taskSummary({ isLoading: tasksRead.isLoading, isError: tasksRead.isError, data: tasksRead.data });
  const inboxState = inboxSummary({ isLoading: inboxRead.isLoading, isError: inboxRead.isError, data: inboxRead.data });
  const healthState = healthSummary({ isLoading: isAdmin && healthRead.isLoading, isError: healthRead.isError, data: health });
  const healthFresh = healthFreshness(health, Date.now());

  const failing = healthState.tone === "unavailable" ? [] : (health?.checks ?? []).filter((check) => check.status !== "ok");

  return (
    <div className="pb-6">
      <MobileHeader title="More" />

      <Section title="Work">
        {fieldSalesStatus?.eligible && <Row icon={MapPin} label="Field day" sublabel="Today's door-to-door stops" onPress={() => setLocation("/mobile/field-day")} />}
        <Row icon={CheckSquare} label="Tasks" sublabel={taskState.label} onPress={() => setLocation("/mobile/tasks")} badge={taskState.badge ?? undefined} />
        <Row icon={MessageSquare} label="Inbox" sublabel={inboxState.label} onPress={() => setLocation("/mobile/inbox")} badge={inboxState.badge ?? undefined} />
      </Section>

      {canSeeOps && (
        <Section title="Reports">
          <Row icon={BarChart3} label="Outreach" sublabel="Contacts, prospects, deals and where they came from" onPress={() => setLocation("/mobile/outreach")} />
          <Row icon={TrendingUp} label="All reports" sublabel="Opens the desktop view" onPress={() => openDesktop("/dashboard/reporting")} />
        </Section>
      )}

      {canSeeOps && (
        <Section title="Manage">
          <Row icon={ShieldAlert} label="Blocked contacts" sublabel="Do not contact, opted out or bounced. Opens the desktop view" onPress={() => openDesktop(blockedContactsHref())} />
          <Row icon={Mail} label="Edit sequences" sublabel="Opens the desktop view" onPress={() => openDesktop("/dashboard/sequences")} />
          {isAdmin && <Row icon={Users} label="Operator dashboard" sublabel="Opens the desktop view" onPress={() => openDesktop("/dashboard/operator")} />}
          {isAdmin && <Row icon={Activity} label="System health" sublabel={healthState.label} onPress={() => openDesktop("/dashboard/system-audit")} badge={healthState.badge ?? undefined} />}
          {isAdmin && (healthState.tone === "unavailable" || failing.length > 0) && (
            <div className="px-4 py-3 text-sm" data-testid="card-health-summary">
              {healthState.tone === "unavailable" ? (
                <p role="alert">System health could not be read, so its status is unknown. <button type="button" className="min-h-11 font-medium underline" onClick={() => void healthRead.refetch()}>Try again</button></p>
              ) : <>
                <p data-testid="text-health-state">Needs a look: {failing.map((check) => checkName(check.name)).join(", ")}.</p>
                {healthFresh && <p className="mt-1 text-xs text-muted-foreground">{healthFresh}</p>}
              </>}
            </div>
          )}
        </Section>
      )}

      <Section title="This phone">
        <Row icon={Monitor} label="Switch to the desktop view" sublabel="Every page and setting" onPress={switchToDesktop} />
        <Row icon={Smartphone} label="Always use the mobile layout" sublabel="Forgets an earlier choice to use the desktop view here" onPress={switchToMobile} />
      </Section>
    </div>
  );
}
