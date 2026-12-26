import { useState, useRef, useEffect } from "react";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { queryClient, protectedScope } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter";
import { useOfflineQueue } from "@/hooks/use-offline-queue";
import { Calendar, ChevronRight, Zap, MapPin } from "lucide-react";
import { MobileHeader, CompleteButton } from "./mobile-parts";
import { countText } from "@/lib/plain-label";
import { plural } from "@shared/crm-format";
import MobileQuickLog from "./MobileQuickLog";
import type { Task } from "@shared/schema";
import { useWorkCommands, invalidateWorkFacts } from "@/hooks/use-work-commands";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { decodeTaskRows, isPendingTask } from "@/lib/task-source";
import { BUSINESS_TIMEZONE, businessZoneAbbreviation, businessZoneNote, isDueBusinessToday } from "@shared/business-time";
import { useContactsFacets } from "@/hooks/use-contacts";

function formatTime(ts: string | null | undefined): string {
  if (!ts) return "";
  const d = new Date(ts);
  if (isNaN(d.getTime())) return "";
  return `${new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(d)} ${businessZoneAbbreviation(d)}`;
}

// "Today" is the business day (America/New_York), the same day desktop Work and the briefing use.
function isToday(dateStr: string | null | undefined): boolean {
  return isDueBusinessToday(dateStr);
}

function isOverdue(task: Task): boolean {
  if (!task.dueDate || !isPendingTask(task)) return false;
  return new Date() > new Date(task.dueDate);
}

