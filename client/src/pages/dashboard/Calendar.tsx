import { recordedEmail } from "@/lib/record-text";
import { Link as DashboardLink, useSearch } from "wouter";
import { PageTitle } from "@/components/ui/page-header";
import { useState, useMemo, useEffect } from "react";
import { useUrlParam, parseMonthParam } from "@/hooks/use-url-param";
import { AppointmentWindowPanel } from "@/components/calendar/AppointmentWindowPanel";
import { useAuth } from "@/hooks/use-auth";
import { BookingCommandPanel } from "@/components/BookingCommandPanel";
import { BookingCreatePanel } from "@/components/BookingCreatePanel";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { localCalendarDateAtTime, moveCalendarEventToDate } from "@/lib/calendar-date-repair";
import { isCalendarStartInWindow } from "@/lib/calendar-window";
import { useToast } from "@/hooks/use-toast";
import type { CalendarEvent, Deal } from "@shared/schema";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { mayDiscard } from "@/lib/discard-changes";
import { toastError } from "@/lib/toast-helpers";
import { plainLabel } from "@/lib/plain-label";
import { plural } from "@shared/crm-format";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ChevronLeft, ChevronRight, Plus, Calendar as CalendarIcon,
} from "lucide-react";

const EVENT_TYPES = ["meeting", "call", "follow-up", "demo"] as const;
type EventType = typeof EVENT_TYPES[number];
const TYPE_LABELS: Record<string, string> = { meeting: "Meeting", call: "Call", "follow-up": "Follow-up", demo: "Demo" };
const typeLabel = (type: string) => TYPE_LABELS[type] ?? type.charAt(0).toUpperCase() + type.slice(1);

const TYPE_COLORS: Record<string, string> = {
  meeting: "bg-blue-500",
  call: "bg-green-500",
  "follow-up": "bg-amber-500",
  demo: "bg-purple-500",
};

function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function getFirstDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 1).getDay();
}

const INVALID_DATE_KEY = "invalid";

