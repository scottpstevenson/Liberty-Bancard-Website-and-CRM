import { PageTitle } from "@/components/ui/page-header";
import {TechnicalDetails} from "@/components/crm/TechnicalDetails";
import {RecordChangeActions} from "@/components/crm/RecordChangeActions";
import {SavedViewTable} from "@/components/crm/SavedViewPresentation";
import {useSavedViewLayout} from "@/hooks/use-saved-view-layout";
import {sortSavedRows} from "@shared/saved-view-presentation";
import {HandoffInbox} from "@/components/crm/RecordHandoffs";
import {OwnershipQueue} from "@/components/work/OwnershipQueue";
import {OwnershipReviewDialog} from "@/components/work/OwnershipReviewRequest";
import { useState, useEffect, useLayoutEffect, useRef, Fragment, type MouseEvent, type ReactNode } from "react";
import { useSearch, useLocation, Link } from "wouter";
import { taskCohortState, buildTaskCohortHref, buildTaskSelectionHref, isOverdueTask, taskStateFilters } from "@/lib/crm-destination-state";
import { matchesTaskSearch, taskActionVerb, taskDueText, taskEmptyState, taskPriorityLabel, taskRelatedLinks } from "@/lib/task-presentation";
import { mayDiscard } from "@/lib/discard-changes";
import { plainTaskText } from "@shared/task-text";
import { plural } from "@shared/crm-format";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { workOwner, isUnassignedWork, canClaimUnassignedWork, summarizeUnassigned, unassignedBlocker, claimConflictMessage } from "@/lib/unassigned-work";
import { UnassignedQueueBanner } from "@/components/work/UnassignedQueueBanner";
import { TaskSourceReviewQueue } from "@/components/work/TaskRecordedRelationships";
import { TaskPicker } from "@/components/work/TaskPicker";
import { SelectedTaskPanel } from "@/components/work/SelectedTaskPanel";
import { useAuthorizedSelectedRecord } from "@/hooks/use-authorized-selected-record";
import { formatBusinessDateTime, businessZoneNote, businessInputToInstant, instantToBusinessInput } from "@shared/business-time";
import { useWorkCommands, invalidateWorkFacts } from "@/hooks/use-work-commands";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useAuth } from "@/hooks/use-auth";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { apiRequest, queryClient, protectedScope } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Plus, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Sparkles, Loader2, ChevronDown, UserPlus, CheckCircle, Trash2, MessageSquare, MoreHorizontal, Pencil, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";
import Comments from "@/components/Comments";
import SavedFilterBar from "@/components/SavedFilterBar";
import DashboardErrorState from "@/components/DashboardErrorState";
import { DataState } from "@/components/ui/data-state";
import { PageHeader } from "@/components/crm/CrmPresentation";
import { toastError } from "@/lib/toast-helpers";
import type { Task } from "@shared/schema";
import { isSlaGeneratedTask } from "@/lib/task-source";

const STATUS_OPTIONS = ["pending", "in_progress", "completed", "cancelled"] as const;
const PRIORITY_OPTIONS = ["low", "normal", "high", "urgent"] as const;
const EMPTY_TASK = { title: "", description: "", assignedTo: "", dueDate: "", priority: "normal", dealId: "", contactId: "", ticketId: "" };
const sameFields = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).every(key => a[key] === b[key]);
/** A date typed without its time reads as empty, so the browser is asked before the due date is dropped without a word. */
/** A name typed into a picker but never picked would save as nobody, so the form stops and points at it. */
const nameNotPicked = () => Boolean(document.querySelector('[role="dialog"] input[data-unpicked]'));
const NOT_PICKED = "You typed a name but did not pick one. Choose it from the list, or clear the box.";
const dueHalfTyped = (testId: string) => Boolean(document.querySelector<HTMLInputElement>(`[data-testid="${testId}"]`)?.validity.badInput);
const HALF_DUE = "Finish the due date and time, or clear it.";
/** Rows drawn before "Show more". The whole authorized list is already loaded, so this only limits what is on screen. */
const TASKS_PER_PAGE = 25;

function TasksHeader({ embedded, title, count, actions, testId }: {
  embedded: boolean; title: string; count: ReactNode; actions?: ReactNode; testId?: string;
}) {
  if (!embedded) return <div><PageHeader title={title} actions={actions} testId={testId} /><p className="text-sm text-muted-foreground">{count}</p></div>;
  return <div className="flex flex-wrap items-center justify-between gap-2" data-testid={testId}>
    <div className="flex flex-wrap items-baseline gap-x-2"><PageTitle className="text-lg font-semibold">{title}</PageTitle><span className="text-sm text-muted-foreground" data-testid="text-tasks-count">{count}</span></div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </div>;
}

type TaskSort = { field: string; direction: "asc" | "desc" };
const DEFAULT_TASK_SORT: TaskSort = { field: "dueDate", direction: "asc" };

/** The element that scrolls the page: the dashboard scrolls inside its own frame, not the window. */
function scrollFrame(from: Element | null): Element | null {
  for (let el = from?.parentElement ?? null; el; el = el.parentElement) if (el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
  return document.scrollingElement;
}

function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !isNaN(value.getTime());
}

function formatDueDate(dueDate: Task["dueDate"]): string {
  if (!dueDate) return "Not recorded";
  const parsed = new Date(dueDate);
  return isValidDate(parsed) ? formatBusinessDateTime(parsed) : "Invalid due date";
}

function humanizeUnknownLabel(value: string): string {
  return value
    .replace(/[_-]+/g, " ")
    .trim()
    .toLowerCase()
    .replace(/^\w/, (w) => w.toUpperCase()) || "Not recorded";
}

function getStatusLabel(status: string | null): string {
  switch (status) {
    case "pending": return "Pending";
    case "in_progress": return "In progress";
    case "completed": return "Completed";
    default: return status ? humanizeUnknownLabel(status) : "Not recorded";
  }
}

/** Only a priority that changes what to do first gets a badge; the rest stays quiet text. */
const raisedPriority = (priority: string | null) => priority === "urgent" || priority === "high";

function getNextStatus(status: string | null): "in_progress" | "completed" | null {
  switch (status) {
    case "pending": return "in_progress";
    case "in_progress": return "completed";
    default: return null;
  }
}