export default function MobileHome() {
  const workCommands = useWorkCommands("task");
  const { toast } = useToast();
  const { user } = useAuth();
  const [, setLocation] = useLocation();
  const [quickLogOpen, setQuickLogOpen] = useState(false);

  const { data: tasksData, isLoading: tasksLoading, isError: tasksError, refetch: retryTasks } = useQuery<Task[]>({
    queryKey: ["/api/tasks"],
    queryFn: async ({ signal }) => decodeTaskRows(await (await apiRequest("GET", "/api/tasks", undefined, undefined, signal)).json()),
  });

  const { data: appointmentsData, isError: appointmentsError, isLoading: appointmentsLoading, refetch: retryAppointments } =
    useQuery<{ appointments: any[]; configured: boolean; status: string; completeness: string; source: string }>({
    queryKey: ["/api/appointments"],
    queryFn: async ({ signal }) => {
      const data = await (await apiRequest("GET", "/api/appointments", undefined, undefined, signal)).json();
      if (!data || !Array.isArray(data.appointments) || typeof data.configured !== "boolean" ||
        !["available", "not_configured", "provider_failed"].includes(data.status) || data.source !== "ghl_appointments") {
        throw new Error("Native appointment response unavailable");
      }
      return data;
    },
    retry: false,
  });

  const {
    data: contactsData,
    isError: contactsError,
    isLoading: contactsLoading,
    refetch: refetchContacts,
  } = useContactsFacets({ recordClass: "production" });

  // Counted by the server over every deal this person can open, so the number is a total and not one page of the list.
  const { data: sales, isLoading: salesLoading, isError: salesError, refetch: retrySales } = useQuery<{ pipeline: { totalActive: number } }>({
    queryKey: ["/api/kpi/summary"], staleTime: 60_000, retry: false,
  });

  const { data: fieldStatus } = useQuery<{ enabled: boolean; eligible: boolean }>({
    queryKey: ["/api/field-sales/status"],
    retry: false,
  });

  const { data: fieldRoute, isLoading: fieldRouteLoading } = useQuery<{
    route: any | null;
    stops: any[];
  }>({
    queryKey: ["/api/field-routes/my-today"],
    enabled: fieldStatus?.eligible === true,
    retry: false,
  });

  const tasks = tasksData || [];
  const todayTasks = tasks.filter(t => isPendingTask(t) && (isToday(t.dueDate as any) || isOverdue(t)));
  const overdueTasks = todayTasks.filter(isOverdue);
  const appointments = (appointmentsData?.appointments || []).slice(0, 3);
  const dueTasks = [...todayTasks].sort((x, y) => new Date(x.dueDate as any).getTime() - new Date(y.dueDate as any).getTime());

  const { executeOrQueue } = useOfflineQueue();
  const [completingIds, setCompletingIds] = useState<Set<number>>(new Set());
  const actorContext=JSON.stringify(protectedScope(user));
  const actorRef=useRef(actorContext);actorRef.current=actorContext;
  useEffect(()=>setCompletingIds(new Set()),[actorContext]);

  async function completeTask(id: number) {
    const submittedActor=actorContext;
    const task = tasks.find(t => t.id === id);
    if (!task || !Number.isInteger(task.authorityFence)) {
      return toast({ title: "Task not completed", description: "Reload the page, then try again.", variant: "destructive" });
    }
    setCompletingIds(prev => new Set(prev).add(id));
    try {
      const result = await executeOrQueue("PUT", `/api/tasks/${id}`, workCommands.edit(task, { status: "completed" }), invalidateWorkFacts);
      if(actorRef.current!==submittedActor)return;
      toast({ title: result.ok ? "Task completed" : result.queued ? "Kept on this phone, not saved yet" : "Task not completed",
        description: result.ok ? undefined : result.reason || "Check your connection, then try again.", variant: result.ok || result.queued ? "default" : "destructive" });
    } catch (error) {
      if(actorRef.current!==submittedActor)return;
      toast({ title: "Task not completed", description: (error as Error).message, variant: "destructive" });
    } finally {
      if(actorRef.current===submittedActor)setCompletingIds(prev => { const s = new Set(prev); s.delete(id); return s; });
    }
  }

  const counts = [
    { label: "Tasks due", value: tasksData ? todayTasks.length : null, loading: tasksLoading, failed: tasksError, retry: retryTasks, href: "/mobile/tasks", testId: "text-today-tasks" },
    { label: user?.role === "agent" ? "My open deals" : "Open deals", value: sales?.pipeline?.totalActive, loading: salesLoading, failed: salesError, retry: retrySales, href: "/mobile/pipeline", testId: "text-active-deals" },
    { label: user?.role === "agent" ? "My contacts" : "Contacts", value: contactsData?.total, loading: contactsLoading, failed: contactsError, retry: refetchContacts, href: "/mobile/contacts", testId: "text-total-contacts" },
  ];

  return (
    <div className="pb-4">
      <MobileHeader title={`Good ${getGreeting()}${user?.firstName ? `, ${user.firstName}` : ""}`} />

      <div className="px-4 pt-4">
        <div className="grid grid-cols-3 divide-x rounded-lg border bg-card">
          {counts.map(({ label, value, loading, failed, retry, href, testId }) => (
            <button key={label} type="button" onClick={() => failed ? void retry() : setLocation(href)} className="min-h-11 px-3 py-3 text-left active:bg-muted">
              <span className="block text-xl font-semibold tabular-nums" data-testid={testId}>{loading ? <span aria-label="Loading">…</span> : countText(value)}</span>
              <span className={`block text-xs ${failed ? "text-destructive" : "text-muted-foreground"}`}>{failed ? `${label}: try again` : label}</span>
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground" data-testid="text-total-contacts-scope">Test and demo contacts are not counted.</p>
        <button type="button" data-testid="button-quick-log" onClick={() => setQuickLogOpen(true)} className="mt-3 flex min-h-14 w-full items-center gap-3 rounded-lg bg-primary px-4 py-2 text-left text-primary-foreground">
          <Zap className="h-5 w-5 shrink-0" aria-hidden="true" />
          <span className="flex-1"><span className="block text-sm font-semibold">Quick log</span><span className="block text-xs">Log a call, start a text or add a task</span></span>
          <ChevronRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {fieldStatus?.eligible && (
        <div className="px-4 mt-4">
          <button
            data-testid="card-field-day"
            onClick={() => setLocation("/mobile/field-day")}
            className="w-full bg-white dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-2xl p-4 flex items-center gap-3 shadow-sm text-left"
          >
            <div className="w-10 h-10 bg-green-600 rounded-xl flex items-center justify-center flex-shrink-0">
              <MapPin className="w-5 h-5 text-white" />
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-gray-900 dark:text-white text-sm">Field day</div>
              {fieldRouteLoading ? (
                <div className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">Loading…</div>
              ) : fieldRoute?.route ? (() => {
                const stops = fieldRoute.stops ?? [];
                const assigned = stops.length;
                const completed = stops.filter((s: any) => s.status === "completed").length;
                const remaining = assigned - completed;
                return (
                  <div className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">
                    <span data-testid="field-day-completed" className="text-green-600 dark:text-green-400 font-medium">{completed}</span>
                    <span className="mx-1">of</span>
                    <span data-testid="field-day-assigned" className="font-medium">{assigned}</span>
                    <span className="mx-1">stops done</span>
                    {remaining > 0 && (
                      <span>, {remaining} to go</span>
                    )}
                  </div>
                );
              })() : (
                <div className="text-gray-500 dark:text-gray-400 text-xs mt-0.5">No route today. Ask your manager for one.</div>
              )}
            </div>
            <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
          </button>
        </div>
      )}

      <section className="px-4 mt-5">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Due today{overdueTasks.length > 0 && <span className="ml-2 text-sm font-medium text-destructive" data-testid="text-overdue-count">{overdueTasks.length} overdue</span>}</h2>
          <button type="button" onClick={() => setLocation("/mobile/tasks")} className="min-h-11 text-sm font-medium text-primary">All tasks</button>
        </div>
        <div className="divide-y rounded-lg border bg-card" data-testid="card-today-tasks">
          {tasksLoading ? (
            <div className="space-y-2 p-4" role="status" aria-label="Loading tasks">{[1, 2, 3].map((n) => <div key={n} className="h-10 animate-pulse rounded bg-muted" />)}</div>
          ) : tasksError ? (
            <p className="p-4 text-sm" role="alert">Tasks could not be loaded. <button type="button" className="min-h-11 font-medium underline" onClick={()=>void retryTasks()}>Try again</button></p>
          ) : dueTasks.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground" role="status">Nothing is due today and nothing is overdue.</p>
          ) : dueTasks.slice(0, 5).map(task => (
            <div key={task.id} className="flex items-center gap-1 px-4 py-2">
              <CompleteButton testId={`button-complete-task-${task.id}`} label={`Mark complete: ${task.title}`} onClick={() => completeTask(task.id)} disabled={completingIds.has(task.id)} overdue={isOverdue(task)} />
              <div className="min-w-0 flex-1">
                <div className="line-clamp-2 text-sm font-medium">{task.title}</div>
                <div className={`text-xs ${isOverdue(task) ? "text-destructive" : "text-muted-foreground"}`}>{isOverdue(task) ? "Overdue, " : ""}{formatTime(task.dueDate as any)}</div>
              </div>
              {(task.priority === "urgent" || task.priority === "high") && <span className={`text-xs font-medium ${task.priority === "urgent" ? "text-destructive" : "text-muted-foreground"}`}>{task.priority === "urgent" ? "Urgent" : "High"}</span>}
            </div>
          ))}
        </div>
        {dueTasks.length > 5 && <button type="button" onClick={() => setLocation("/mobile/tasks")} className="min-h-11 text-sm font-medium text-primary">Show {plural(dueTasks.length - 5, "more due task")}</button>}
      </section>

      {appointmentsError || appointmentsData?.status === "provider_failed" ? (
        <div className="mx-4 mt-4 rounded-2xl border p-4" role="alert">
          Appointments could not be loaded, so there may be some you cannot see here.
          <button className="min-h-11 ml-2 underline" onClick={() => void retryAppointments()}>Try again</button>
        </div>
      ) : appointmentsLoading ? <p className="px-4 mt-4 text-sm" role="status">Loading appointments…</p> :
      appointmentsData?.status === "not_configured" ? (
        <p className="px-4 mt-4 text-sm" data-testid="native-appointments-status">GHL appointments are not set up yet.</p>
      ) : appointments.length === 0 ? (
        <p className="px-4 mt-4 text-sm" data-testid="native-appointments-status">No upcoming GHL appointments.</p>
      ) : (
        <div className="px-4 mt-4">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-semibold text-gray-900 dark:text-white text-base">Upcoming appointments</h2>
          </div>
          <p className="mb-2 text-xs text-gray-500 dark:text-gray-400">From GoHighLevel. Events added in the CRM are in Calendar. {businessZoneNote()}</p>
          <div className="space-y-2" data-testid="card-appointments">
            {appointments.map((appt: any) => (
              <div key={appt.id} className="bg-white dark:bg-gray-800 rounded-2xl border border-gray-200 dark:border-gray-700 p-4 flex items-center gap-3">
                <div className="w-10 h-10 bg-green-100 dark:bg-green-900/30 rounded-xl flex items-center justify-center flex-shrink-0">
                  <Calendar className="w-5 h-5 text-green-600 dark:text-green-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-sm text-gray-900 dark:text-white line-clamp-1">{appt.title}</div>
                  <div className="text-xs text-gray-500 dark:text-gray-400">{appt.contactName}</div>
                  <div className="text-xs text-blue-600 dark:text-blue-400">{formatTime(appt.startTime)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Switch to desktop */}
      <div className="px-4 mt-6 mb-2 text-center">
        <button
          onClick={() => {
            localStorage.setItem("prefer_desktop", "true");
            window.location.href = "/dashboard";
          }}
          className="min-h-11 text-sm text-muted-foreground underline underline-offset-2"
          data-testid="button-switch-to-desktop"
        >
          Switch to desktop view
        </button>
      </div>

      <MobileQuickLog open={quickLogOpen} onClose={() => setQuickLogOpen(false)} />
    </div>
  );
}

function getGreeting(): string {
  const h = Number(new Intl.DateTimeFormat("en-US", { timeZone: BUSINESS_TIMEZONE, hour: "numeric", hourCycle: "h23" }).format(new Date()));
  if (h < 12) return "morning";
  if (h < 17) return "afternoon";
  return "evening";
}