function formatTime(dateStr: string | null | undefined): string {
  if (!dateStr) return "--:--";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "Unknown time";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** "9:00 AM to 10:00 AM", or one time when there is no separate end. */
function formatTimes(item: { startTime: string; endTime: string }): string {
  const start = formatTime(item.startTime);
  return item.endTime && item.endTime !== item.startTime ? `${start} to ${formatTime(item.endTime)}` : start;
}

function formatDateKey(date: Date): string {
  if (isNaN(date.getTime())) return INVALID_DATE_KEY;
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

interface CalendarItem {
  id: string;
  title: string;
  type: string;
  startTime: string;
  endTime: string;
  description?: string | null;
  contactId?: number | null;
  dealId?: number | null;
  source: "event" | "deal" | "appointment";
  sourceLabel: string;
  purpose?: "sales" | "account";
  externalUrl?: string | null;
  readOnly?: boolean;
  noShow?: boolean;
  rawId: number | string;
}

type CalendarDeal = Deal & { contactName?: string | null; companyName?: string | null };
const dealName = (deal: CalendarDeal) => deal.name || deal.companyName || deal.contactName || "Deal follow-up";

interface AppointmentRead {
  appointments: Array<{
    id: string;
    title: string;
    contactName?: string;
    contactId: number | null;
    startTime: string | number | null;
    endTime: string | number | null;
    status: string;
    noShow: boolean;
    locationName: string | null;
    ghlLink?: string | null;
    source?: string;
    purpose?: "sales" | "account";
  }>;
  configured: boolean;
  status?: string;
  source?: string;
  purpose?: "sales" | "account";
  completeness?: string;
  exact?: boolean;
  queueLimit?: number;
  scope?: string;
  asOf?: string;
  sourceStatus?: Array<{ source: string; status: string; fetched?: number; truncated?: boolean }>;
}

type SourceFilter = "all" | "sales" | "account" | "local";
const SOURCE_FILTERS: Array<{ value: SourceFilter; label: string; hint: string }> = [
  { value: "all", label: "Sales and events", hint: "Sales appointments, events added here and deal follow-ups. Account appointments have their own filter." },
  { value: "sales", label: "Sales appointments", hint: "Appointments from the GoHighLevel sales calendar." },
  { value: "account", label: "Account appointments", hint: "Appointments from the GoHighLevel account calendar." },
  { value: "local", label: "Events and follow-ups", hint: "Events added here and deal follow-ups, saved in this CRM only." },
];

interface AppointmentDetail {
  appointmentId: string;
  recorded: boolean;
  /** The server answered 404: this actor may not read the appointment (or it is unknown). Never "no command recorded". */
  denied?: boolean;
  occurrence: null | {
    status: string; startTime: string | null; endTime: string | null; purpose: "sales" | "account";
    rescheduleCount: number; current: boolean; currentAppointmentId: string | null;
  };
  lastObservation: null | { eventAt: string; recordedAt: string };
  commands: Array<{ operation: string; state: "pending" | "accepted" | "unknown" | "refused"; startedAt: string; settledAt: string | null }>;
  notifications?: {
    confirmationSms: { state: string; recordedAt: string | null; note: string };
    confirmationEmail: { note: string };
    reminders: { note: string };
  };
}

const COMMAND_STATE_COPY: Record<AppointmentDetail["commands"][number]["state"], string> = {
  pending: "Pending: sent, waiting for GoHighLevel to confirm",
  accepted: "Accepted by GoHighLevel",
  unknown: "Unknown: check GoHighLevel. It is not tried again automatically.",
  refused: "Refused: GoHighLevel did not make the change",
};

const MAX_NAME_LOOKUPS = 20;

const EMPTY_EVENT = { title: "", date: "", startTime: "09:00", endTime: "10:00", type: "meeting", notes: "" };

export default function CalendarPage({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const routeSearch = useSearch();
  const today = new Date();
  // Month, selected date, source and the opened item live in validated URL parameters so reload and Back/Forward restore them.
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const todayKeyForUrl = `${today.getFullYear()}-${pad2(today.getMonth() + 1)}-${pad2(today.getDate())}`;
  const [monthKey, setMonthKey] = useUrlParam<string>("cal_month", todayKeyForUrl.slice(0, 7), raw => (parseMonthParam(raw) ? raw : undefined));
  const { year: currentYear, month: currentMonth } = parseMonthParam(monthKey) ?? { year: today.getFullYear(), month: today.getMonth() };
  // The day beside the grid always belongs to the month on screen.
  const setMonthParts = (year: number, month: number) => {
    const key = `${year}-${pad2(month + 1)}`;
    setMonthKey(key);
    setSelectedDate(key === todayKeyForUrl.slice(0, 7) ? todayKeyForUrl : `${key}-01`);
  };
  const [selectedDate, setSelectedDate] = useUrlParam<string>("cal_date", todayKeyForUrl,
    raw => (/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(raw) ? raw : undefined), { history: "replace" });
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [showProviderCreate, setShowProviderCreate] = useState(false);
  const { user: calendarUser } = useAuth();
  const calendarRole = (calendarUser as { role?: string } | null | undefined)?.role;
  const canUseProviderCreate = calendarRole === "admin" || calendarRole === "manager";
  // At phone width the seven-column month grid is replaced by an agenda list of the days that have items.
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const mql = window.matchMedia("(max-width: 480px)");
    const sync = () => setNarrow(mql.matches);
    sync();
    mql.addEventListener("change", sync);
    return () => mql.removeEventListener("change", sync);
  }, []);
  const [sourceFilter, setSourceFilter] = useUrlParam<SourceFilter>("cal_source", "all",
    raw => (["all", "sales", "account", "local"].includes(raw) ? (raw as SourceFilter) : undefined));
  const [drawerParam, setDrawerItemId] = useUrlParam<string>("cal_item", "", raw => (/^[\w:.-]{1,120}$/.test(raw) ? raw : undefined));
  const drawerItemId: string | null = drawerParam || null;
  const [pickedContact, setPickedContact] = useState<ContactChoice | null>(null);
  const [eventForm, setEventForm] = useState(EMPTY_EVENT);
  // The form as it was opened, so closing it can tell whether something typed would be lost.
  const [eventStart, setEventStart] = useState({ form: EMPTY_EVENT, contactId: undefined as number | undefined });
  const [editingEvent, setEditingEvent] = useState<CalendarItem | null>(null);
  const [eventProblem, setEventProblem] = useState<{ field: "title" | "date" | "time"; text: string } | null>(null);
  const [deletingEvent, setDeletingEvent] = useState<CalendarItem | null>(null);
  const [showEarlier, setShowEarlier] = useState(false);
  const setEvent = (patch: Partial<typeof EMPTY_EVENT>) => { setEventProblem(null); setEventForm(f => ({ ...f, ...patch })); };
  const openEventForm = (item: CalendarItem | null, contactName?: string) => {
    const clock = (value: string) => { const d = new Date(value); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
    const form = item
      ? { title: item.title, date: formatDateKey(new Date(item.startTime)), startTime: clock(item.startTime), endTime: clock(item.endTime), type: item.type, notes: item.description ?? "" }
      : { ...EMPTY_EVENT, date: selectedDate };
    setEditingEvent(item);
    setEventForm(form);
    setPickedContact(item?.contactId ? { id: item.contactId, name: contactName ?? "Name not available" } : null);
    setEventStart({ form, contactId: item?.contactId ?? undefined });
    setEventProblem(null);
    setShowAddDialog(true);
  };
  // The New button opens this page with ?create=event. The value is removed, so reloading does not open the form again.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("create") !== "event") return;
    url.searchParams.delete("create");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
    openEventForm(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeSearch]);
  const closeEventForm = () => {
    if (!mayDiscard(JSON.stringify(eventForm) !== JSON.stringify(eventStart.form) || pickedContact?.id !== eventStart.contactId)) return;
    setShowAddDialog(false);
  };

  const startOfMonth = new Date(currentYear, currentMonth, 1);
  // The reader's upper bound is exclusive. Preserve browser-local month
  // boundaries as instants rather than slicing UTC dates (which shifts zones).
  const endOfMonth = new Date(currentYear, currentMonth + 1, 1);
  const startParam = startOfMonth.toISOString();
  const endParam = endOfMonth.toISOString();

  const { data: calendarEvents, isLoading: eventsLoading, isError: eventsError, refetch: retryEvents } = useQuery<CalendarEvent[]>({
    queryKey: ["/api/calendar-events", startParam, endParam],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ start: startParam, end: endParam });
      const res = await fetch(`/api/calendar-events?${params}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Calendar events are unavailable.");
      return res.json();
    },
  });

  // The reader serves one calendar purpose at a time. "Account" reads the account-management calendar; every other
  // filter reads the sales calendar; "Local" makes no provider read at all.
  const appointmentPurpose: "sales" | "account" = sourceFilter === "account" ? "account" : "sales";
  const { data: appointmentRead, isLoading: appointmentsLoading, isError: appointmentsError, refetch: retryAppointments } = useQuery<AppointmentRead>({
    // Month-range reader: the selected window (exclusive end) and the chosen calendar, not the bounded "next 10" queue.
    queryKey: ["/api/appointments/range", startParam, endParam, appointmentPurpose],
    enabled: sourceFilter !== "local",
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ start: startParam, end: endParam, purpose: appointmentPurpose });
      const response = await fetch(`/api/appointments/range?${params}`, { credentials: "include", signal });
      // 409 is the reader's explicit "this purpose calendar is not configured" answer, not a failure and not "empty".
      if (response.status === 409) return { appointments: [], configured: false, status: "not_configured", purpose: appointmentPurpose, completeness: "unavailable" };
      if (!response.ok) throw new Error("Appointments are unavailable.");
      return response.json();
    },
    refetchInterval: 300000,
  });
  const { data: dealsRes, isLoading: dealsLoading, isError: dealsError, refetch: retryDeals } = useQuery<{ data: CalendarDeal[]; total: number }>({
    // Scoped range reader: only deals whose follow-up falls in the displayed month (exclusive end), in the user's scope.
    queryKey: ["/api/deals", { calendar: true, from: startParam, to: endParam }],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ limit: "2000", offset: "0", followUpFrom: startParam, followUpTo: endParam });
      const res = await fetch(`/api/deals?${params}`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Deal follow-ups are unavailable.");
      return res.json();
    },
  });
  const allDeals = dealsRes?.data;

  const saveEventMutation = useMutation({
    mutationFn: async ({ id, data }: { id?: number | string; data: Record<string, unknown> }) =>
      id === undefined ? apiRequest("POST", "/api/calendar-events", data) : apiRequest("PUT", `/api/calendar-events/${id}`, data),
    onSuccess: (_data, { id, data }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      setShowAddDialog(false);
      // Show the day the event is on now, so a new or moved event is in view.
      const day = formatDateKey(new Date(String(data.startTime)));
      setSelectedDate(day);
      if (day.slice(0, 7) !== `${currentYear}-${pad2(currentMonth + 1)}`) setMonthKey(day.slice(0, 7));
      toast({ title: id === undefined ? "Event added" : "Event saved" });
    },
    onError: (error: Error, { id }) => toastError(error, { title: id === undefined ? "The event was not added" : "The event was not saved" }),
  });

  const deleteEventMutation = useMutation({
    mutationFn: async (item: CalendarItem) => apiRequest("DELETE", `/api/calendar-events/${item.rawId}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      setDeletingEvent(null);
      setDrawerItemId("");
      toast({ title: "Event deleted" });
    },
  });

  const [fixingItemId, setFixingItemId] = useState<string | null>(null);
  const [fixDate, setFixDate] = useState<string>("");
  const [fixStartTime, setFixStartTime] = useState("09:00");
  const [fixDurationMinutes, setFixDurationMinutes] = useState("60");

  const fixEventDateMutation = useMutation({
    mutationFn: async ({ item, newDate, replacement }: {
      item: CalendarItem; newDate: string; replacement?: { startTime: string; durationMinutes: number };
    }) => {
      if (item.readOnly || item.source === "appointment") throw new Error("GoHighLevel appointments are read-only here.");
      if (item.source === "event") {
        return apiRequest("PUT", `/api/calendar-events/${item.rawId}`, moveCalendarEventToDate(item, newDate, replacement));
      }
      const iso = localCalendarDateAtTime(newDate, "09:00").toISOString();
      return apiRequest("PUT", `/api/deals/${item.rawId}`, { nextFollowUp: iso });
    },
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      setFixingItemId(null);
      setFixDate("");
      toast({ title: variables.item.source === "event" ? "Event date fixed" : "Follow-up date fixed" });
    },
    onError: (error: Error) => {
      toast({ title: "The date was not changed", description: error.message, variant: "destructive" });
    },
  });

  const removeInvalidDateMutation = useMutation({
    mutationFn: async (item: CalendarItem) => {
      if (item.readOnly || item.source === "appointment") throw new Error("GoHighLevel appointments are read-only here.");
      if (item.source === "event") {
        return apiRequest("DELETE", `/api/calendar-events/${item.rawId}`);
      }
      return apiRequest("PUT", `/api/deals/${item.rawId}`, { nextFollowUp: null });
    },
    onSuccess: (_data, item) => {
      queryClient.invalidateQueries({ queryKey: ["/api/calendar-events"] });
      queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      toast({ title: item.source === "event" ? "Event deleted" : "Follow-up date cleared" });
    },
    onError: (error: Error, item) => toastError(error, { title: item.source === "event" ? "The event was not deleted" : "The follow-up date was not cleared" }),
  });

  const calendarItems = useMemo(() => {
    const items: CalendarItem[] = [];

    calendarEvents?.forEach(evt => {
      items.push({
        id: `event_${evt.id}`,
        title: evt.title,
        type: evt.type || "meeting",
        startTime: evt.startTime as unknown as string,
        endTime: evt.endTime as unknown as string,
        description: evt.description,
        contactId: evt.contactId,
        dealId: evt.dealId,
        source: "event",
        sourceLabel: "CRM event",
        rawId: evt.id,
      });
    });

    (appointmentRead?.appointments ?? []).forEach(appt => {
      const dateValue = appt.startTime;
      const startDate = new Date(typeof dateValue === "number" ? dateValue : dateValue ?? "");
      if (Number.isFinite(startDate.getTime()) && !isCalendarStartInWindow(startDate, startOfMonth, endOfMonth)) return;
      items.push({
        id: `appointment_${appt.id}`,
        title: appt.title || appt.contactName || "Appointment",
        type: "meeting",
        startTime: typeof appt.startTime === "number" ? new Date(appt.startTime).toISOString() : appt.startTime ?? "",
        endTime: typeof appt.endTime === "number" ? new Date(appt.endTime).toISOString() : appt.endTime ?? "",
        contactId: appt.contactId,
        description: [
          appt.status ? `Status: ${plainLabel(appt.status)}` : "",
          appt.locationName || "",
        ].filter(Boolean).join(" · ") || undefined,
        source: "appointment",
        purpose: appt.purpose ?? appointmentRead?.purpose ?? appointmentPurpose,
        sourceLabel: (appt.purpose ?? appointmentRead?.purpose ?? appointmentPurpose) === "account" ? "Account calendar" : "Sales calendar",
        externalUrl: appt.ghlLink,
        readOnly: true,
        noShow: appt.noShow,
        rawId: appt.id,
      });
    });

    allDeals?.forEach(deal => {
      if (deal.nextFollowUp) {
        const followUpDate = new Date(deal.nextFollowUp);
        const isInRange = isCalendarStartInWindow(followUpDate, startOfMonth, endOfMonth);
        // Invalid dates can't be range-checked — surface them regardless of month so they aren't silently dropped.
        if (isInRange || isNaN(followUpDate.getTime())) {
          items.push({
            id: `deal_followup_${deal.id}`,
            title: dealName(deal),
            type: "follow-up",
            startTime: deal.nextFollowUp as unknown as string,
            endTime: deal.nextFollowUp as unknown as string,
            contactId: deal.contactId,
            dealId: deal.id,
            source: "deal",
            sourceLabel: "Deal follow-up",
            rawId: deal.id,
          });
        }
      }
    });

    return items;
  }, [calendarEvents, appointmentRead, allDeals, startOfMonth, endOfMonth, appointmentPurpose]);

  // "sales" and "account" show only that provider calendar; "local" shows only items saved in this CRM.
  const visibleItems = useMemo(() => calendarItems.filter(item =>
    sourceFilter === "all" ? true
    : sourceFilter === "local" ? item.source !== "appointment"
    : item.source === "appointment"), [calendarItems, sourceFilter]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    visibleItems.forEach(item => {
      const key = formatDateKey(new Date(item.startTime));
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(item);
    });
    map.forEach(items => items.sort((a, b) => a.startTime.localeCompare(b.startTime)));
    return map;
  }, [visibleItems]);

  const invalidDateEvents = eventsByDate.get(INVALID_DATE_KEY) || [];

  const daysInMonth = getDaysInMonth(currentYear, currentMonth);
  const firstDay = getFirstDayOfMonth(currentYear, currentMonth);

  const prevMonth = () => {
    if (currentMonth === 0) setMonthParts(currentYear - 1, 11);
    else setMonthParts(currentYear, currentMonth - 1);
  };

  const nextMonth = () => {
    if (currentMonth === 11) setMonthParts(currentYear + 1, 0);
    else setMonthParts(currentYear, currentMonth + 1);
  };

  const handleSubmitEvent = () => {
    const fail = (field: "title" | "date" | "time", text: string, id: string) => {
      setEventProblem({ field, text });
      document.getElementById(id)?.focus();
    };
    if (!eventForm.title.trim()) return fail("title", "Give the event a title.", "event-title");
    const start = new Date(`${eventForm.date}T${eventForm.startTime}:00`);
    const end = new Date(`${eventForm.date}T${eventForm.endTime}:00`);
    if (!eventForm.date || Number.isNaN(new Date(`${eventForm.date}T00:00:00`).getTime())) return fail("date", "Choose a full date.", "event-date");
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return fail("time", "Enter a start and an end time.", "event-start");
    // An event that already ran past midnight keeps doing so when it is edited.
    if (editingEvent) end.setDate(end.getDate() + Math.round((Date.parse(`${formatDateKey(new Date(editingEvent.endTime))}T00:00:00Z`) - Date.parse(`${formatDateKey(new Date(editingEvent.startTime))}T00:00:00Z`)) / 86_400_000));
    if (end <= start) return fail("time", "The end time must be after the start time.", "event-end");

    saveEventMutation.mutate({
      id: editingEvent?.rawId,
      data: {
        title: eventForm.title.trim(),
        description: eventForm.notes || (editingEvent ? null : undefined),
        startTime: start.toISOString(),
        endTime: end.toISOString(),
        type: eventForm.type,
        contactId: pickedContact?.id ?? (editingEvent ? null : undefined),
      },
    });
  };

  const selectedDayEvents = eventsByDate.get(selectedDate) || [];
  const drawerItem = drawerItemId ? calendarItems.find(item => item.id === drawerItemId) ?? null : null;

  // Contact names are read only for what is on screen (the selected day and the open drawer) through the authorized
  // single-contact reader. There is no first-N contact list; a contact the actor may not read keeps its id.
  const nameIds = useMemo(() => {
    const ids = new Set<number>();
    selectedDayEvents.forEach(item => { if (item.contactId) ids.add(item.contactId); });
    if (drawerItem?.contactId) ids.add(drawerItem.contactId);
    return [...ids].sort((a, b) => a - b).slice(0, MAX_NAME_LOOKUPS);
  }, [selectedDayEvents, drawerItem]);
  const { data: contactNames, isError: contactsError, refetch: retryContacts } = useQuery<{ names: Record<number, string>; failed: number }>({
    queryKey: ["/api/contacts", { calendarNames: nameIds }],
    enabled: nameIds.length > 0,
    queryFn: async ({ signal }) => {
      const names: Record<number, string> = {};
      let failed = 0;
      await Promise.all(nameIds.map(async id => {
        try {
          const res = await fetch(`/api/contacts/${id}`, { credentials: "include", signal });
          if (res.status === 403 || res.status === 404) return; // not visible to this actor: keep the id, not a failure
          if (!res.ok) { failed += 1; return; }
          const c = await res.json();
          const name = [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName || recordedEmail(c.email);
          if (name) names[id] = name; else failed += 1;
        } catch (error) {
          if ((error as Error).name === "AbortError") throw error;
          failed += 1;
        }
      }));
      return { names, failed };
    },
  });
  const contactMap = useMemo(() => new Map(Object.entries(contactNames?.names ?? {}).map(([id, name]) => [Number(id), name])), [contactNames]);
  const contactLookupFailed = contactsError || (contactNames?.failed ?? 0) > 0;

  useEffect(() => {
    // A month change can remove the opened item from the window; close instead of showing a stale drawer.
    // Only after every reader has settled: a restored URL item must not be dropped while its month is still loading.
    if (drawerItemId && !drawerItem && !eventsLoading && !dealsLoading && !appointmentsLoading) setDrawerItemId("");
  }, [drawerItemId, drawerItem, eventsLoading, dealsLoading, appointmentsLoading]);
  const todayKey = formatDateKey(today);
  const dealsPartial = Boolean(dealsRes && dealsRes.data.length < dealsRes.total);
  const appointmentPartial = Boolean(appointmentRead && (
    (typeof appointmentRead.exact !== "boolean" && !appointmentRead.completeness) ||
    (appointmentRead.exact === false && appointmentRead.completeness !== "provider_range") ||
    Boolean(appointmentRead.completeness && !["complete", "all_sources_exhausted", "provider_range"].includes(appointmentRead.completeness)) ||
    Boolean(appointmentRead.status && ["failed", "error", "unavailable", "partial"].includes(appointmentRead.status.toLowerCase())) ||
    appointmentRead.sourceStatus?.some(source => source.status === "failed" || source.truncated)
  ));

  const calendarCells: (number | null)[] = [];
  for (let i = 0; i < firstDay; i++) calendarCells.push(null);
  for (let d = 1; d <= daysInMonth; d++) calendarCells.push(d);
  while (calendarCells.length % 7) calendarCells.push(null);

  const loadingMonth = eventsLoading || dealsLoading;
  const isThisMonth = monthKey === todayKeyForUrl.slice(0, 7);
  const agendaDays = [...eventsByDate.entries()].filter(([key]) => key !== INVALID_DATE_KEY).sort(([x], [y]) => x.localeCompare(y));
  const earlierDays = isThisMonth && !showEarlier ? agendaDays.filter(([key]) => key < todayKey) : [];
  const dayLabel = (key: string, options: Intl.DateTimeFormatOptions) =>
    `${key === todayKey ? "Today, " : ""}${new Date(`${key}T00:00:00`).toLocaleDateString("en-US", options)}`;
  const nothingFound = sourceFilter !== "local" && appointmentsLoading
    ? "Loading appointments…"
    : eventsError || appointmentsError || dealsError
    ? "Part of the calendar could not be loaded, so something may be missing here."
    : appointmentRead?.configured === false
    ? "Nothing saved in this CRM. Appointments are not shown because the calendar is not connected."
    : appointmentPartial || dealsPartial
    ? "Nothing found, but the list may be incomplete."
    : "Nothing scheduled.";
  const eventRow = (evt: CalendarItem) => (
    <li key={evt.id} data-testid={`event-item-${evt.id}`}>
      <button type="button" onClick={() => setDrawerItemId(evt.id)} data-testid={`button-event-details-${evt.id}`}
        className="flex min-h-11 w-full items-start gap-3 rounded-md px-2 py-2 text-left hover-elevate">
        <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TYPE_COLORS[evt.type] || "bg-muted-foreground"}`} aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block break-words text-sm font-medium" data-testid={`text-event-title-${evt.id}`}>{evt.title}</span>
          <span className="block text-xs text-muted-foreground">
            <span data-testid={`text-event-time-${evt.id}`}>{formatTimes(evt)}</span>{", "}
            <span data-testid={`badge-event-type-${evt.id}`}>{typeLabel(evt.type).toLowerCase()}</span>
          </span>
          {evt.contactId && contactMap.get(evt.contactId) && contactMap.get(evt.contactId) !== evt.title && (
            <span className="block text-xs text-muted-foreground" data-testid={`text-event-contact-${evt.id}`}>{contactMap.get(evt.contactId)}</span>
          )}
          {evt.source !== "deal" && <span className="block text-xs text-muted-foreground" data-testid={`badge-event-source-${evt.id}`}>{evt.sourceLabel}</span>}
          {evt.noShow && <Badge variant="destructive" className="mt-1">No-show</Badge>}
        </span>
      </button>
    </li>
  );

  return (
    <div className={embedded ? "space-y-4" : "space-y-4 p-4 md:p-6 max-w-6xl mx-auto"} data-testid="calendar-page">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <CalendarIcon className="h-6 w-6 text-muted-foreground" />
          {embedded ? <h2 className="text-lg font-semibold" data-testid="text-calendar-title">Calendar</h2> : <PageTitle className="text-2xl font-bold" data-testid="text-calendar-title">Calendar</PageTitle>}
          <span className="text-xs text-muted-foreground" data-testid="text-calendar-timezone">
            {(Intl.DateTimeFormat().resolvedOptions().timeZone.split("/").pop() ?? "").replace(/_/g, " ")} time
          </span>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 max-sm:[&>button]:flex-1 max-sm:[&>button]:px-3 max-sm:[&_svg]:hidden sm:w-auto">
          {canUseProviderCreate && (
            <Button variant="outline" className="min-h-11" onClick={() => setShowProviderCreate(true)} data-testid="button-create-provider-appointment">
              <CalendarIcon className="h-4 w-4 mr-1" /> Book appointment
            </Button>
          )}
          <Button className="min-h-11" onClick={() => openEventForm(null)} data-testid="button-add-event">
            <Plus className="h-4 w-4 mr-1" /> Add event
          </Button>
        </div>
      </div>

      <AppointmentWindowPanel />

      <div className="space-y-1" data-testid="calendar-source-filter">
        <ToggleGroup
          type="single"
          variant="outline"
          value={sourceFilter}
          onValueChange={value => { if (value) setSourceFilter(value as SourceFilter); }}
          aria-label="Show"
          className="flex flex-wrap justify-start gap-2"
        >
          {SOURCE_FILTERS.map(option => (
            <ToggleGroupItem key={option.value} value={option.value} className="min-h-11 px-3"
              data-testid={`filter-source-${option.value}`}>
              {option.label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p className={`text-xs text-muted-foreground ${sourceFilter === "all" ? "max-sm:hidden" : ""}`} data-testid="text-source-filter-hint" role="status">
          {SOURCE_FILTERS.find(option => option.value === sourceFilter)?.hint}
        </p>
      </div>

      {appointmentRead?.configured === false && (
        <p className="rounded-md border bg-card px-3 py-2 text-sm" role="status" data-testid="text-calendar-not-configured">
          The {appointmentPurpose === "account" ? "account" : "sales"} calendar is not connected, so its appointments are not shown here. Events and follow-ups saved in this CRM are.
          {calendarRole === "admin" && <>{" "}<DashboardLink href="/dashboard/ghl-integration" className="font-medium text-primary underline">Connect it</DashboardLink></>}
        </p>
      )}

      {(eventsError || appointmentsError || dealsError || contactLookupFailed || dealsPartial || (appointmentPartial && appointmentRead?.configured !== false)) && (
        <Card className="border-amber-300 bg-amber-50/60 dark:bg-amber-950/20" role="status" data-testid="calendar-source-status">
          <CardContent className="space-y-2 p-4 text-sm">
            <p className="font-medium">Some calendar information is missing</p>
            {eventsError && <p className="flex flex-wrap items-center gap-2">Events added in this CRM could not be loaded.
              <Button size="sm" variant="outline" onClick={() => void retryEvents()}>Try again</Button></p>}
            {appointmentsError && <p className="flex flex-wrap items-center gap-2">Appointments could not be loaded, so some may be missing here.
              <Button size="sm" variant="outline" onClick={() => void retryAppointments()}>Try again</Button></p>}
            {dealsError && <p className="flex flex-wrap items-center gap-2">Deal follow-ups could not be loaded.
              <Button size="sm" variant="outline" onClick={() => void retryDeals()}>Try again</Button></p>}
            {contactLookupFailed && <p className="flex flex-wrap items-center gap-2">Contact names could not be loaded.
              <Button size="sm" variant="outline" onClick={() => void retryContacts()}>Try again</Button></p>}
            {dealsPartial && <p>Showing {dealsRes?.data.length} of {dealsRes?.total} deal follow-ups.</p>}
            {appointmentPartial && appointmentRead?.configured !== false && <p>{appointmentRead?.queueLimit ? `Only the first ${appointmentRead.queueLimit} appointments are shown.` : "The appointment list may be incomplete."}</p>}
            {appointmentRead?.asOf && <p className="text-xs text-muted-foreground">Last checked {formatStamp(appointmentRead.asOf)}</p>}
          </CardContent>
        </Card>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          <Card data-testid="calendar-grid-card">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <Button variant="outline" size="icon" aria-label="Previous month" onClick={prevMonth} data-testid="button-prev-month">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <div className="flex items-center gap-2">
                <CardTitle className="text-lg" data-testid="text-current-month">
                  {MONTH_NAMES[currentMonth]} {currentYear}
                </CardTitle>
                {(!isThisMonth || (!narrow && selectedDate !== todayKey)) && <Button variant="outline" size="sm" className="min-h-11 sm:min-h-9"
                  onClick={() => { setMonthKey(todayKey.slice(0, 7)); setSelectedDate(todayKey); }} data-testid="button-calendar-today">Today</Button>}
              </div>
              <Button variant="outline" size="icon" aria-label="Next month" onClick={nextMonth} data-testid="button-next-month">
                <ChevronRight className="h-4 w-4" />
              </Button>
            </CardHeader>
            <CardContent>
              {loadingMonth ? <div data-testid="calendar-loading"><Skeleton className="h-96" /></div> : narrow ? (
                <div className="space-y-3">
                  {earlierDays.length > 0 && (
                    <Button variant="outline" className="min-h-11 w-full" onClick={() => setShowEarlier(true)} data-testid="button-calendar-earlier">
                      Show {plural(earlierDays.length, "earlier day")}
                    </Button>
                  )}
                  <ol className="space-y-3" data-testid="calendar-agenda" aria-label={`${MONTH_NAMES[currentMonth]} ${currentYear}`}>
                    {agendaDays.slice(earlierDays.length).map(([dateKey, items]) => (
                      <li key={dateKey}>
                        <h3 className="border-b pb-1 text-sm font-semibold" data-testid={`calendar-agenda-day-${dateKey}`}>{dayLabel(dateKey, { weekday: "short", month: "short", day: "numeric" })}</h3>
                        <ul className="-mx-2">{items.map(eventRow)}</ul>
                      </li>
                    ))}
                    {agendaDays.length === earlierDays.length && (
                      <li className="text-sm text-muted-foreground" data-testid="calendar-agenda-empty">
                        {earlierDays.length ? nothingFound.replace("Nothing scheduled.", "Nothing else scheduled this month.") : nothingFound.replace("Nothing scheduled.", "Nothing scheduled this month.")}
                      </li>
                    )}
                  </ol>
                </div>
              ) : (
              <>
              <div className="grid grid-cols-7 overflow-hidden rounded-md border-l border-t" data-testid="calendar-grid">
                {DAY_NAMES.map(day => (
                  <div key={day} className="border-b border-r bg-muted/40 py-2 text-center text-xs font-medium text-muted-foreground" data-testid={`calendar-day-header-${day}`}>
                    {day}
                  </div>
                ))}
                {calendarCells.map((day, idx) => {
                  if (day === null) {
                    return <div key={`empty-${idx}`} className="border-b border-r bg-muted/20" />;
                  }
                  const dateKey = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
                  const dayEvents = eventsByDate.get(dateKey) || [];
                  const isToday = dateKey === todayKey;
                  const isSelected = dateKey === selectedDate;

                  return (
                    <button
                      key={dateKey}
                      type="button"
                      onClick={() => setSelectedDate(dateKey)}
                      aria-pressed={isSelected}
                      aria-label={`${dayLabel(dateKey, { weekday: "long", month: "long", day: "numeric" })}, ${dayEvents.length ? plural(dayEvents.length, "item") : "nothing scheduled"}`}
                      className={`flex min-h-[5.75rem]! min-w-0 flex-col items-stretch border-b border-r p-1 text-left ${
                        isSelected
                          ? "bg-primary/5 ring-2 ring-inset ring-primary"
                          : "hover-elevate"
                      }`}
                      data-testid={`calendar-day-${dateKey}`}
                    >
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-medium ${
                          isToday ? "bg-primary text-primary-foreground" : ""
                        }`}
                        data-testid={`text-day-number-${day}`}
                      >
                        {day}
                      </span>
                      <div className="mt-0.5 space-y-0.5">
                        {dayEvents.slice(0, 2).map(evt => (
                          <span key={evt.id} className="flex min-w-0 items-center gap-1 text-xs leading-4" data-testid={`dot-event-${evt.id}`}>
                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${TYPE_COLORS[evt.type] || "bg-muted-foreground"}`} />
                            <span className="truncate max-md:hidden">{evt.title}</span>
                          </span>
                        ))}
                        {dayEvents.length > 2 && (
                          <span className="block text-xs text-muted-foreground" data-testid={`text-more-events-${dateKey}`}>
                            {dayEvents.length - 2} more
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" data-testid="event-type-legend" aria-label="Colors">
                {EVENT_TYPES.map(type => (
                  <li key={type} className="flex items-center gap-1.5" data-testid={`legend-${type}`}>
                    <span className={`h-2 w-2 rounded-full ${TYPE_COLORS[type]}`} aria-hidden="true" />{typeLabel(type)}
                  </li>
                ))}
              </ul>
              </>
              )}
            </CardContent>
          </Card>

          {invalidDateEvents.length > 0 && (
            <Card className="mt-4 border-amber-300" data-testid="card-invalid-date-events">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm text-amber-700 dark:text-amber-400" data-testid="text-invalid-date-warning">
                  {plural(invalidDateEvents.length, "item")} without a valid date, so not on the calendar
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {invalidDateEvents.map(evt => (
                    <div key={evt.id} className="text-sm space-y-2 border-b last:border-b-0 pb-2 last:pb-0" data-testid={`row-invalid-date-event-${evt.id}`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{evt.title}</span>
                        <span className="text-xs text-muted-foreground shrink-0">Invalid date</span>
                      </div>
                      {evt.readOnly ? (
                        <p className="text-xs text-muted-foreground">Change this date in GoHighLevel.</p>
                      ) : fixingItemId === evt.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            type="date"
                            value={fixDate}
                            onChange={e => setFixDate(e.target.value)}
                            className="min-h-11 lg:min-h-9"
                            data-testid={`input-fix-date-${evt.id}`}
                          />
                          {evt.source === "event" && (
                            <>
                              <label className="text-xs">
                                Start time
                                <Input type="time" value={fixStartTime} onChange={e => setFixStartTime(e.target.value)}
                                  className="min-h-11 lg:min-h-9" data-testid={`input-fix-start-${evt.id}`} />
                              </label>
                              <label className="text-xs">
                                Duration (minutes)
                                <Input type="number" min={1} max={10080} step={1} value={fixDurationMinutes}
                                  onChange={e => setFixDurationMinutes(e.target.value)}
                                  className="min-h-11 lg:min-h-9" data-testid={`input-fix-duration-${evt.id}`} />
                              </label>
                              <p className="w-full text-xs text-muted-foreground">
                                Used only if the original start time or length is not valid.
                              </p>
                            </>
                          )}
                          <Button
                            size="sm"
                            className="min-h-11 lg:min-h-9"
                            disabled={!fixDate || fixEventDateMutation.isPending}
                            onClick={() => fixEventDateMutation.mutate({ item: evt, newDate: fixDate,
                              replacement: { startTime: fixStartTime, durationMinutes: Number(fixDurationMinutes) } })}
                            data-testid={`button-save-fix-${evt.id}`}
                          >
                            Save
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-11 lg:min-h-9"
                            onClick={() => { setFixingItemId(null); setFixDate(""); }}
                            data-testid={`button-cancel-fix-${evt.id}`}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-11 lg:min-h-9"
                            onClick={() => { setFixingItemId(evt.id); setFixDate(formatDateKey(today));
                              setFixStartTime("09:00"); setFixDurationMinutes("60"); }}
                            data-testid={`button-edit-invalid-date-${evt.id}`}
                          >
                            Fix date
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="min-h-11 text-destructive hover:text-destructive lg:min-h-9"
                            disabled={removeInvalidDateMutation.isPending}
                            onClick={() => evt.source === "event" ? setDeletingEvent(evt) : removeInvalidDateMutation.mutate(evt)}
                            data-testid={`button-delete-invalid-date-${evt.id}`}
                          >
                            {evt.source === "event" ? "Delete" : "Clear follow-up"}
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {!narrow && !loadingMonth && (
          <Card id="calendar-selected-day" className="self-start" data-testid="selected-day-events">
            <CardHeader className="pb-2">
              <CardTitle className="text-base" data-testid="text-selected-date">{dayLabel(selectedDate, { weekday: "long", month: "long", day: "numeric" })}</CardTitle>
            </CardHeader>
            <CardContent>
              {selectedDayEvents.length === 0
                ? <p className="text-sm text-muted-foreground" data-testid="text-no-events">{nothingFound}</p>
                : <ul className="-mx-2 divide-y">{selectedDayEvents.map(eventRow)}</ul>}
            </CardContent>
          </Card>
        )}
      </div>

      <Sheet open={!!drawerItem} onOpenChange={open => { if (!open) setDrawerItemId(""); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-md" data-testid="calendar-detail-drawer">
          {drawerItem && (
            <AppointmentDrawerBody
              item={drawerItem}
              contactName={drawerItem.contactId ? contactMap.get(drawerItem.contactId) : undefined}
              contactLookupFailed={contactLookupFailed}
              providerReadAt={drawerItem.source === "appointment" ? appointmentRead?.asOf : undefined}
              onEdit={() => openEventForm(drawerItem, drawerItem.contactId ? contactMap.get(drawerItem.contactId) : undefined)}
              onDelete={() => setDeletingEvent(drawerItem)}
            />
          )}
        </SheetContent>
      </Sheet>

      {canUseProviderCreate && (
        <Dialog open={showProviderCreate} onOpenChange={setShowProviderCreate}>
          <DialogContent className="max-h-[90vh] overflow-y-auto" data-testid="dialog-create-provider-appointment">
            <DialogHeader>
              <DialogTitle>Book appointment</DialogTitle>
              <DialogDescription>Adds an appointment to a GoHighLevel calendar. You check it before anything is booked.</DialogDescription>
            </DialogHeader>
            <BookingCreatePanel purpose={appointmentPurpose} canExecute={calendarRole === "admin"}
              onSettled={() => { void retryAppointments(); }} />
          </DialogContent>
        </Dialog>
      )}

      <Dialog open={showAddDialog} onOpenChange={open => { if (!open) closeEventForm(); }}>
        <DialogContent data-testid="dialog-add-event">
          <DialogHeader>
            <DialogTitle>{editingEvent ? "Edit event" : "Add event"}</DialogTitle>
            <DialogDescription data-testid="text-local-event-note">Saved in this CRM only. It does not book a GoHighLevel appointment or send a message.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1">
              <Label htmlFor="event-title">Title</Label>
              <Input id="event-title" value={eventForm.title} maxLength={300} onChange={e => setEvent({ title: e.target.value })}
                aria-invalid={eventProblem?.field === "title"} aria-describedby={eventProblem?.field === "title" ? "event-problem" : undefined} data-testid="input-event-title" />
              {eventProblem?.field === "title" && <p id="event-problem" role="alert" className="text-sm text-destructive">{eventProblem.text}</p>}
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div className="col-span-2 space-y-1 sm:col-span-1">
                <Label htmlFor="event-date">Date</Label>
                <Input id="event-date" type="date" value={eventForm.date} onChange={e => setEvent({ date: e.target.value })}
                  aria-invalid={eventProblem?.field === "date"} aria-describedby={eventProblem?.field === "date" ? "event-problem" : undefined} data-testid="input-event-date" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="event-start">Start time</Label>
                <Input id="event-start" type="time" value={eventForm.startTime} onChange={e => setEvent({ startTime: e.target.value })} data-testid="input-event-start-time" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="event-end">End time</Label>
                <Input id="event-end" type="time" value={eventForm.endTime} onChange={e => setEvent({ endTime: e.target.value })}
                  aria-invalid={eventProblem?.field === "time"} aria-describedby={eventProblem?.field === "time" ? "event-problem" : undefined} data-testid="input-event-end-time" />
              </div>
              {(eventProblem?.field === "time" || eventProblem?.field === "date") && <p id="event-problem" role="alert" className="col-span-full -mt-2 text-sm text-destructive">{eventProblem.text}</p>}
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-type">Type</Label>
              <Select value={eventForm.type} onValueChange={type => setEvent({ type })}>
                <SelectTrigger id="event-type" data-testid="select-event-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[...EVENT_TYPES, ...(EVENT_TYPES.includes(eventForm.type as EventType) ? [] : [eventForm.type])].map(t => (
                    <SelectItem key={t} value={t} data-testid={`option-event-type-${t}`}>{typeLabel(t)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <p className="text-sm font-medium">Contact (optional)</p>
              <AuthorizedContactPicker value={pickedContact} onSelect={setPickedContact} label="contact" testId="event-contact-picker" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="event-notes">Notes (optional)</Label>
              <Textarea id="event-notes" value={eventForm.notes} maxLength={5000} onChange={e => setEvent({ notes: e.target.value })} data-testid="input-event-notes" />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeEventForm} data-testid="button-cancel-event">Cancel</Button>
            <Button onClick={handleSubmitEvent} disabled={saveEventMutation.isPending} data-testid="button-submit-event">
              {saveEventMutation.isPending ? "Saving…" : editingEvent ? "Save event" : "Add event"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={!!deletingEvent} title={`Delete ${deletingEvent?.title ?? "this event"}?`}
        description="It is removed from the calendar for good. This cannot be undone." confirmLabel="Delete event" destructive
        busy={deleteEventMutation.isPending} problem={deleteEventMutation.isError ? "The event was not deleted. Try again." : undefined}
        onConfirm={() => deletingEvent && deleteEventMutation.mutate(deletingEvent)}
        onClose={() => { deleteEventMutation.reset(); setDeletingEvent(null); }} testId="dialog-delete-event" />
    </div>
  );
}

function formatStamp(value: string | null | undefined): string {
  if (!value) return "Not recorded";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Unknown time" : date.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
}

function DetailRow({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="space-y-0.5" data-testid={testId}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words text-sm">{children}</dd>
    </div>
  );
}

function AppointmentDrawerBody({ item, contactName, contactLookupFailed, providerReadAt, onEdit, onDelete }: {
  item: CalendarItem; contactName?: string; contactLookupFailed: boolean; providerReadAt?: string; onEdit: () => void; onDelete: () => void;
}) {
  const isAppointment = item.source === "appointment";
  const { user } = useAuth();
  const role = (user as { role?: string } | null | undefined)?.role;
  const detail = useQuery<AppointmentDetail>({
    queryKey: ["/api/appointments/detail", item.rawId],
    enabled: isAppointment,
    // Recorded occurrence and command state change as webhooks and commands land: always re-read when the drawer opens.
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async ({ signal }) => {
      const res = await fetch(`/api/appointments/${encodeURIComponent(String(item.rawId))}/detail`, { credentials: "include", signal });
      // The server answers 404 for an appointment this actor may not read. That is "not available to you", never "no
      // command recorded": it carries no occurrence and no command list, and the commands section says so.
      if (res.status === 404) return { appointmentId: String(item.rawId), recorded: false, denied: true, occurrence: null, lastObservation: null, commands: [] };
      if (!res.ok) throw new Error("Appointment detail is unavailable.");
      return res.json();
    },
  });
  const occurrence = detail.data?.occurrence;
  const listedStart = new Date(item.startTime).getTime();
  const recordedStart = occurrence?.startTime ? new Date(occurrence.startTime).getTime() : NaN;
  const startsDiffer = Number.isFinite(listedStart) && Number.isFinite(recordedStart) && listedStart !== recordedStart;
  return (
    <>
      <SheetHeader>
        <SheetTitle className="break-words pr-6" data-testid="drawer-title">{item.title}</SheetTitle>
        <SheetDescription data-testid="drawer-source">{item.sourceLabel}</SheetDescription>
      </SheetHeader>
      <dl className="mt-4 space-y-4">
        <DetailRow label="When" testId="drawer-when">
          {formatStamp(item.startTime)}{item.endTime && item.endTime !== item.startTime ? ` to ${formatTime(item.endTime)}` : ""}
          <span className="block text-xs text-muted-foreground">{(Intl.DateTimeFormat().resolvedOptions().timeZone.split("/").pop() ?? "").replace(/_/g, " ")} time</span>
        </DetailRow>
        <DetailRow label="Type">{typeLabel(item.type)}{item.noShow ? ", no-show" : ""}</DetailRow>
        {item.contactId && (
          <DetailRow label="Contact" testId="drawer-contact">
            <DashboardLink href={`/dashboard/contacts/${item.contactId}`} className="inline-flex min-h-11 items-center text-primary underline" data-testid="link-drawer-contact">{contactName ?? (contactLookupFailed ? "Open contact (the name could not be loaded)" : "Open contact")}</DashboardLink>
          </DetailRow>
        )}
        {item.description && <DetailRow label={isAppointment ? "Details" : "Notes"}><span className="whitespace-pre-wrap">{item.description}</span></DetailRow>}
      </dl>

      {!isAppointment ? (
        <div className="mt-6 space-y-3">
          {item.source === "event" ? (
            <div className="flex flex-wrap gap-2">
              <Button className="min-h-11" onClick={onEdit} data-testid="button-edit-event">Edit or move</Button>
              <Button variant="outline" className="min-h-11 text-destructive hover:text-destructive" onClick={onDelete} data-testid="button-delete-event">Delete</Button>
            </div>
          ) : (
            <Button asChild className="min-h-11"><DashboardLink href={`/dashboard/pipeline?id=${item.dealId}`} data-testid="link-drawer-deal">Open deal</DashboardLink></Button>
          )}
          <p className="text-xs text-muted-foreground" data-testid="drawer-local-note">
            {item.source === "event"
              ? "Saved in this CRM only. It is not a GoHighLevel appointment and sent no message."
              : "The follow-up date saved on this deal. Change it on the deal."}
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-5" data-testid="drawer-appointment-sections">
          <section aria-labelledby="drawer-occurrence-h" className="space-y-2" data-testid="drawer-occurrence">
            <h3 id="drawer-occurrence-h" className="text-sm font-semibold">Appointment status</h3>
            {detail.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading…</p>
              : detail.isError ? (
                <div role="alert" className="space-y-2 text-sm">
                  <p>The appointment status could not be loaded.</p>
                  <Button size="sm" variant="outline" className="min-h-11" onClick={() => void detail.refetch()} data-testid="button-retry-detail">Try again</Button>
                </div>
              ) : detail.data.denied ? (
                <p className="text-sm text-muted-foreground" role="status" data-testid="drawer-detail-denied">
                  You do not have access to the status of this appointment.
                </p>
              ) : !detail.data.recorded || !occurrence ? (
                <p className="text-sm text-muted-foreground" data-testid="drawer-not-recorded">
                  No status has been recorded for this appointment, so it is not known whether it is still the current one.
                </p>
              ) : (
                <dl className="space-y-2">
                  <DetailRow label="Status"><Badge variant="secondary" data-testid="drawer-recorded-status">{plainLabel(occurrence.status)}</Badge></DetailRow>
                  <DetailRow label="Current meeting" testId="drawer-current">
                    {occurrence.current
                      ? "Yes, this is the current meeting for this contact."
                      : occurrence.currentAppointmentId
                        ? "No, another open appointment is current for this contact."
                        : "No, this appointment is closed or was replaced, and no other is open."}
                  </DetailRow>
                  <DetailRow label="Start time on record">{formatStamp(occurrence.startTime)}</DetailRow>
                  <DetailRow label="Rescheduled">{plural(occurrence.rescheduleCount, "time")}</DetailRow>
                  {startsDiffer && <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="drawer-start-differs">
                    This start time is different from the one in GoHighLevel, which is shown at the top.</p>}
                </dl>
              )}
          </section>

          <section aria-labelledby="drawer-observation-h" className="space-y-2" data-testid="drawer-observation">
            <h3 id="drawer-observation-h" className="text-sm font-semibold">Last checked</h3>
            <dl className="space-y-2">
              <DetailRow label="Calendar last checked">{providerReadAt ? formatStamp(providerReadAt) : "Not recorded"}</DetailRow>
              <DetailRow label="Last update from GoHighLevel">
                {detail.data?.lastObservation ? formatStamp(detail.data.lastObservation.eventAt) : detail.isPending ? "Loading…" : "Not recorded"}
              </DetailRow>
            </dl>
          </section>

          <section aria-labelledby="drawer-commands-h" className="space-y-2" data-testid="drawer-commands">
            <h3 id="drawer-commands-h" className="text-sm font-semibold">Changes made from this CRM</h3>
            {detail.isPending ? <p role="status" className="text-sm text-muted-foreground">Loading…</p>
              : detail.isError ? <p className="text-sm text-muted-foreground">These could not be loaded.</p>
              : detail.data.denied ? <p className="text-sm text-muted-foreground" data-testid="drawer-commands-denied">You do not have access to these.</p>
              : detail.data.commands.length === 0 ? (
                <p className="text-sm text-muted-foreground" data-testid="drawer-no-commands">No changes have been made from this CRM.</p>
              ) : (
                <ul className="space-y-2">
                  {detail.data.commands.map((command, index) => (
                    <li key={`${command.startedAt}-${index}`} className="rounded-md border p-2 text-sm" data-testid={`drawer-command-${command.state}`}>
                      <span className="font-medium capitalize">{command.operation}</span>
                      <span className="block text-xs">{COMMAND_STATE_COPY[command.state]}</span>
                      <span className="block text-xs text-muted-foreground">Sent {formatStamp(command.startedAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
          </section>

          {detail.data && !detail.data.denied && detail.data.notifications && (
            <section aria-labelledby="drawer-notifications-h" className="space-y-2" data-testid="drawer-notifications">
              <h3 id="drawer-notifications-h" className="text-sm font-semibold">Confirmation and reminders</h3>
              <ul className="space-y-2 text-sm">
                <li className="rounded-md border p-2" data-testid="drawer-notification-sms">
                  <span className="font-medium">Confirmation text (sent by the CRM)</span>
                  <span className="block text-xs">{plainLabel(detail.data.notifications.confirmationSms.state)}</span>
                  <span className="block text-xs text-muted-foreground">{detail.data.notifications.confirmationSms.note}</span>
                </li>
                <li className="rounded-md border p-2" data-testid="drawer-notification-email">
                  <span className="font-medium">Confirmation email and reminders</span>
                  <span className="block text-xs">Sent by GoHighLevel, not checked here</span>
                  <span className="block text-xs text-muted-foreground">{detail.data.notifications.confirmationEmail.note}</span>
                </li>
              </ul>
            </section>
          )}

          {item.contactId && (role === "admin" || role === "manager") && !detail.data?.denied && (
            <BookingCommandPanel
              key={String(item.rawId)} appointmentId={String(item.rawId)} contactId={item.contactId} title={item.title.slice(0, 120)}
              purpose={item.purpose ?? "sales"} startTime={item.startTime} endTime={item.endTime} canExecute={role === "admin"}
              onSettled={() => { void detail.refetch(); }} />
          )}
          <p className="text-xs text-muted-foreground">Nothing changes in GoHighLevel until you check a change above and apply it.</p>
          {item.externalUrl && <a href={item.externalUrl} target="_blank" rel="noopener noreferrer"
            className="inline-flex min-h-11 items-center text-sm text-primary underline">Open appointment</a>}
        </div>
      )}
    </>
  );
}