export default function Tasks({ embedded = false }: { embedded?: boolean }) {
  const { toast } = useToast();
  const {user}=useAuth();
  const aiCapability=useToolCapability("ai");
  const [createOpen, setCreateOpen] = useState(false);
  // The status and due cohort live in the URL (registered selectors parsed here), so direct entry, reload and Back/Forward
  // restore the same list the Today action counted.
  const cohortSearch = useSearch();
  const [, navigateCohort] = useLocation();
  const cohort = taskCohortState(cohortSearch);
  // Exact selected task (`taskId`): read through the actor-scoped single-task authority, independent of the list filters.
  const selectedTask = useAuthorizedSelectedRecord<Task>("/api/tasks", cohortSearch, "taskId");
  // Opened from this list, "Back to tasks" is the browser's own Back, so pressing Back afterwards does not land here twice.
  const openedFromList = useRef<number | null>(null);
  useEffect(() => { if (selectedTask.id !== null && selectedTask.id !== openedFromList.current) openedFromList.current = null; }, [selectedTask.id]);
  const clearSelectedTask = () => {
    if (selectedTask.id !== null && selectedTask.id === openedFromList.current) window.history.back();
    else navigateCohort(buildTaskSelectionHref(window.location.href, null), { replace: true });
  };
  const filterStatus: string = cohort.status;
  const filterDue = cohort.due;
  const filterOwner = cohort.owner;
  const setCohort = (status: string, due: "all" | "overdue", owner: "all" | "mine" | "unassigned" = filterOwner) => {
    const safeStatus = (taskStateFilters as readonly string[]).includes(status) ? status as typeof taskStateFilters[number] : "all";
    navigateCohort(buildTaskCohortHref(window.location.href, { status: safeStatus, due, owner, requestTasks: cohort.requestTasks }));
  };
  const clearRequestCohort = () => navigateCohort(buildTaskCohortHref(window.location.href, { status: filterStatus as typeof taskStateFilters[number], due: filterDue, owner: filterOwner, requestTasks: "all" }));
  const setFilterStatus = (status: string) => setCohort(status, filterDue);
  const [showFilters,setShowFilters]=useState(false);
  const [filterSource, setFilterSource] = useState<string>("all");
  const [searchText, setSearchText] = useState("");
  const [selectedTaskIds, setSelectedTaskIds] = useState<Set<number>>(new Set());
  const [selectAll, setSelectAll] = useState(false);
  const [bulkAssignOpen, setBulkAssignOpen] = useState(false);
  const [bulkAssignTo, setBulkAssignTo] = useState("");
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);
  const [visibleRows, setVisibleRows] = useState(TASKS_PER_PAGE);
  const [reviewTask, setReviewTask] = useState<Task | null>(null);
  const [showOwnership, setShowOwnership] = useState(() => new URLSearchParams(cohortSearch).has("ownershipQueue"));
  const staffName = useOwnerNames();
  const [expandedTaskId, setExpandedTaskId] = useState<number | null>(null);
  const [editTaskId, setEditTaskId] = useState<number | null>(null);
  const [editTaskFence, setEditTaskFence] = useState(0);
  const [editTaskFields, setEditTaskFields] = useState({
    title: "",
    description: "",
    assignedTo: "",
    dueDate: "",
    priority: "normal",
  });
  const editOriginal = useRef(editTaskFields);
  const [formProblem, setFormProblem] = useState<{ field: "title" | "due" | "picker"; text: string } | null>(null);

  const handleSourceFilterChange = (value: string) => {
    setFilterSource(value);
    setSelectedTaskIds(new Set());
    setSelectAll(false);
    setBulkAssignOpen(false);
    setBulkDeleteConfirmOpen(false);
  };

  const handleStatusFilterChange = (value: string) => {
    setFilterStatus(value);
    setSelectedTaskIds(new Set());
    setSelectAll(false);
    setBulkAssignOpen(false);
    setBulkDeleteConfirmOpen(false);
  };

  const [newTask, setNewTask] = useState(EMPTY_TASK);
  // What the form opened with: a follow-up arrives half filled in, and that alone is nothing to lose.
  const newTaskStart = useRef(EMPTY_TASK);
  const openCreate = (start = EMPTY_TASK) => { newTaskStart.current = start; setNewTask(start); setFormProblem(null); setCreateOpen(true); };
  const closeCreate = () => { if (mayDiscard(!sameFields(newTask, newTaskStart.current))) { setCreateOpen(false); setNewTask(EMPTY_TASK); setFormProblem(null); } };
  const closeEdit = () => { if (mayDiscard(!sameFields(editTaskFields, editOriginal.current))) { setEditTaskId(null); setFormProblem(null); } };
  const actorContext=JSON.stringify(protectedScope(user));
  const commandContext=JSON.stringify([actorContext,filterSource,filterStatus,filterDue,filterOwner,cohort.requestTasks,createOpen,editTaskId,[...selectedTaskIds].sort()]);
  const currentContext=useRef(commandContext);currentContext.current=commandContext;
  const mutationBoundary={onMutate:()=>commandContext};
  const accepts=(submitted:string|undefined)=>submitted===currentContext.current;
  useEffect(()=>{
    setSelectedTaskIds(new Set());setSelectAll(false);setCreateOpen(false);setEditTaskId(null);
    setBulkAssignOpen(false);setBulkDeleteConfirmOpen(false);setExpandedTaskId(null);setBulkAssignTo("");setReviewTask(null);
    setNewTask(EMPTY_TASK);setSearchText("");setFormProblem(null);
    setEditTaskFields({title:"",description:"",assignedTo:"",dueDate:"",priority:"normal"});
  },[actorContext]);

  useEffect(()=>{
    const params=new URLSearchParams(cohortSearch);
    if(params.get("create")!=="task")return;
    params.delete("create");
    navigateCohort("/dashboard/tasks-appointments"+(params.size?"?"+params:""),{replace:true});
    openCreate();
  },[cohortSearch]);
  const requestedOwnershipQueue = new URLSearchParams(cohortSearch).get("ownershipQueue");
  useEffect(() => { if (requestedOwnershipQueue) setShowOwnership(true); }, [requestedOwnershipQueue]);
  const listKey = JSON.stringify([filterStatus, filterDue, filterOwner, filterSource, cohort.requestTasks, searchText]);
  // Another list, however it was reached (a filter, or the browser's Back button), starts with nothing ticked.
  useEffect(() => { setVisibleRows(TASKS_PER_PAGE); setSelectedTaskIds(new Set()); setSelectAll(false); setBulkDeleteConfirmOpen(false); }, [listKey]);
  const { data: tasks, isLoading, isError, refetch } = useQuery<Task[]>({
    queryKey: ["/api/tasks", filterSource],
    queryFn: async ({signal}) => {
      const params = new URLSearchParams();
      if (filterSource === "sla" || filterSource === "manual") {
        params.set("source", filterSource);
      }
      const url = params.toString() ? `/api/tasks?${params.toString()}` : "/api/tasks";
      const data=await (await apiRequest("GET",url,undefined,undefined,signal)).json();
      if(!Array.isArray(data)||!data.every(task=>Number.isSafeInteger(task.id)&&Number.isInteger(task.authorityFence)
        &&typeof task.title==="string"&&typeof task.status==="string"))throw new Error("Invalid authorized task collection");
      return data;
    },
  });

  // Request-linked work groups (Website requests counts on Today/Overview). The server returns the ids its own count used, so
  // this list selects exactly those tasks; a failed or forbidden read says so and never falls back to the unfiltered list.
  const requestCohortAllowed = user?.role === "admin" || user?.role === "manager";
  const requestCohortRead = useQuery<{ cohort: string; asOf: string; taskIds: number[] }>({
    queryKey: ["/api/lead-ops/inbound-requests/task-cohort", cohort.requestTasks],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/lead-ops/inbound-requests/task-cohort?cohort=${encodeURIComponent(cohort.requestTasks)}`, undefined, undefined, signal)).json(),
    enabled: cohort.requestTasks !== "all" && requestCohortAllowed,
    staleTime: 0, gcTime: 0, retry: false,
  });
  const requestCohortIds = cohort.requestTasks !== "all" && requestCohortAllowed && requestCohortRead.data && !requestCohortRead.isError
    ? new Set(requestCohortRead.data.taskIds) : null;
  const requestCohortLabel = cohort.requestTasks === "due_today" ? "Request tasks due today (Eastern time)" : "Request tasks overdue (due before today, Eastern time)";

  const workCommands = useWorkCommands("task", selectedTaskIds, tasks);
  const createTaskMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/tasks", workCommands.create(data));
      return res.json();
    },
    onSuccess: (_data,_variables,submitted) => {
      workCommands.finishCreate(_variables);
      invalidateWorkFacts();if(!accepts(submitted))return;
      setCreateOpen(false);
      setNewTask(EMPTY_TASK);
      toast({ title: "Task created" });
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      toastError(err, { title: "The task was not created" });
    },
  });

  const updateTaskMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async ({ id, ...data }: { id: number } & Record<string, unknown>) => {
      const res = await apiRequest("PUT", `/api/tasks/${id}`, data);
      return res.json();
    },
    onSuccess: (_data,variables,submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      const status = (variables as { status?: string }).status;
      toast({ title: status === "in_progress" ? "Task started" : status === "completed" ? "Task completed" : status === "pending" ? "Task reopened" : "Task saved" });
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      toastError(err, { title: "The task was not changed" });
    },
  });

  // Single-record claim through the same fenced edit command as Edit: it carries the task's current version, so a task that
  // changed or was claimed elsewhere is refused (409) rather than overwritten. The server decides eligibility.
  const claimTaskMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async (task: Task) => {
      if (!user?.email) throw new Error("Your account email is unavailable, so the claim cannot be recorded. Reload and try again.");
      const res = await apiRequest("PUT", `/api/tasks/${task.id}`, workCommands.edit(task, { assignedTo: user.email }));
      return res.json();
    },
    onSuccess: (_data, task, submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      toast({ title: "Task assigned to you", description: task.title });
    },
    onError: (err: Error, task, submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      toast({ title: "The task was not assigned to you", description: claimConflictMessage(err), variant: "destructive" });
    },
  });

  const generateTasksMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async () => {
      if(aiCapability.blocked)throw new Error(aiCapability.reason);
      const res = await apiRequest("POST", "/api/ai/generate-tasks");
      return res.json();
    },
    onSuccess: (data: { generated: number },_variables,submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      toast({ title: `${plural(data.generated, "task")} added`, description: "Based on deals that have stalled, late replies and leads nobody has called lately." });
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      toastError(err, { title: "No tasks were added" });
    },
  });

  const bulkAssignMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async ({ taskIds, assignedTo }: { taskIds: number[]; assignedTo: string }) => {
      const res = await apiRequest("POST", "/api/tasks/bulk-assign", workCommands.bulk(taskIds, { assignedTo }));
      return res.json();
    },
    onSuccess: (data,_variables,submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      setSelectedTaskIds(new Set());
      setBulkAssignOpen(false);
      setBulkAssignTo("");
      toast({ title: data.replayed ? "Assignment already saved" : data.count ? `${plural(data.count, "task")} assigned` : "No change. They already own these tasks." });
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      toastError(err, { title: "The tasks were not assigned" });
    },
  });

  const bulkCompleteMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async (taskIds: number[]) => {
      const res = await apiRequest("POST", "/api/tasks/bulk-complete", workCommands.bulk(taskIds));
      return res.json();
    },
    onSuccess: (data,_variables,submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      setSelectedTaskIds(new Set());
      toast({ title: data.replayed ? "Completion already saved" : `${plural(data.changed, "task")} completed` });
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      toastError(err, { title: "The tasks were not completed" });
    },
  });

  const bulkDeleteMutation = useMutation({
    ...mutationBoundary,
    mutationFn: async (taskIds: number[]): Promise<{ deleted: number; requested: number; replayed:boolean }> => {
      // A rep may move a task of their own, one at a time. Moving many at once is a manager's command.
      const one = taskIds.length === 1 ? tasks?.find(t => t.id === taskIds[0]) : undefined;
      if (one) {
        const receipt = await (await apiRequest("DELETE", `/api/tasks/${one.id}`, workCommands.edit(one, {}))).json();
        return { deleted: receipt.changed ?? 1, requested: 1, replayed: receipt.replayed === true };
      }
      const res = await apiRequest("POST", "/api/tasks/bulk-delete", workCommands.bulk(taskIds));
      const data = await res.json();
      return { deleted: data.deleted, requested: taskIds.length,replayed:data.replayed };
    },
    onSuccess: ({ deleted, requested,replayed },_variables,submitted) => {
      invalidateWorkFacts();if(!accepts(submitted))return;
      setSelectedTaskIds(new Set());
      setBulkDeleteConfirmOpen(false);
      if (replayed) {
        toast({ title: "Already moved to Trash", description: `${plural(deleted, "task")} moved the first time. Nothing else changed.` });
      } else if (deleted < requested) {
        toast({ title: `${deleted} of ${plural(requested, "task")} moved to Trash`, description: "The others may already be there.", variant: "default" });
      } else {
        toast({ title: `${plural(deleted, "task")} moved to Trash`, description: "You can restore from Trash." });
      }
    },
    onError: (err: Error,_variables,submitted) => {
      if(!accepts(submitted))return;
      setBulkDeleteConfirmOpen(false);
      toastError(err, { title: "The tasks were not moved to Trash" });
    },
  });

  const toggleTaskSelection = (taskId: number) => {
    setSelectedTaskIds((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) {
        next.delete(taskId);
      } else {
        next.add(taskId);
      }
      return next;
    });
  };

  // A refused save takes the person to the field that needs fixing, even when it has scrolled out of view.
  useEffect(() => {
    if (formProblem) document.querySelector<HTMLElement>(`[role="dialog"] ${formProblem.field === "picker" ? "input[data-unpicked]" : '[aria-invalid="true"]'}`)?.focus();
  }, [formProblem]);

  const handleCreateTask = () => {
    if (!newTask.title.trim()) return setFormProblem({ field: "title", text: "Give the task a title." });
    if (dueHalfTyped("input-task-duedate")) return setFormProblem({ field: "due", text: HALF_DUE });
    if (nameNotPicked()) return setFormProblem({ field: "picker", text: NOT_PICKED });
    setFormProblem(null);
    const payload: Record<string, unknown> = {
      title: newTask.title.trim(),
      description: newTask.description || undefined,
      assignedTo: newTask.assignedTo || undefined,
      priority: newTask.priority,
    };
    if (newTask.dueDate) {
      const due = businessInputToInstant(newTask.dueDate);
      if (!due) return setFormProblem({ field: "due", text: HALF_DUE });
      payload.dueDate = due.toISOString();
    }
    if (newTask.dealId) payload.dealId = Number(newTask.dealId);
    if (newTask.contactId) payload.contactId = Number(newTask.contactId);
    if (newTask.ticketId) payload.ticketId = Number(newTask.ticketId);
    createTaskMutation.mutate(payload);
  };

  const openEditTask = (task: Task) => {
    // The edit field shows business-zone wall time, the same zone every due time is displayed in.
    const dueDateLocal = instantToBusinessInput(task.dueDate);
    editOriginal.current = {
      title: task.title || "",
      description: task.description || "",
      assignedTo: task.assignedTo || "",
      dueDate: dueDateLocal,
      priority: taskPriorityLabel(task.priority).toLowerCase(),
    };
    setEditTaskFields(editOriginal.current);
    setFormProblem(null);
    setEditTaskId(task.id);
    setEditTaskFence(task.authorityFence);
  };

  const handleSaveEditTask = () => {
    if (!editTaskId) return;
    if (!editTaskFields.title.trim()) return setFormProblem({ field: "title", text: "Give the task a title." });
    if (dueHalfTyped("input-edit-task-duedate")) return setFormProblem({ field: "due", text: HALF_DUE });
    if (nameNotPicked()) return setFormProblem({ field: "picker", text: NOT_PICKED });
    const editedDue = editTaskFields.dueDate ? businessInputToInstant(editTaskFields.dueDate) : null;
    if (editTaskFields.dueDate && !editedDue) return setFormProblem({ field: "due", text: HALF_DUE });
    setFormProblem(null);
    // Explicitly send null for cleared optional fields so the server can persist the clear.
    const all: Record<string, unknown> = {
      title: editTaskFields.title.trim(),
      description: editTaskFields.description.trim() || null,
      assignedTo: editTaskFields.assignedTo.trim() || null,
      priority: editTaskFields.priority,
      // Send null when dueDate is cleared so the server actually removes the deadline.
      dueDate: editedDue ? editedDue.toISOString() : null,
    };
    // Only what was changed is sent, so correcting a title never re-decides who owns the task.
    const payload = Object.fromEntries(Object.entries(all).filter(([key]) => editTaskFields[key as keyof typeof editTaskFields] !== editOriginal.current[key as keyof typeof editTaskFields]));
    if (!Object.keys(payload).length) return setEditTaskId(null);
    updateTaskMutation.mutate(
      { id: editTaskId, ...workCommands.edit({ id: editTaskId, authorityFence: editTaskFence }, payload) },
      {
        onSuccess: (_data,_variables,submitted) => {if(accepts(submitted))setEditTaskId(null);},
      }
    );
  };

  const handleAdvanceStatus = (task: Task) => {
    const next = getNextStatus(task.status);
    if (!next) return;
    setStatus(task, next);
  };
  // Finishing a task moves its row, which drops the keyboard focus. It goes on to the task that takes the row's place.
  const actedAt = useRef<number | null>(null);
  const setStatus = (task: Task, status: "pending" | "in_progress" | "completed") => {
    actedAt.current = shownTasks.findIndex(t => t.id === task.id);
    updateTaskMutation.mutate({ id: task.id, ...workCommands.edit(task, { status }) });
  };

  const savedTaskLayout=useSavedViewLayout("task");
  // A clicked column heading wins, then a saved view's own order, then whatever is due first.
  const [columnSort, setColumnSort] = useState<TaskSort | null>(null);
  const taskSorts = columnSort ? [columnSort] : savedTaskLayout.sorts.length ? savedTaskLayout.sorts : [DEFAULT_TASK_SORT];
  const sortHead = (field: string, label: string) => {
    const on = taskSorts[0]?.field === field ? taskSorts[0].direction : null;
    const Icon = on === "asc" ? ArrowUp : on === "desc" ? ArrowDown : ArrowUpDown;
    return <button type="button" className="-mx-1 inline-flex min-h-9 items-center gap-1 rounded px-1 font-medium hover:text-foreground focus-visible:outline focus-visible:outline-2" data-testid={`sort-tasks-${field}`}
      onClick={() => setColumnSort({ field, direction: on === "asc" ? "desc" : "asc" })}>{label}<Icon className={`h-3.5 w-3.5 ${on ? "" : "opacity-40"}`} aria-hidden="true" /></button>;
  };
  const ariaSort = (field: string) => taskSorts[0]?.field === field ? (taskSorts[0].direction === "asc" ? "ascending" as const : "descending" as const) : "none" as const;
  const unsortedTasks = tasks?.filter((t) => {
    if (filterStatus === "open" ? (t.status !== "pending" && t.status !== "in_progress") : (filterStatus !== "all" && t.status !== filterStatus)) return false;
    if (filterDue === "overdue" && !isOverdueTask(t, new Date())) return false;
    if (filterOwner === "mine" && !(workOwner(t) && (workOwner(t)===user?.email || workOwner(t)===user?.id))) return false;
    if (filterOwner === "unassigned" && !isUnassignedWork(t)) return false;
    if (cohort.requestTasks !== "all" && !(requestCohortIds?.has(t.id))) return false;
    return matchesTaskSearch(t, workOwner(t) ? staffName(workOwner(t)!) : "unassigned", searchText);
  }) || [];
  const sortedTasks=sortSavedRows("task",unsortedTasks,{...savedTaskLayout,sorts:taskSorts as typeof savedTaskLayout.sorts},{owner:t=>workOwner(t)?staffName(workOwner(t)!):null});
  // Finished work does not sit above work that is due, unless someone asked for an order of their own.
  const isOpen = (t: Task) => t.status === "pending" || t.status === "in_progress";
  const filteredTasks = columnSort || savedTaskLayout.sorts.length ? sortedTasks : [...sortedTasks.filter(isOpen), ...sortedTasks.filter(t => !isOpen(t))];
  const requestCohortMissing = requestCohortIds ? [...requestCohortIds].filter((id) => !tasks?.some((t) => t.id === id)).length : 0;
  const shownTasks = filteredTasks.slice(0, visibleRows);
  const openTasks = (tasks ?? []).filter(t => t.status === "pending" || t.status === "in_progress");
  const overdueCount = (tasks ?? []).filter(t => isOverdueTask(t, new Date())).length;
  const unassignedSummary = summarizeUnassigned(openTasks, t => isOverdueTask(t, new Date()));
  const canClaim = canClaimUnassignedWork(user?.role);

  const empty = taskEmptyState(tasks?.length ?? 0, filteredTasks.length);
  const shownOrder = shownTasks.map(t => `${t.id}:${t.status}`).join();
  useLayoutEffect(() => {
    const index = actedAt.current;
    if (index === null) return;
    actedAt.current = null;
    if (document.activeElement && document.activeElement !== document.body) return;
    const next = shownTasks[Math.min(index, shownTasks.length - 1)];
    (next && document.querySelector<HTMLElement>(`[data-testid="button-task-actions-${next.id}"]`) || pageRef.current)?.focus({ preventScroll: true });
  }, [shownOrder]);
  const clearAllFilters = () => {
    navigateCohort(buildTaskCohortHref(window.location.href, { status: "all", due: "all", owner: "all" }));
    handleSourceFilterChange("all");
    setSearchText("");
  };

  // A dialog opened from a row's menu goes back to that row. The menu item that opened it is already gone, and so may be the row.
  const menuTask = useRef<number | null>(null);
  const returnToRow = (event: Event) => {
    if (menuTask.current === null) return;
    event.preventDefault();
    (document.querySelector<HTMLElement>(`[data-testid="button-task-actions-${menuTask.current}"]`) ?? pageRef.current)?.focus({ preventScroll: true });
    menuTask.current = null;
  };

  // One task fills the page; the list keeps its filters, sort and place underneath and comes back exactly as it was.
  const taskOpen = selectedTask.invalid || selectedTask.id !== null;
  const listTop = useRef(0), pageRef = useRef<HTMLDivElement>(null), wasOpen = useRef(taskOpen), lastOpen = useRef<number | null>(null);
  const keepPlace = () => { listTop.current = scrollFrame(pageRef.current)?.scrollTop ?? 0; };
  useLayoutEffect(() => {
    if (wasOpen.current && !taskOpen) {
      if (listTop.current) scrollFrame(pageRef.current)?.scrollTo({ top: listTop.current });
      const row = document.querySelector<HTMLElement>(`[data-testid="text-task-title-${lastOpen.current}"]`);
      (row ?? pageRef.current)?.focus({ preventScroll: true });
    }
    if (selectedTask.id !== null) lastOpen.current = selectedTask.id;
    wasOpen.current = taskOpen;
  }, [taskOpen, selectedTask.id]);
  const startFollowUp = (task: Task) => {
    openCreate({ title: `Follow up: ${task.title}`.replace(/^(Follow up: )+/i, "Follow up: ").slice(0, 200), description: "", assignedTo: workOwner(task) || (user?.role === "agent" ? user.email ?? "" : ""), dueDate: "", priority: "normal",
      dealId: task.dealId ? String(task.dealId) : "", contactId: task.contactId ? String(task.contactId) : "", ticketId: "" });
  };

  // The row opens the task; its own links, checkbox and menu keep their own actions.
  const openRow = (event: MouseEvent<HTMLElement>, id: number) => {
    if ((event.target as HTMLElement).closest("a, button, input, label, [role=menu], [role=dialog]") || window.getSelection()?.toString()) return;
    openedFromList.current = id;
    navigateCohort(buildTaskSelectionHref(window.location.href, id));
  };
  const extraFilters = (filterSource !== "all" ? 1 : 0);

  const toggleAllTasks = () => {
    if (shownTasks.length > 0 && shownTasks.every((t) => selectedTaskIds.has(t.id))) {
      setSelectedTaskIds(new Set());
      setSelectAll(false);
    } else {
      setSelectedTaskIds(new Set(shownTasks.map((t) => t.id)));
      setSelectAll(true);
    }
  };

  const tasksLoadingFallback = (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-24" />
        <Skeleton className="h-9 w-32" />
      </div>
      <div className="border rounded-md overflow-x-auto">
        <table className="w-full">
          <tbody>
            {Array.from({ length: 5 }).map((_, i) => (
              <tr key={i} className="border-b last:border-0">
                <td className="p-3"><Skeleton className="h-4 w-4" /></td>
                <td className="p-3"><Skeleton className="h-4 w-48" /></td>
                <td className="p-3"><Skeleton className="h-4 w-24" /></td>
                <td className="p-3"><Skeleton className="h-4 w-28" /></td>
                <td className="p-3"><Skeleton className="h-4 w-16" /></td>
                <td className="p-3"><Skeleton className="h-4 w-20" /></td>
                <td className="p-3"><Skeleton className="h-4 w-16" /></td>
                <td className="p-3"><Skeleton className="h-4 w-20" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );

  if ((isLoading || isError) && !taskOpen) {
    return (
      <DataState
        query={{ isLoading, isError, error: undefined, refetch }}
        loadingFallback={tasksLoadingFallback}
        errorTitle="Tasks could not be loaded"
        testId="tasks"
      >
        {null}
      </DataState>
    );
  }

  return (
    <div ref={pageRef} tabIndex={-1} className="space-y-3 outline-none" data-testid="tasks-page" data-filter-panel={showFilters?"open":"closed"}>
      {/* Hidden, not removed, while a task is open: New task and follow-ups share its dialog. */}
      <div className={taskOpen ? "hidden" : undefined}><TasksHeader
        embedded={embedded}
        title="Tasks"
        testId="text-tasks-title"
        count={<>
          {filteredTasks.length === (tasks?.length ?? 0) ? filteredTasks.length : `${filteredTasks.length} of ${tasks?.length ?? 0}`}
          {/* The number beside Work in the menu, explained where the two are seen together. */}
          {overdueCount > 0 && filterDue !== "overdue" && <> · <Link className="underline" href={buildTaskCohortHref(window.location.href, { status: "open", due: "overdue", owner: "all" })} data-testid="link-tasks-overdue">{overdueCount} overdue</Link></>}
        </>}
        actions={
          <>
            <div className="work-primary-filters flex flex-wrap items-center gap-2">
            <div className="relative sm:w-44"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input type="search" className="pl-9" value={searchText} onChange={(e) => setSearchText(e.target.value)} placeholder="Search tasks" aria-label="Search tasks" data-testid="input-search-tasks" /></div>
            <Select value={filterStatus} onValueChange={handleStatusFilterChange}>
              <SelectTrigger aria-label="Filter tasks by status" className="w-[136px]" data-testid="select-filter-status">
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any status</SelectItem>
                <SelectItem value="open">Open tasks</SelectItem>
                {STATUS_OPTIONS.map((s) => (
                  <SelectItem key={s} value={s}>{getStatusLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filterOwner} onValueChange={(v) => { setCohort(filterStatus, filterDue, v === "mine" || v === "unassigned" ? v : "all"); setSelectedTaskIds(new Set()); setSelectAll(false); }}>
              <SelectTrigger aria-label="Filter tasks by owner" className="w-[150px]" data-testid="select-filter-owner">
                <SelectValue placeholder="Owner" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="mine">Assigned to me</SelectItem>
                <SelectItem value="all">Any owner</SelectItem>
                <SelectItem value="unassigned">Unassigned only</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filterDue} onValueChange={(v) => { setCohort(filterStatus, v === "overdue" ? "overdue" : "all"); setSelectedTaskIds(new Set()); setSelectAll(false); }}>
              <SelectTrigger aria-label="Filter tasks by due date" className="w-[138px]" data-testid="select-filter-due">
                <SelectValue placeholder="Due" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any due date</SelectItem>
                <SelectItem value="overdue">Overdue only</SelectItem>
              </SelectContent>
            </Select>
            </div>
            <Button variant="outline" className="gap-2" data-testid="toggle-work-filters" aria-expanded={showFilters} aria-controls="work-more-filters" onClick={()=>setShowFilters(!showFilters)}>
              <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
              <span className="sm:hidden">{showFilters?"Hide filters":filterOwner==="mine"&&filterStatus==="open"&&filterDue==="all"&&filterSource==="all"?"My open tasks · Filters":"Filters"}</span>
              <span className="hidden sm:inline">Filters{extraFilters ? ` (${extraFilters})` : ""}</span>
            </Button>
            <Dialog open={createOpen} onOpenChange={(open) => open ? openCreate() : closeCreate()}>
              <DialogTrigger asChild>
                <Button data-testid="button-new-task" className="gap-2">
                  <Plus className="w-4 h-4" />
                  New task
                </Button>
              </DialogTrigger>
            <DialogContent data-testid="dialog-create-task">
              <DialogHeader>
                <DialogTitle>New task</DialogTitle>
                <DialogDescription>Only the title is required.</DialogDescription>
              </DialogHeader>
              <div className="space-y-4 pt-2">
                <div className="space-y-2">
                  <Label htmlFor="new-task-title">Title</Label>
                  <Input
                    id="new-task-title"
                    aria-invalid={formProblem?.field === "title" || undefined}
                    value={newTask.title}
                    onChange={(e) => setNewTask({ ...newTask, title: e.target.value })}
                    placeholder="What needs to be done?"
                    maxLength={500}
                    data-testid="input-task-title"
                  />
                  {createOpen && formProblem?.field === "title" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="new-task-description">Details</Label>
                  <Textarea
                    id="new-task-description"
                    value={newTask.description}
                    onChange={(e) => setNewTask({ ...newTask, description: e.target.value })}
                    placeholder="Anything the person doing it should know"
                    data-testid="input-task-description"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <TaskPicker kind="owner" label="Assigned to" placeholder={user?.role === "agent" ? "You, or type a name" : "Nobody yet. Type a name"} value={newTask.assignedTo} choose={assignedTo=>setNewTask(current=>({...current,assignedTo}))}/>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new-task-due">Due (Eastern time)</Label>
                    <Input
                      id="new-task-due"
                      aria-invalid={formProblem?.field === "due" || undefined}
                      type="datetime-local"
                      value={newTask.dueDate}
                      onChange={(e) => setNewTask({ ...newTask, dueDate: e.target.value })}
                      data-testid="input-task-duedate"
                    />
                    {createOpen && formProblem?.field === "due" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Priority</Label>
                  <Select value={newTask.priority} onValueChange={(v) => setNewTask({ ...newTask, priority: v })}>
                    <SelectTrigger data-testid="select-task-priority">
                      <span className="sr-only">Task priority</span>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRIORITY_OPTIONS.map((p) => (
                        <SelectItem key={p} value={p}>{taskPriorityLabel(p)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {(["deal","contact","ticket"] as const).map(kind=>{
                    const key = `${kind}Id` as const;
                    return <TaskPicker key={kind} kind={kind} label={kind[0].toUpperCase()+kind.slice(1)}
                      value={newTask[key]} choose={id=>setNewTask(current=>({...current,[key]:id}))}/>;
                  })}
                </div>
              </div>
              {createOpen && formProblem?.field === "picker" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
              <DialogFooter>
                  <Button variant="outline" onClick={closeCreate} data-testid="button-cancel-task">
                    Cancel
                  </Button>
                  <Button onClick={handleCreateTask} disabled={createTaskMutation.isPending} data-testid="button-submit-task">
                    {createTaskMutation.isPending ? "Creating…" : "Create task"}
                  </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
          </>
        }
      /></div>

      {!taskOpen && selectedTaskIds.size > 0 && (
        <div className="flex items-center gap-3 flex-wrap" data-testid="tasks-bulk-bar">
          <RecordChangeActions kind="task" ids={Array.from(selectedTaskIds)} onChanged={()=>setSelectedTaskIds(new Set())}/>
          <span className="text-sm text-muted-foreground" data-testid="text-tasks-selected-count">
            {selectedTaskIds.size} of {filteredTasks.length} selected
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="gap-2" data-testid="button-task-bulk-actions">
                Actions for selected
                <ChevronDown className="w-4 h-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {requestCohortAllowed && <DropdownMenuItem
                data-testid="button-bulk-assign"
                onClick={() => setBulkAssignOpen(true)}
              >
                <UserPlus className="w-4 h-4 mr-2" />
                Assign to
              </DropdownMenuItem>}
              <DropdownMenuItem
                data-testid="button-bulk-complete"
                onClick={() => bulkCompleteMutation.mutate(Array.from(selectedTaskIds))}
              >
                <CheckCircle className="w-4 h-4 mr-2" />
                Mark complete
              </DropdownMenuItem>
              {(requestCohortAllowed || selectedTaskIds.size === 1) && <DropdownMenuItem
                data-testid="button-bulk-delete"
                className="text-destructive"
                onClick={() => setBulkDeleteConfirmOpen(true)}
              >
                <Trash2 className="w-4 h-4 mr-2" />
                Move to Trash ({selectedTaskIds.size})
              </DropdownMenuItem>}
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setSelectedTaskIds(new Set())}
            data-testid="button-clear-task-selection"
          >
            Clear selection
          </Button>
        </div>
      )}

      <Dialog open={bulkDeleteConfirmOpen} onOpenChange={setBulkDeleteConfirmOpen}>
        <DialogContent data-testid="dialog-bulk-delete-confirm" onCloseAutoFocus={event => { if (menuTask.current !== null) setSelectedTaskIds(new Set()); returnToRow(event); }}>
          <DialogHeader>
            <DialogTitle>Move {plural(selectedTaskIds.size, "task")} to Trash?</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <p className="text-sm text-muted-foreground">
              {selectedTaskIds.size === 1 ? "It leaves" : "They leave"} the active lists and can be restored from Trash. Status, linked records and history are kept, and nothing linked is deleted.
            </p>
            <ul className="max-h-48 list-disc space-y-1 overflow-y-auto pl-5 text-sm" data-testid="bulk-delete-names">{(tasks ?? []).filter(t => selectedTaskIds.has(t.id)).map(t => <li key={t.id} className="break-words">{t.title || "Untitled task"}</li>)}</ul>
          </div>
          <DialogFooter>
              <Button
                variant="outline"
                onClick={() => setBulkDeleteConfirmOpen(false)}
                disabled={bulkDeleteMutation.isPending}
                data-testid="button-cancel-bulk-delete"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                onClick={() => bulkDeleteMutation.mutate(Array.from(selectedTaskIds))}
                disabled={bulkDeleteMutation.isPending}
                data-testid="button-confirm-bulk-delete"
              >
                {bulkDeleteMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Moving…</> : "Move to Trash"}
              </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkAssignOpen} onOpenChange={setBulkAssignOpen}>
        <DialogContent data-testid="dialog-bulk-assign">
          <DialogHeader>
            <DialogTitle>Assign {plural(selectedTaskIds.size, "task")}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <TaskPicker inline kind="owner" label="Assign to" value={bulkAssignTo} choose={setBulkAssignTo}/>
            </div>
          </div>
          <DialogFooter>
              <Button variant="outline" onClick={() => setBulkAssignOpen(false)} data-testid="button-cancel-bulk-assign">
                Cancel
              </Button>
              <Button
                onClick={() => bulkAssignMutation.mutate({ taskIds: Array.from(selectedTaskIds), assignedTo: bulkAssignTo })}
                disabled={!bulkAssignTo || bulkAssignMutation.isPending}
                data-testid="button-submit-bulk-assign"
              >
                {bulkAssignMutation.isPending ? "Assigning…" : "Assign"}
              </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Inline Task Edit Dialog ───────────────────────────────── */}
      <Dialog open={editTaskId !== null} onOpenChange={(open) => { if (!open) closeEdit(); }}>
        <DialogContent data-testid="dialog-edit-task" onCloseAutoFocus={returnToRow}>
          <DialogHeader>
            <DialogTitle>Edit task</DialogTitle>
            <DialogDescription>Changes are saved to the task history.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 pt-2">
            <div className="space-y-2">
              <Label htmlFor="edit-task-title">Title</Label>
              <Input
                id="edit-task-title"
                maxLength={500}
                aria-invalid={formProblem?.field === "title" || undefined}
                value={editTaskFields.title}
                onChange={(e) => setEditTaskFields((p) => ({ ...p, title: e.target.value }))}
                data-testid="input-edit-task-title"
              />
              {editTaskId !== null && formProblem?.field === "title" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="edit-task-description">Details</Label>
              <Textarea
                id="edit-task-description"
                value={editTaskFields.description}
                onChange={(e) => setEditTaskFields((p) => ({ ...p, description: e.target.value }))}
                data-testid="input-edit-task-description"
                rows={3}
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <TaskPicker kind="owner" label="Assigned to" placeholder="Nobody yet. Type a name" value={editTaskFields.assignedTo} currentName={editTaskFields.assignedTo ? staffName(editTaskFields.assignedTo) : undefined} choose={assignedTo=>setEditTaskFields(p=>({...p,assignedTo}))}/>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-task-due">Due (Eastern time)</Label>
                <Input
                  id="edit-task-due"
                  type="datetime-local"
                  aria-invalid={formProblem?.field === "due" || undefined}
                  value={editTaskFields.dueDate}
                  onChange={(e) => setEditTaskFields((p) => ({ ...p, dueDate: e.target.value }))}
                  data-testid="input-edit-task-duedate"
                />
                {editTaskId !== null && formProblem?.field === "due" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
              </div>
            </div>
            <div className="space-y-2">
              <Label>Priority</Label>
              <Select
                value={editTaskFields.priority}
                onValueChange={(v) => setEditTaskFields((p) => ({ ...p, priority: v }))}
              >
                <SelectTrigger aria-label="Priority" data-testid="select-edit-task-priority">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PRIORITY_OPTIONS.map((p) => (
                    <SelectItem key={p} value={p}>{taskPriorityLabel(p)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {editTaskId !== null && formProblem?.field === "picker" && <p role="alert" className="text-sm text-destructive">{formProblem.text}</p>}
          <DialogFooter>
              <Button variant="outline" onClick={closeEdit} data-testid="button-cancel-edit-task">
                Cancel
              </Button>
              <Button
                onClick={handleSaveEditTask}
                disabled={updateTaskMutation.isPending}
                data-testid="button-save-edit-task"
              >
                {updateTaskMutation.isPending ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" />Saving…</> : "Save changes"}
              </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {taskOpen ? <SelectedTaskPanel
        selection={selectedTask}
        statusLabel={getStatusLabel}
        priorityLabel={taskPriorityLabel}
        onClear={clearSelectedTask}
        onEdit={openEditTask}
        onAdvance={handleAdvanceStatus}
        onStatus={setStatus}
        onClaim={canClaim ? task => claimTaskMutation.mutate(task) : undefined}
        onFollowUp={startFollowUp}
        otherTasks={openTasks}
        taskHref={id => buildTaskSelectionHref(window.location.href, id)}
        busy={updateTaskMutation.isPending || claimTaskMutation.isPending}
      /> : <>
      <div id="work-more-filters" hidden={!showFilters} className="space-y-3 rounded-md border bg-card p-3" data-testid="work-more-filters">
        <div className="flex flex-wrap items-center gap-2">
            <Select value={filterSource} onValueChange={handleSourceFilterChange}>
              <SelectTrigger aria-label="Filter tasks by source" className="w-[180px]" data-testid="select-filter-source">
                <SelectValue placeholder="Source" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All sources</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
                <SelectItem value="sla">From overdue alerts</SelectItem>
              </SelectContent>
            </Select>
          <div className="work-saved-views"><SavedFilterBar
          entityType="task"
          currentFilters={{ filterStatus, filterSource, filterDue, filterOwner }}
          onApplyFilter={(filters) => {
            setCohort(String(filters.filterStatus || "all"), filters.filterDue === "overdue" ? "overdue" : "all", filters.filterOwner === "mine" || filters.filterOwner === "unassigned" ? filters.filterOwner : "all");
            setFilterSource(String(filters.filterSource || "all"));
            setSelectedTaskIds(new Set());
            setSelectAll(false);
            setBulkAssignOpen(false);
            setBulkDeleteConfirmOpen(false);
          }}
          /></div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t pt-3">
            <Button
              variant="outline"
              data-testid="button-ai-generate-tasks"
              className="gap-2"
              onClick={() => generateTasksMutation.mutate()}
              disabled={generateTasksMutation.isPending || aiCapability.blocked}
            >
              {generateTasksMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              Suggest tasks with AI
            </Button>
          <div role="status" className={aiCapability.blocked?"text-sm text-muted-foreground":"sr-only"} data-testid="work-ai-capability-reason"><p>{aiCapability.blocked?"AI task suggestions are not available right now. Your task list is not affected.":"AI suggestions are available."}</p>{aiCapability.blocked&&<TechnicalDetails text={aiCapability.reason} testId="task-ai-details"/>}</div>
        </div>
      </div>

      <UnassignedQueueBanner
        kind="task" summary={unassignedSummary} active={filterOwner === "unassigned"} canClaim={canClaim}
        overdueLabel="overdue"
        onShowUnassigned={() => { setCohort("open", "all", "unassigned"); setSelectedTaskIds(new Set()); setSelectAll(false); }}
        onShowAll={() => { setCohort(filterStatus, filterDue, "all"); setSelectedTaskIds(new Set()); setSelectAll(false); }}
        review={{ open: showOwnership, onToggle: () => setShowOwnership(v => !v), content: <><OwnershipQueue embedded/><HandoffInbox/><TaskSourceReviewQueue/></> }}
      />
      {cohort.requestTasks !== "all" && (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="work-request-cohort">
          <Badge variant="secondary" data-testid="work-request-cohort-label">{requestCohortLabel}</Badge>
          {!requestCohortAllowed ? (
            <span role="alert" data-testid="work-request-cohort-forbidden">Request task groups are available to admins and managers. Nothing is shown for this group.</span>
          ) : requestCohortRead.isError ? (
            <span role="alert" data-testid="work-request-cohort-unavailable">
              This group could not be read, so the list below is empty on purpose and is not an all-clear.{" "}
              <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void requestCohortRead.refetch()} data-testid="work-request-cohort-retry">Retry</Button>
            </span>
          ) : requestCohortRead.isLoading ? (
            <span role="status" data-testid="work-request-cohort-loading">Reading the request tasks counted on Today…</span>
          ) : (
            <span role="status" data-testid="work-request-cohort-count">
              {requestCohortRead.data?.taskIds.length ?? 0} counted on Today
              {requestCohortMissing > 0 ? `; ${requestCohortMissing} not in the task list you can see` : ""}.
            </span>
          )}
          <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={clearRequestCohort} data-testid="work-request-cohort-clear">Show all tasks</Button>
        </div>
      )}
      {cohort.issues[0] && <p role="status" className="text-sm">{cohort.issues[0].reason}</p>}
      <div className="crm-dense-worklist overflow-x-auto border rounded-md" data-testid="tasks-table" onClickCapture={keepPlace}>
        <SavedViewTable entity="task">
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <Checkbox
                  aria-label="Select all tasks shown"
                  checked={shownTasks.length > 0 && shownTasks.every((t) => selectedTaskIds.has(t.id))}
                  onCheckedChange={toggleAllTasks}
                  data-testid="checkbox-select-all-tasks"
                />
              </TableHead>
              <TableHead aria-sort={ariaSort("title")}>{sortHead("title", "Task")}</TableHead>
              <TableHead aria-sort={ariaSort("owner")} className="hidden lg:table-cell">{sortHead("owner", "Owner")}</TableHead>
              <TableHead aria-sort={ariaSort("dueDate")} className="hidden min-w-28 sm:table-cell">{sortHead("dueDate", "Due")}</TableHead>
              <TableHead aria-sort={ariaSort("priority")} className="hidden sm:table-cell">{sortHead("priority", "Priority")}</TableHead>
              <TableHead aria-sort={ariaSort("status")} className="hidden sm:table-cell">{sortHead("status", "Status")}</TableHead>
              <TableHead className="hidden lg:table-cell">Related</TableHead>
              <TableHead className="w-12"><span className="sr-only">Actions</span></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {empty && (
              <TableRow>
                <TableCell colSpan={8}>
                  <div className="flex flex-col items-center justify-center py-14 text-center gap-3" data-testid="empty-tasks" data-empty-kind={empty.kind}>
                    <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center">
                      <CheckCircle className="w-6 h-6 text-muted-foreground" />
                    </div>
                    <p className="text-sm font-medium text-foreground" data-testid="text-empty-tasks">{empty.title}</p>
                    <p className="text-xs text-muted-foreground max-w-sm">{empty.detail}</p>
                    {empty.kind === "no_match" ? (
                      <Button size="sm" variant="outline" className="gap-1 mt-1" onClick={clearAllFilters} data-testid="button-clear-task-filters">
                        Clear filters
                      </Button>
                    ) : (
                      <Button size="sm" className="gap-1 mt-1" onClick={() => openCreate()} data-testid="button-empty-create-task">
                        <Plus className="w-3.5 h-3.5" /> New task
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            )}
            {shownTasks.map((task) => {
              const overdue = isOverdueTask(task, new Date());
              const action = taskActionVerb(task.status);
              const owner=workOwner(task);
              const ownerLabel=owner&&(owner===user?.email||owner===user?.id)?"Me":owner?staffName(owner):"Unassigned";
              const due=taskDueText(task.dueDate,overdue), raised=raisedPriority(task.priority), started=task.status==="in_progress";
              const unassigned=isUnassignedWork(task), description=plainTaskText(task.description), related=taskRelatedLinks(task);
              return (
                <Fragment key={task.id}>
                <TableRow data-testid={`row-task-${task.id}`} data-selected={selectedTask.id === task.id ? "true" : undefined}
                  onClick={(event) => openRow(event, task.id)}
                  className={selectedTask.id === task.id ? "cursor-pointer bg-blue-50/60 dark:bg-blue-950/20" : "cursor-pointer"}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select task ${task.id}: ${task.title}`}
                      checked={selectedTaskIds.has(task.id)}
                      onCheckedChange={() => toggleTaskSelection(task.id)}
                      data-testid={`checkbox-task-${task.id}`}
                    />
                  </TableCell>
                  <TableCell className="max-sm:[grid-column:2/4]!">
                    <div className="work-task-cell">
                      <div className="flex min-w-0 items-center gap-2 max-sm:items-start">
                        <Link href={buildTaskSelectionHref(window.location.href, task.id)} onClick={() => { openedFromList.current = task.id; }} className="work-task-title font-medium hover:underline sm:-my-3 sm:py-3" title={task.title || undefined} data-testid={`text-task-title-${task.id}`} aria-label={`Open task ${task.id}: ${task.title || "Untitled task"}`}>{task.title || "Untitled task"}</Link>
                        {isSlaGeneratedTask(task) && (
                          <Badge variant="secondary" className="shrink-0 px-1.5 py-0 no-default-hover-elevate no-default-active-elevate" title="Created by an overdue response alert" data-testid={`badge-sla-${task.id}`}>
                            Alert
                          </Badge>
                        )}
                      </div>
                      {description && (
                        <p className="text-xs text-muted-foreground line-clamp-1 max-sm:hidden" title={description} data-testid={`text-task-desc-${task.id}`}>{description}</p>
                      )}
                      {/* The owner, due and related columns hide at narrow widths; this line keeps each one visible exactly where its column is hidden. */}
                      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground max-sm:mt-1 lg:hidden empty:hidden" data-testid={`task-compact-meta-${task.id}`}>
                        <span className={overdue ? "sm:hidden font-medium text-destructive" : "sm:hidden"}>{due.late ? `${due.late}, ${due.when}` : due.when}</span>
                        {(raised || started) && <span className="sm:hidden font-medium text-foreground">{[raised ? `${taskPriorityLabel(task.priority)} priority` : null, started ? "In progress" : null].filter(Boolean).join(", ")}</span>}
                        {!isOpen(task) && <span className="sm:hidden">{getStatusLabel(task.status)}</span>}
                        <span className={unassigned ? "text-amber-800 dark:text-amber-300" : undefined}>{ownerLabel === "Me" ? "Yours" : ownerLabel}</span>
                        {/* On a phone the whole card opens the task, so these read as text there instead of being tiny targets inside it. */}
                        {related.filter(link => !/^View /.test(link.label)).map(link => <span key={link.kind} className="max-w-full truncate sm:hidden">{link.label}</span>)}
                        {related.map(link => (
                          <Link key={link.kind} href={link.href} className="-my-1.5 max-w-full truncate py-1.5 text-blue-600 dark:text-blue-400 hover:underline max-sm:hidden" data-testid={`link-task-${task.id}-compact-${link.kind}`}>{link.label}</Link>
                        ))}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap lg:table-cell" data-testid={`text-task-assigned-${task.id}`}>
                    <span className={unassigned ? "text-amber-800 dark:text-amber-300" : undefined} title={unassigned ? unassignedBlocker("task", task) : owner ?? undefined}>{ownerLabel}</span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell" data-testid={`text-task-due-${task.id}`}>
                    <span className={task.dueDate ? "block whitespace-nowrap" : "block whitespace-nowrap text-muted-foreground"} title={task.dueDate ? formatDueDate(task.dueDate) : undefined}>{due.when}</span>
                    {due.late && <span className="block whitespace-nowrap text-xs font-medium text-destructive" data-testid={`badge-overdue-${task.id}`}>{due.late}</span>}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    {raised ? <Badge variant={task.priority === "urgent" ? "destructive" : "secondary"} className="no-default-hover-elevate no-default-active-elevate" data-testid={`badge-priority-${task.id}`}>{taskPriorityLabel(task.priority)}</Badge>
                      : <span className="text-muted-foreground" data-testid={`badge-priority-${task.id}`}>{taskPriorityLabel(task.priority)}</span>}
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap sm:table-cell">
                    <span className={started ? "font-medium" : "text-muted-foreground"} data-testid={`badge-status-${task.id}`}>{getStatusLabel(task.status)}</span>
                  </TableCell>
                  <TableCell className="hidden lg:table-cell" data-testid={`text-task-related-${task.id}`}>
                    <div className="text-xs">
                      {related.map(link => (
                        <Link key={link.kind} href={link.href} title={link.label} className="block max-w-40 truncate py-1.5 text-blue-600 dark:text-blue-400 hover:underline" data-testid={`link-task-${task.id}-${link.kind}`}>{link.label}</Link>
                      ))}
                      {related.length === 0 && <span className="text-muted-foreground" aria-label="No linked records">—</span>}
                    </div>
                  </TableCell>
                  <TableCell className="max-sm:[grid-column:4]! max-sm:[grid-row:1]! max-sm:self-start">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" className="max-sm:-mr-2 max-sm:-mt-2" aria-label={`Actions for ${task.title || `task ${task.id}`}`} data-testid={`button-task-actions-${task.id}`}><MoreHorizontal className="w-4 h-4" /></Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {action && <DropdownMenuItem disabled={updateTaskMutation.isPending} onClick={() => handleAdvanceStatus(task)} data-testid={`button-advance-${task.id}`}>
                          {action.next === "completed" ? <CheckCircle className="w-4 h-4 mr-2" /> : <ArrowRight className="w-4 h-4 mr-2" />}{action.verb}
                        </DropdownMenuItem>}
                        {task.status === "pending" && <DropdownMenuItem disabled={updateTaskMutation.isPending} onClick={() => setStatus(task, "completed")} data-testid={`button-complete-${task.id}`}>
                          <CheckCircle className="w-4 h-4 mr-2" />Mark complete
                        </DropdownMenuItem>}
                        {(task.status === "completed" || task.status === "cancelled") && <DropdownMenuItem disabled={updateTaskMutation.isPending} onClick={() => setStatus(task, "pending")} data-testid={`button-reopen-${task.id}`}>
                          <RotateCcw className="w-4 h-4 mr-2" />Reopen
                        </DropdownMenuItem>}
                        {canClaim && unassigned && action && <DropdownMenuItem disabled={claimTaskMutation.isPending} onClick={() => claimTaskMutation.mutate(task)} data-testid={`button-claim-task-${task.id}`}>
                          <UserPlus className="w-4 h-4 mr-2" />Assign to me
                        </DropdownMenuItem>}
                        {unassigned && <DropdownMenuItem onClick={() => setReviewTask(task)} data-testid={`button-review-ownership-${task.id}`}>
                          <UserPlus className="w-4 h-4 mr-2" />Ask a manager to assign it
                        </DropdownMenuItem>}
                        <DropdownMenuItem onClick={() => { menuTask.current = task.id; openEditTask(task); }} data-testid={`button-edit-task-${task.id}`}>
                          <Pencil className="w-4 h-4 mr-2" />Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setExpandedTaskId(expandedTaskId === task.id ? null : task.id)} data-testid={`button-comments-${task.id}`}>
                          <MessageSquare className="w-4 h-4 mr-2" />{expandedTaskId === task.id ? "Hide comments" : "Comments"}
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => { menuTask.current = task.id; setSelectedTaskIds(new Set([task.id])); setBulkDeleteConfirmOpen(true); }} data-testid={`button-trash-task-${task.id}`}>
                          <Trash2 className="w-4 h-4 mr-2" />Move to Trash
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
                {expandedTaskId === task.id && (
                  <TableRow data-testid={`row-task-comments-${task.id}`}>
                    <TableCell colSpan={8} className="p-4">
                      <Comments entityType="task" entityId={task.id} />
                    </TableCell>
                  </TableRow>
                )}
              </Fragment>
            );
            })}
          </TableBody>
        </SavedViewTable>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <p data-testid="work-reader-coverage">Showing {shownTasks.length} of {plural(filteredTasks.length, "task")}. {businessZoneNote()}</p>
        {shownTasks.length < filteredTasks.length && <Button variant="outline" onClick={() => setVisibleRows(n => n + TASKS_PER_PAGE)} data-testid="button-show-more-tasks">Show {Math.min(TASKS_PER_PAGE, filteredTasks.length - shownTasks.length)} more</Button>}
      </div>
      </>}
      {reviewTask && <OwnershipReviewDialog key={reviewTask.id} taskId={reviewTask.id} expectedFence={reviewTask.authorityFence} open onOpenChange={(open) => { if (!open) setReviewTask(null); }}/>}
    </div>
  );
}
