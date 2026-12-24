import {AgentStatusDialog} from "@/components/crm/AgentProfileDeactivation";
import {StaffTable} from "@/components/crm/StaffTable";
import {requestProblem} from "@/lib/request-problem";
import {formatBusinessDate,plural} from "@shared/crm-format";
import {AgentSplitApproval} from '@/components/crm/AgentSplitApproval';
import {TaskPicker} from "@/components/work/TaskPicker";
import {CrmActionMenu,CrmDetailDrawer,CrmPageHeader} from '@/components/crm/CrmPresentation';
import {useUrlParam} from "@/hooks/use-url-param";
import {useCrmQuery} from "@/hooks/use-crm-query";
import {DirectoryPager,DirectoryTableTools,directorySelectClass,useDirectoryState} from "@/components/crm/DirectoryTableTools";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import {
  UserPlus, Users, Target, Download, Calculator, BookOpen, AlertTriangle, BarChart3, Phone, Info
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useOperationsScopeReset } from "@/hooks/use-operations-request";
import { useToast } from "@/hooks/use-toast";
import { exportToCSV } from "@/lib/export-csv";
import DashboardErrorState from "@/components/DashboardErrorState";
import { useAuth } from "@/hooks/use-auth";
import type { Agent, AgentQuota, AgentMerchant } from "@shared/schema";

const agentFormSchema = z.object({
  firstName: z.string().min(1, "Required"),
  lastName: z.string().min(1, "Required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional(),
  role: z.string().min(1, "Required"),
  commissionSplitPercent: z.coerce.number<string | number>().min(0).max(100),
  territory: z.string().optional(),
  managerId:z.coerce.number<string|number>().int().positive().nullable().optional(),
  status: z.string().min(1, "Required"),
  hireDate: z.string().optional(),
  vestingMonths: z.coerce.number<string | number>().min(0).max(120).optional(),
  notes: z.string().optional(),
});

type AgentFormData = z.infer<typeof agentFormSchema>;

const quotaFormSchema = z.object({
  agentId: z.coerce.number<string | number>().min(1, "Select an agent"),
  period: z.string().min(1, "Required"),
  periodStart: z.string().min(1, "Required"),
  periodEnd: z.string().min(1, "Required"),
  targetDeals: z.coerce.number<string | number>().min(0),
  targetRevenue: z.string().min(1, "Required"),
});

type QuotaFormData = z.infer<typeof quotaFormSchema>;

const assignMerchantSchema = z.object({
  dealId: z.coerce.number<string | number>().min(1, "Select a merchant"),
  merchantName: z.string().optional(),
});
type AssignMerchantData = z.infer<typeof assignMerchantSchema>;

const calcSchema = z.object({
  agentId: z.coerce.number<string | number>().min(1, "Select an agent"),
  totalResidual: z.coerce.number<string | number>().min(0, "Enter a valid amount"),
  month: z.string().optional(),
});
type CalcFormData = z.infer<typeof calcSchema>;

function formatCurrency(value: string | number | null | undefined): string {
  const num = parseFloat(String(value || "0"));
  if (isNaN(num)) return "$0";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(num);
}

function roleBadgeLabel(role: string): string {
  switch (role) {
    case "sales_rep": case "agent": return "Sales rep";
    case "manager": return "Manager";
    case "iso_agent": return "ISO agent";
    default: return role;
  }
}

/** A profile is active, waiting to start, or archived. Archived is stored as "inactive". */
const statusLabel = (status: string | null | undefined) => status === "active" || !status ? "Active" : status === "pending" ? "Pending" : "Archived";
const agentName = (agent: { firstName: string; lastName: string }) => `${agent.firstName} ${agent.lastName}`.trim();
const LOGIN_ISSUES: Record<string, string> = {
  unbound: "No login linked",
  wrong_role: "Linked login isn’t a sales rep",
  login_conflict: "Linked login needs review",
  user_missing: "Linked login no longer exists",
  no_quota: "No quota set",
  no_territory: "No territory set",
};
const issueLabel = (reason: string) => LOGIN_ISSUES[reason] ?? reason.replaceAll("_", " ").replace(/^./, c => c.toUpperCase());

function ProgressBar({ value, max, label }: { value: number; max: number; label: string }) {
  const pct = max > 0 ? Math.min(Math.round((value / max) * 100), 100) : 0;
  return (
    <div className="space-y-1" data-testid={`progress-${label.toLowerCase().replace(/\s/g, "-")}`}>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium">{value} / {max} ({pct}%)</span>
      </div>
      <div className="h-2 rounded-full bg-muted overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${pct >= 100 ? "bg-green-600" : pct >= 50 ? "bg-primary" : "bg-orange-500"}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

interface CalcResult {
  agentId: number;
  agentName: string;
  splitPercent: number;
  totalResidual: number;
  repPayout: number;
  ownerOverride: number;
  month: string | null;
  breakdown: Array<{
    id: number;
    dealId: number;
    merchantName: string;
    share: number;
    repShare: number;
    ownerShare: number;
  }>;
}

interface AgentReadinessRow {
  agentId: number;
  name: string;
  email: string;
  status: string | null;
  territory: string | null;
  ready: boolean;
  reasons: string[];
  assignmentCount: number;
  cr04EligibleCount: number | null;
  overdueTasksCount: number;
  lastActivityAt: string | null;
}

interface AgentRepMetricRow {
  agentId: number;
  name: string;
  email: string;
  status: string | null;
  callsByOutcome: Record<string, number> | null;
  appointmentsByStatus: Record<string, number> | null;
  taskStats: { completed: number; pending: number; overdue: number } | null;
}

interface RepMetricsResponse {
  range: string;
  from: string;
  to: string;
  agents: AgentRepMetricRow[];
}

export default function AgentManagement() {
  const directory=useDirectoryState("agents");
  const [profileView,setProfileView]=useUrlParam("agents_view","active",v=>["active","test","archived","all"].includes(v)?v:undefined);
  const directoryPage=useCrmQuery<{items:Agent[];total:number}>({queryKey:["/api/agents","directory",directory.params.toString(),profileView],queryFn:async({signal})=>(await apiRequest("GET","/api/operations/agents-directory?"+directory.params+"&view="+profileView,undefined,undefined,signal)).json()});
  const { data: agents, isLoading, isError, refetch } = useQuery<Agent[]>({ queryKey: ["/api/agents"] });
  const { data: quotas } = useQuery<AgentQuota[]>({ queryKey: ["/api/agent-quotas"] });
  const searchTerm=directory.search,setSearchTerm=directory.setSearch;
  const [profileProblem,setProfileProblem]=useState(""),[statusAgent,setStatusAgent]=useState<Agent|null>(null);
  // An account switch closes the archive dialog. The reset lives here because it also runs once on mount.
  useOperationsScopeReset(()=>setStatusAgent(null));
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isQuotaDialogOpen, setIsQuotaDialogOpen] = useState(false);
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null);
  const [profileAgent, setProfileAgent] = useState<Agent | null>(null);
  const [calcResult, setCalcResult] = useState<CalcResult | null>(null);
  const [bindAgent, setBindAgent] = useState<Agent | null>(null);
  const [loginQuery,setLoginQuery]=useState("");
  const loginOptions=useQuery<{items:{id:string;name:string;email:string}[];more:boolean}>({
    queryKey:["/api/agent-login-options?q="+encodeURIComponent(loginQuery)],enabled:!!bindAgent,staleTime:0,retry:false,gcTime:0
  });
  const [bindUserId, setBindUserId] = useState("");
  const [bindPreview, setBindPreview] = useState<Record<string, unknown> | null>(null);
  const [binding, setBinding] = useState(false);
  const { toast } = useToast();
  const { user } = useAuth();
  const isOwner = user?.role === 'admin';

  const [metricsRange, setMetricsRange] = useState<"week" | "month" | "custom">("week");
  const [metricsFrom, setMetricsFrom] = useState("");
  const [metricsTo, setMetricsTo] = useState("");

  const [tab, setTab] = useState("team");
  // The list only needs to know what is missing; the slower workload figures load with the Activity tab.
  const { data: setup } = useQuery<AgentReadinessRow[]>({ queryKey: ["/api/agents/readiness?view=setup"], staleTime: 60_000 });
  const { data: readiness, isError: readinessError, refetch: retryReadiness } = useQuery<AgentReadinessRow[]>({ queryKey: ["/api/agents/readiness"], enabled: tab === "metrics", staleTime: 60_000 });

  const metricsParams = metricsRange === "custom" && metricsFrom && metricsTo
    ? `?range=custom&from=${metricsFrom}&to=${metricsTo}`
    : `?range=${metricsRange}`;

  const { data: repMetrics, isError: repMetricsError, refetch: retryRepMetrics } = useQuery<RepMetricsResponse>({
    queryKey: ["/api/agents/rep-metrics", metricsRange, metricsFrom, metricsTo],
    queryFn: async () => {
      const res = await fetch(`/api/agents/rep-metrics${metricsParams}`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load rep metrics");
      return res.json();
    },
    enabled: tab === "metrics" && (metricsRange !== "custom" || !!(metricsFrom && metricsTo)),
    staleTime: 60_000,
  });

  const { data: profileMerchants, isError: profileMerchantsError, refetch: retryProfileMerchants } = useQuery<AgentMerchant[]>({
    queryKey: ["/api/agent-merchants", profileAgent?.id],
    queryFn: async () => {
      const res = await fetch(`/api/agent-merchants?agentId=${profileAgent!.id}`, { credentials: "include" });
      if (!res.ok) throw new Error("Merchants unavailable");
      return res.json();
    },
    enabled: !!profileAgent,
  });

  const { data: profileResiduals } = useQuery<any[]>({
    queryKey: ["/api/merchant-residuals", "agent", profileAgent?.id],
    queryFn: async () => {
      if (!profileAgent) return [];
      const res = await fetch(`/api/merchant-residuals?agentId=${profileAgent.id}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!profileAgent,
  });

  const form = useForm<z.input<typeof agentFormSchema>, unknown, AgentFormData>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: {
      firstName: "", lastName: "", email: "", phone: "",
      role: "sales_rep", commissionSplitPercent: 60,
      territory: "", status: "active", hireDate: "", vestingMonths: 3, notes: "",
    },
  });

  const { dirtyFields } = form.formState;

  const quotaForm = useForm<z.input<typeof quotaFormSchema>, unknown, QuotaFormData>({
    resolver: zodResolver(quotaFormSchema),
    defaultValues: { agentId: 0, period: "", periodStart: "", periodEnd: "", targetDeals: 0, targetRevenue: "0" },
  });

  const assignForm = useForm<z.input<typeof assignMerchantSchema>, unknown, AssignMerchantData>({
    resolver: zodResolver(assignMerchantSchema),
    defaultValues: { dealId: 0, merchantName: "" },
  });

  const calcForm = useForm<z.input<typeof calcSchema>, unknown, CalcFormData>({
    resolver: zodResolver(calcSchema),
    defaultValues: { agentId: 0, totalResidual: 0, month: "" },
  });

  const createAgent = useMutation({
    mutationFn: async (data: AgentFormData) => (await apiRequest("POST", "/api/agents", data)).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title: "Agent added" }); closeDialog(true); },
    onError: (err: Error) => setProfileProblem(requestProblem(err,"The agent was not added. Your entries are still here. Check them, then try again.")),
  });

  const updateAgent = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<AgentFormData> }) =>
      (await apiRequest("PATCH", `/api/agents/${id}`, {...data,expectedUpdatedAt:editingAgent?.updatedAt??null})).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title: "Agent saved" }); closeDialog(true); },
    onError: (err: Error) => setProfileProblem(requestProblem(err,"The changes were not saved. Your entries are still here. Check them, then try again.")),
  });

  const createQuota = useMutation({
    mutationFn: async (data: QuotaFormData) => (await apiRequest("POST", "/api/agent-quotas", {
      ...data, periodStart: new Date(data.periodStart).toISOString(), periodEnd: new Date(data.periodEnd).toISOString(),
    })).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agent-quotas"] }); toast({ title: "Quota created" }); setIsQuotaDialogOpen(false); quotaForm.reset({ agentId: 0, period: "", periodStart: "", periodEnd: "", targetDeals: 0, targetRevenue: "0" }); },
    onError: (err: Error) => toast({ title: "Quota not added", description: requestProblem(err,"Check the entries, then try again."), variant: "destructive" }),
  });

  const assignMerchant = useMutation({
    mutationFn: async (data: AssignMerchantData) => {
      const payload = { agentId: profileAgent!.id, dealId: data.dealId, ...(data.merchantName?.trim() ? { merchantName: data.merchantName.trim() } : {}) };
      return (await apiRequest("POST", "/api/agent-merchants", payload)).json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-merchants", profileAgent?.id] });
      toast({ title: "Merchant assigned" });
      assignForm.reset({ dealId: 0, merchantName: "" });
    },
    onError: (err: Error) => toast({ title: "Merchant not assigned", description: requestProblem(err,"Check your connection, then try again."), variant: "destructive" }),
  });

  const unassignMerchant = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/agent-merchants/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agent-merchants", profileAgent?.id] });
      toast({ title: "Merchant unassigned" });
    },
    onError: (err: Error) => toast({ title: "Merchant not removed", description: requestProblem(err,"Check your connection, then try again."), variant: "destructive" }),
  });

  const runCalculator = useMutation({
    mutationFn: async (data: CalcFormData) =>
      (await apiRequest("POST", "/api/agents/residual-calculator", data)).json() as Promise<CalcResult>,
    onSuccess: (result) => setCalcResult(result),
    onError: (err: Error) => toast({ title: "Not calculated", description: requestProblem(err,"Check the entries, then try again."), variant: "destructive" }),
  });

  async function bindLogin(previewOnly: boolean) {
    if (!bindAgent || binding) return;
    setBinding(true);
    try {
      const response = await apiRequest("POST", `/api/agents/${bindAgent.id}/bind-user`, { userId: bindUserId, previewOnly, ...(previewOnly ? {} : { review: bindPreview?.review }) });
      if (previewOnly) { setBindPreview(await response.json()); return; }
      toast({ title: `Login linked to ${agentName(bindAgent)}` });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents/readiness"] });
      void queryClient.invalidateQueries({ queryKey: ["/api/agents/readiness?view=setup"] });
      setBindAgent(null);
    } catch (error) { setBindPreview({ valid: false, message: requestProblem(error, "The login was not linked. Check your connection, then try again.") }); }
    finally { setBinding(false); }
  }

  const closeDialog = (discard = false) => {
    if (!discard && form.formState.isDirty && !window.confirm("Discard unsaved changes?")) return;
    setIsDialogOpen(false);
    setProfileProblem("");
    setEditingAgent(null);
    form.reset({ firstName: "", lastName: "", email: "", phone: "", role: "sales_rep", commissionSplitPercent: 60, territory: "", status: "active", hireDate: "", vestingMonths: 3, notes: "" });
  };

  const openEditDialog = (agent: Agent) => {
    setEditingAgent(agent);
    form.reset({
      firstName: agent.firstName, lastName: agent.lastName, email: agent.email,
      phone: agent.phone || "", role: agent.role || "sales_rep",
      commissionSplitPercent: agent.commissionSplitPercent ?? 60,
      managerId:agent.managerId??null,territory: agent.territory || "", status: agent.status || "active",
      hireDate: agent.hireDate ? new Date(agent.hireDate).toISOString().split("T")[0] : "",
      vestingMonths: agent.vestingMonths ?? 3,
      notes: agent.notes || "",
    });
    setProfileProblem("");
    setIsDialogOpen(true);
  };

  const onSubmit = async (data: AgentFormData) => {
    try {
      const { hireDate, commissionSplitPercent, ...rest } = data;
      const payload = {
        ...rest,
        ...(hireDate ? { hireDate: new Date(hireDate).toISOString() } : {}),
      };
      if (editingAgent) {
        // Send only what was changed, so an older stored value in another field cannot block the save.
        const changed = Object.fromEntries(Object.entries(payload).filter(([key]) => key in dirtyFields));
        if (!Object.keys(changed).length) { closeDialog(true); return; }
        await updateAgent.mutateAsync({ id: editingAgent.id, data: changed });
      }
      else { await createAgent.mutateAsync({...payload,commissionSplitPercent}); }
    } catch { }
  };

  const filteredAgents=directoryPage.data?.items;

  const activeAgents = agents?.filter((a) => a.status === "active") || [];
  const totalDeals = agents?.reduce((sum, a) => sum + (a.totalDeals || 0), 0) || 0;
  const avgDeals = activeAgents.length > 0 ? Math.round(totalDeals / activeAgents.length) : 0;
  const totalRevenue = agents?.reduce((sum, a) => sum + parseFloat(a.totalRevenue || "0"), 0) || 0;

  const getAgentQuota = (agentId: number): AgentQuota | undefined => quotas?.find(q => q.agentId === agentId);

  const exportAgentPayouts = (result: CalcResult) => {
    const rows = result.breakdown.map(b => ({
      merchantName: b.merchantName,
      totalShare: b.share.toFixed(2),
      repPayout: b.repShare.toFixed(2),
      ownerOverride: b.ownerShare.toFixed(2),
    }));
    rows.push({
      merchantName: "TOTAL",
      totalShare: result.totalResidual.toFixed(2),
      repPayout: result.repPayout.toFixed(2),
      ownerOverride: result.ownerOverride.toFixed(2),
    });
    exportToCSV(rows, `${result.agentName.replace(/\s/g, "_")}_payout_${result.month || "monthly"}`, [
      { key: "merchantName", label: "Merchant" },
      { key: "totalShare", label: "Total Residual Share" },
      { key: "repPayout", label: "Rep Payout" },
      { key: "ownerOverride", label: "Owner Override" },
    ]);
  };

  if (isError||directoryPage.isError) return <DashboardErrorState title="The agent list could not be loaded" onRetry={() => {void refetch();void directoryPage.refetch();}} />;

  return (
    <div className="space-y-4">
      <CrmPageHeader headingLevel={2} title="Agent management" primaryAction={<Button data-testid="button-add-agent" onClick={() => setIsDialogOpen(true)}><UserPlus className="mr-1 h-4 w-4" aria-hidden="true" />Add agent</Button>} secondaryActions={<>
              <Button
                variant="outline"
                onClick={() => exportToCSV((filteredAgents || []).map(a => ({
                    name: agentName(a), email: a.email, role: roleBadgeLabel(a.role || ""), territory: a.territory || "", status: statusLabel(a.status),
                    commissionPercent: a.commissionSplitPercent ?? "", totalDeals: a.totalDeals || 0, totalRevenue: a.totalRevenue || "0", notes: a.notes || "",
                  })), "agents", [
                    { key: "name", label: "Name" }, { key: "email", label: "Email" },
                    { key: "role", label: "Role" }, { key: "territory", label: "Territory" },
                    { key: "status", label: "Status" }, { key: "commissionPercent", label: "Commission %" },
                    { key: "totalDeals", label: "Opportunities" }, { key: "totalRevenue", label: "Revenue" },
                    { key: "notes", label: "Notes" },
                  ])}
                disabled={!filteredAgents?.length}
                title="Exports the agents shown on this page"
                data-testid="button-export-agents"
              ><Download className="mr-1 h-4 w-4" aria-hidden="true" />Export page</Button>
              <Button variant="outline" onClick={() => setIsQuotaDialogOpen(true)} data-testid="button-add-quota"><Target className="mr-1 h-4 w-4" aria-hidden="true" />Add quota</Button>
      </>} />
      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <TabsList className="mb-3 h-auto flex-wrap gap-1" data-testid="tabs-agent-management">
          <TabsTrigger value="team" data-testid="tab-team"><Users className="w-4 h-4 mr-1" />Team</TabsTrigger>
          <TabsTrigger value="metrics" data-testid="tab-metrics"><BarChart3 className="w-4 h-4 mr-1" />Activity</TabsTrigger>
          <TabsTrigger value="calculator" data-testid="tab-calculator"><Calculator className="w-4 h-4 mr-1" />Residual calculator</TabsTrigger>
          {isOwner && <TabsTrigger value="comp-model" data-testid="tab-comp-model"><BookOpen className="w-4 h-4 mr-1" />Compensation model</TabsTrigger>}
        </TabsList>

        {/* ─── TEAM MEMBERS TAB ─── */}
        <TabsContent value="team" className="space-y-4">
          <DirectoryTableTools state={directory} tableId="table-agents" searchLabel="Search agents" columns={["Agent","Role","Split","Territory","Status","Quota progress","Actions"]} sorts={["name","email","territory","joined"]}>
            <select aria-label="Agent profile status" className={directorySelectClass} value={profileView} onChange={e=>{setProfileView(e.target.value);directory.setPage(1)}}><option value="active">Active agents</option><option value="test">Test agents</option><option value="archived">Archived and pending</option><option value="all">All agents</option></select>
          </DirectoryTableTools>
          <p className="text-sm text-muted-foreground" data-testid="kpi-agents">{isLoading ? "Loading totals…" : <><span data-testid="text-active-agents-count">{plural(activeAgents.length, "active agent")}</span> · <span data-testid="text-total-deals">{plural(totalDeals, "opportunity", "opportunities")}</span> · <span data-testid="text-avg-deals">{activeAgents.length ? avgDeals : "—"} per agent on average</span> · <span data-testid="text-total-revenue">{formatCurrency(totalRevenue)} revenue managed</span></>}</p>
          <StaffTable singleAction data-testid="table-agents" aria-label="Agents">
            <TableHeader><TableRow><TableHead>Agent</TableHead><TableHead>Role</TableHead><TableHead>Split</TableHead><TableHead>Territory</TableHead><TableHead>Status</TableHead><TableHead>Quota progress</TableHead><TableHead>Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {directoryPage.isLoading || !filteredAgents ? Array.from({ length: 4 }, (_, i) => <TableRow key={i}><TableCell colSpan={7}><Skeleton className="h-8 w-full" /></TableCell></TableRow>)
                : !filteredAgents.length ? <TableRow><TableCell colSpan={7} className="space-y-3 py-8 text-center text-muted-foreground"><p role="status">{profileView === "active" && !directory.search && activeAgents.length ? "Every active agent profile is a test profile. Choose Test agents to see them." : profileView === "active" && !directory.search ? "No active agents yet. An agent profile holds the commission split and territory; the login is set up under Users." : "No agents match. Clear the search or choose another filter."}</p><Button type="button" variant="outline" onClick={() => setIsDialogOpen(true)}>Add agent</Button></TableCell></TableRow>
                : filteredAgents.map(agent => {
                  const quota = getAgentQuota(agent.id), archived = statusLabel(agent.status) === "Archived", name = agentName(agent);
                  const issue = setup?.find(r => r.agentId === agent.id)?.reasons.find(r => ["unbound", "wrong_role", "login_conflict", "user_missing"].includes(r));
                  return (
                    <TableRow key={agent.id} data-testid={`row-agent-${agent.id}`}>
                      <TableCell><div className="min-w-0 max-w-80">
                        <div className="flex min-w-0 items-center gap-2"><button type="button" className="min-w-0 truncate text-left font-medium hover:underline md:!min-h-0" title={name} onClick={() => setProfileAgent(agent)} data-testid={`button-profile-${agent.id}`}>{name}</button>{issue && <Badge variant="outline" className="shrink-0 border-amber-600 text-amber-800 dark:text-amber-300" data-testid={`badge-login-${agent.id}`}>{issueLabel(issue)}</Badge>}</div>
                        <p className="truncate text-xs text-muted-foreground" title={agent.email}>{agent.email}</p></div></TableCell>
                      <TableCell data-testid={`badge-role-${agent.id}`}>{roleBadgeLabel(agent.role || "sales_rep")}</TableCell>
                      <TableCell data-testid={`text-split-${agent.id}`}>{agent.commissionSplitPercent ?? 60}%</TableCell>
                      <TableCell>{agent.territory || "Not recorded"}</TableCell>
                      <TableCell><Badge variant={archived ? "secondary" : "outline"} data-testid={`badge-status-${agent.id}`}>{statusLabel(agent.status)}</Badge></TableCell>
                      <TableCell className="w-48">{quota ? <ProgressBar value={quota.actualDeals || 0} max={quota.targetDeals || 1} label="Quota" /> : "No quota set"}</TableCell>
                      <TableCell><CrmActionMenu label={`Actions for ${name}`} actions={[
                        { label: "View profile", allowed: true, onSelect: () => setProfileAgent(agent) },
                        { label: "Edit profile", allowed: true, onSelect: () => openEditDialog(agent) },
                        { label: "Link a login", allowed: !archived, reason: "Restore the agent first.", onSelect: () => { setBindAgent(agent); setBindUserId(""); setBindPreview(null); setLoginQuery(""); } },
                        { label: archived ? "Restore agent" : "Archive agent", allowed: true, destructive: !archived, onSelect: () => setStatusAgent(agent) },
                      ]} /></TableCell>
                    </TableRow>
                  );
                })}
            </TableBody>
          </StaffTable>
          {directoryPage.data && <DirectoryPager state={directory} total={directoryPage.data.total} />}

          {statusAgent && <AgentStatusDialog key={statusAgent.id} id={statusAgent.id} name={agentName(statusAgent)} status={statusAgent.status} expectedUpdatedAt={statusAgent.updatedAt ? new Date(statusAgent.updatedAt).toISOString() : null} onClose={() => setStatusAgent(null)} onDone={message => { setStatusAgent(null); toast({ title: message }); }} />}
          <Dialog open={isQuotaDialogOpen} onOpenChange={setIsQuotaDialogOpen}>
            <DialogContent>
              <DialogHeader><DialogTitle>Add a quota</DialogTitle><DialogDescription>A target for one agent over a period.</DialogDescription></DialogHeader>
              <Form {...quotaForm}>
                    <form onSubmit={quotaForm.handleSubmit((data) => createQuota.mutate(data))} id="agent-quota-form" className="space-y-4">
                      <FormField control={quotaForm.control} name="agentId" render={({ field }) => (
                        <FormItem>
                          <FormLabel>Agent</FormLabel>
                          <Select onValueChange={field.onChange} value={String(field.value || "")}>
                            <FormControl><SelectTrigger data-testid="select-quota-agent"><SelectValue placeholder="Select agent" /></SelectTrigger></FormControl>
                            <SelectContent>
                              {agents?.map((a) => <SelectItem key={a.id} value={String(a.id)}>{a.firstName} {a.lastName}</SelectItem>)}
                            </SelectContent>
                          </Select>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={quotaForm.control} name="period" render={({ field }) => (
                        <FormItem><FormLabel>Period</FormLabel><FormControl><Input {...field} placeholder="e.g. Q1 2026" data-testid="input-quota-period" /></FormControl><FormMessage /></FormItem>
                      )} />
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={quotaForm.control} name="periodStart" render={({ field }) => (
                          <FormItem><FormLabel>Starts</FormLabel><FormControl><Input {...field} type="date" data-testid="input-quota-start" /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={quotaForm.control} name="periodEnd" render={({ field }) => (
                          <FormItem><FormLabel>Ends</FormLabel><FormControl><Input {...field} type="date" data-testid="input-quota-end" /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={quotaForm.control} name="targetDeals" render={({ field }) => (
                          <FormItem><FormLabel>Target opportunities</FormLabel><FormControl><Input {...field} type="number" min={0} data-testid="input-quota-target-deals" /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={quotaForm.control} name="targetRevenue" render={({ field }) => (
                          <FormItem><FormLabel>Target revenue</FormLabel><FormControl><Input {...field} placeholder="e.g. 50000" data-testid="input-quota-target-revenue" /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                    </form>
                  </Form>
              <DialogFooter className="crm-dialog-footer gap-2"><Button type="button" variant="outline" onClick={() => setIsQuotaDialogOpen(false)}>Cancel</Button><Button type="submit" form="agent-quota-form" disabled={createQuota.isPending} data-testid="button-save-quota">{createQuota.isPending ? "Saving…" : "Add quota"}</Button></DialogFooter>
            </DialogContent>
          </Dialog>
          <CrmDetailDrawer open={isDialogOpen} onOpenChange={open=>{if(!open)closeDialog(true);else setIsDialogOpen(true)}} dirty={form.formState.isDirty} saving={createAgent.isPending||updateAgent.isPending} title={editingAgent ? `Edit ${agentName(editingAgent)}` : "Add agent"} description="Commission, territory and contact details. This does not create a login."
            footer={<><Button type="button" variant="outline" onClick={()=>closeDialog()}>Cancel</Button><Button type="submit" form="agent-profile-form" disabled={createAgent.isPending || updateAgent.isPending} data-testid="button-save-agent">{createAgent.isPending || updateAgent.isPending ? "Saving…" : editingAgent ? "Save" : "Add agent"}</Button></>}>
            {profileProblem&&<p role="alert" className="mb-4 text-sm text-destructive" data-testid="agent-profile-problem">{profileProblem}</p>}
            <Form {...form}>
                    {editingAgent&&<AgentSplitApproval key={editingAgent.id} agentId={editingAgent.id} currentPercent={editingAgent.commissionSplitPercent} updatedAt={editingAgent.updatedAt?new Date(editingAgent.updatedAt).toISOString():null} actorId={String(user?.id??'')} isAdmin={user?.role==='admin'}/>}
                    <form id="agent-profile-form" onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-4">
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="firstName" render={({ field }) => (
                          <FormItem><FormLabel>First name</FormLabel><FormControl><Input {...field} data-testid="input-first-name" /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="lastName" render={({ field }) => (
                          <FormItem><FormLabel>Last name</FormLabel><FormControl><Input {...field} data-testid="input-last-name" /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                      <FormField control={form.control} name="email" render={({ field }) => (
                        <FormItem><FormLabel>{editingAgent?.userId ? "Email (set by the linked login)" : "Email"}</FormLabel><FormControl><Input {...field} type="email" readOnly={!!editingAgent?.userId} data-testid="input-email" /></FormControl><FormMessage /></FormItem>
                      )} />
                      <FormField control={form.control} name="phone" render={({ field }) => (
                        <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} data-testid="input-phone" /></FormControl><FormMessage /></FormItem>
                      )} />
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="role" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Role</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger data-testid="select-role"><SelectValue placeholder="Select role" /></SelectTrigger></FormControl>
                              <SelectContent>
                                <SelectItem value="sales_rep">Sales rep</SelectItem>
                                <SelectItem value="manager">Manager</SelectItem>
                                <SelectItem value="iso_agent">ISO agent</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <FormField control={form.control} name="commissionSplitPercent" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Split % (rep receives)</FormLabel>
                            <FormControl><Input {...field} type="number" min={0} max={100} disabled={!!editingAgent} data-testid="input-commission" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="territory" render={({ field }) => (
                          <FormItem><FormLabel>Territory</FormLabel><FormControl><Input {...field} data-testid="input-territory" /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="managerId" render={({field})=><FormItem><FormLabel>Manager</FormLabel><FormControl><select className={directorySelectClass+" w-full"} value={field.value??""} onChange={e=>field.onChange(e.target.value?Number(e.target.value):null)}><option value="">No manager</option>{agents?.filter(a=>a.role==="manager"&&a.status==="active"&&a.id!==editingAgent?.id).map(a=><option key={a.id} value={a.id}>{a.firstName} {a.lastName}</option>)}</select></FormControl><FormMessage/></FormItem>}/>
                        {(!editingAgent || statusLabel(editingAgent.status) !== "Archived") && <FormField control={form.control} name="status" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Status</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger data-testid="select-status"><SelectValue placeholder="Select status" /></SelectTrigger></FormControl>
                              <SelectContent>
                                <SelectItem value="active">Active</SelectItem>
                                <SelectItem value="pending">Pending</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )} />}
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <FormField control={form.control} name="hireDate" render={({ field }) => (
                          <FormItem><FormLabel>Start date</FormLabel><FormControl><Input {...field} type="date" data-testid="input-hire-date" /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="vestingMonths" render={({ field }) => (
                          <FormItem><FormLabel>Vesting (months)</FormLabel><FormControl><Input {...field} type="number" min={0} max={120} placeholder="3" data-testid="input-vesting-months" /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                      <FormField control={form.control} name="notes" render={({ field }) => (
                        <FormItem><FormLabel>Notes and clawback terms</FormLabel><FormControl><Textarea {...field} rows={2} placeholder="Clawback terms, special conditions..." data-testid="textarea-notes" /></FormControl><FormMessage /></FormItem>
                      )} />
                    </form>
                  </Form>
          </CrmDetailDrawer>
        </TabsContent>

        {/* ─── RESIDUAL CALCULATOR TAB ─── */}
        <TabsContent value="calculator" className="space-y-6">
          <Card data-testid="card-residual-calculator">
            <CardHeader>
              <CardTitle>Monthly residual calculator</CardTitle>
              <CardDescription>
                Enter the residual the processor paid for one agent’s merchants. It is split by that agent’s percentage.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Form {...calcForm}>
                <form onSubmit={calcForm.handleSubmit((d) => runCalculator.mutate(d))} className="space-y-4 max-w-md">
                  <FormField control={calcForm.control} name="agentId" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Agent</FormLabel>
                      <Select onValueChange={field.onChange} value={String(field.value || "")}>
                        <FormControl><SelectTrigger data-testid="select-calc-agent"><SelectValue placeholder="Select agent" /></SelectTrigger></FormControl>
                        <SelectContent>
                          {activeAgents.map(a => (
                            <SelectItem key={a.id} value={String(a.id)} data-testid={`option-calc-agent-${a.id}`}>
                              {a.firstName} {a.lastName} ({a.commissionSplitPercent ?? 60}% split)
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={calcForm.control} name="totalResidual" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Residual received ($)</FormLabel>
                      <FormControl><Input {...field} type="number" step="0.01" min={0} placeholder="e.g. 2500.00" data-testid="input-calc-total" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={calcForm.control} name="month" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Month (optional)</FormLabel>
                      <FormControl><Input {...field} placeholder="e.g. April 2026" data-testid="input-calc-month" /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <Button type="submit" disabled={runCalculator.isPending} data-testid="button-run-calculator">
                    {runCalculator.isPending ? "Calculating…" : "Calculate split"}
                  </Button>
                </form>
              </Form>

              {calcResult && (
                <div className="mt-8 space-y-4" data-testid="calc-result">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-lg">Results for {calcResult.agentName}{calcResult.month ? ` — ${calcResult.month}` : ""}</h3>
                    <Button size="sm" variant="outline" onClick={() => exportAgentPayouts(calcResult)} data-testid="button-export-payout">
                      <Download className="w-4 h-4 mr-1" /> Export CSV
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <Card className="bg-muted/40">
                      <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Total residual</div>
                        <div className="text-2xl font-bold" data-testid="text-calc-total">{formatCurrency(calcResult.totalResidual)}</div>
                      </CardContent>
                    </Card>
                    <Card className="border-primary/30 bg-primary/5">
                      <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Rep payout ({calcResult.splitPercent}%)</div>
                        <div className="text-2xl font-bold text-primary" data-testid="text-calc-rep-payout">{formatCurrency(calcResult.repPayout)}</div>
                      </CardContent>
                    </Card>
                    <Card className="border-green-500/30 bg-green-500/5">
                      <CardContent className="pt-6">
                        <div className="text-sm text-muted-foreground">Owner share ({100 - calcResult.splitPercent}%)</div>
                        <div className="text-2xl font-bold text-green-700 dark:text-green-400" data-testid="text-calc-owner-override">{formatCurrency(calcResult.ownerOverride)}</div>
                      </CardContent>
                    </Card>
                  </div>

                  {calcResult.breakdown.length > 0 && (
                    <div>
                      <h4 className="font-medium mb-2">By merchant</h4>
                      <Table data-testid="table-calc-breakdown">
                        <TableHeader>
                          <TableRow>
                            <TableHead>Merchant</TableHead>
                            <TableHead className="text-right">Total share</TableHead>
                            <TableHead className="text-right">Rep payout</TableHead>
                            <TableHead className="text-right">Owner share</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {calcResult.breakdown.map((b, i) => (
                            <TableRow key={i} data-testid={`row-breakdown-${b.dealId}`}>
                              <TableCell className="font-medium">{b.merchantName}</TableCell>
                              <TableCell className="text-right">{formatCurrency(b.share)}</TableCell>
                              <TableCell className="text-right text-primary">{formatCurrency(b.repShare)}</TableCell>
                              <TableCell className="text-right text-green-700 dark:text-green-400">{formatCurrency(b.ownerShare)}</TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="border-t-2 font-semibold bg-muted/30">
                            <TableCell>Total</TableCell>
                            <TableCell className="text-right">{formatCurrency(calcResult.totalResidual)}</TableCell>
                            <TableCell className="text-right text-primary">{formatCurrency(calcResult.repPayout)}</TableCell>
                            <TableCell className="text-right text-green-700 dark:text-green-400">{formatCurrency(calcResult.ownerOverride)}</TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>
                  )}
                  {calcResult.breakdown.length === 0 && (
                    <p className="text-sm text-muted-foreground">
                      No merchants assigned to this agent yet. Assign merchants from the agent profile to get a per-merchant breakdown.
                    </p>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ─── COMP MODEL TAB ─── */}
        {isOwner && <TabsContent value="comp-model" className="space-y-4">
          <Card data-testid="card-comp-model">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><BookOpen className="w-5 h-5" />Compensation model</CardTitle>
              <CardDescription>Owner-only view — full compensation structure, vesting, and override schedule</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="rounded-lg border bg-muted/30 p-4 space-y-4" data-testid="comp-model-structure">
                <h3 className="font-semibold text-base">How the Split Works</h3>
                <div className="space-y-3 text-sm">
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs flex-shrink-0">1</div>
                    <div>
                      <div className="font-medium">Processor Pays Owner</div>
                      <div className="text-muted-foreground">Payarc pays the owner 50% of the spread (net revenue after processor costs) on every merchant account in the portfolio.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 h-5 w-5 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-xs flex-shrink-0">2</div>
                    <div>
                      <div className="font-medium">Owner Pays Rep (Configured Split)</div>
                      <div className="text-muted-foreground">The rep receives their configured split percentage of the owner's residual. Typical range: 60–70%. Set per agent in the Team Members tab.</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 h-5 w-5 rounded-full bg-green-600/10 flex items-center justify-center text-green-700 font-bold text-xs flex-shrink-0">3</div>
                    <div>
                      <div className="font-medium">Owner Override (Remainder)</div>
                      <div className="text-muted-foreground">Owner keeps the remainder as the override. Example: at a 65% rep split, the owner retains 35% as override income — typically $0.15–$0.20 per dollar of spread, or roughly 5–10 bps on volume.</div>
                    </div>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="font-semibold text-base">Example Calculation</h3>
                <div className="rounded-lg border overflow-hidden text-sm">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead>Line Item</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead className="text-right">Basis</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow><TableCell>Gross Spread (processor pays owner)</TableCell><TableCell className="text-right">$1,000</TableCell><TableCell className="text-right">50% of spread</TableCell></TableRow>
                      <TableRow><TableCell className="text-primary">Rep Payout (65% split)</TableCell><TableCell className="text-right text-primary">$650</TableCell><TableCell className="text-right">65% of owner residual</TableCell></TableRow>
                      <TableRow className="font-semibold"><TableCell className="text-green-700 dark:text-green-400">Owner Override (35%)</TableCell><TableCell className="text-right text-green-700 dark:text-green-400">$350</TableCell><TableCell className="text-right">35% retained</TableCell></TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="font-semibold text-base flex items-center gap-2"><Info className="w-4 h-4" />Vesting & Clawback Guidelines</h3>
                <div className="space-y-2 text-sm text-muted-foreground">
                  <div className="flex gap-2">
                    <span className="font-medium text-foreground min-w-32">Vesting Period:</span>
                    <span>Residuals typically vest after the merchant processes for 90 days (3 months). Merchants lost before vesting may not trigger a payout for that month.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-medium text-foreground min-w-32">Clawback Window:</span>
                    <span>If a merchant attrits within 6 months of activation, the rep may be subject to a full or partial clawback of commissions paid during that period.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-medium text-foreground min-w-32">Termination:</span>
                    <span>Upon rep termination, the owner retains the residual book. No further payouts are made unless otherwise contractually agreed.</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="font-medium text-foreground min-w-32">Per-Agent Notes:</span>
                    <span>Agent-specific vesting and clawback terms are stored in the Notes field on each agent record. Edit an agent to update these terms.</span>
                  </div>
                </div>
              </div>

              <Separator />

              <div className="space-y-3">
                <h3 className="font-semibold text-base">Typical Split Ranges</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="rounded-lg border p-3 space-y-1">
                    <div className="font-medium">New Rep</div>
                    <div className="text-2xl font-bold text-primary">50–60%</div>
                    <div className="text-muted-foreground">First 12 months / under 10 merchants</div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-1">
                    <div className="font-medium">Experienced Rep</div>
                    <div className="text-2xl font-bold text-primary">60–70%</div>
                    <div className="text-muted-foreground">12+ months / 10–25 active merchants</div>
                  </div>
                  <div className="rounded-lg border p-3 space-y-1">
                    <div className="font-medium">Top Producer / ISO</div>
                    <div className="text-2xl font-bold text-primary">70–80%</div>
                    <div className="text-muted-foreground">25+ merchants or ISO agreement</div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>}

        {/* ─── REP METRICS TAB ─── */}
        <TabsContent value="metrics" className="space-y-6" data-testid="tab-content-metrics">
          {/* ── Section 1: Call & Appointment Stats ── */}
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2"><Phone className="w-5 h-5" />Calls and appointments</CardTitle>
                  <CardDescription>Calls attempted, conversations, appointments, and task completions by rep.</CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Select value={metricsRange} onValueChange={(v) => setMetricsRange(v as "week" | "month" | "custom")}>
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="week">This week</SelectItem>
                      <SelectItem value="month">This month</SelectItem>
                      <SelectItem value="custom">Custom dates</SelectItem>
                    </SelectContent>
                  </Select>
                  {metricsRange === "custom" && (
                    <>
                      <Input type="date" className="w-36" value={metricsFrom} onChange={e => setMetricsFrom(e.target.value)} aria-label="From date" />
                      <Input type="date" className="w-36" value={metricsTo} onChange={e => setMetricsTo(e.target.value)} aria-label="To date" />
                    </>
                  )}
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {metricsRange === "custom" && !(metricsFrom && metricsTo) ? <p className="py-4 text-center text-sm text-muted-foreground">Choose both dates.</p> : repMetricsError ? <p role="alert" className="py-4 text-center text-sm">The figures could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryRepMetrics()}>Try again</Button></p> : !repMetrics ? (
                <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
              ) : repMetrics.agents.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No activity for this period yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rep</TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Calls made</TooltipTrigger><TooltipContent>Outgoing calls logged in this period</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Conversations</TooltipTrigger><TooltipContent>Calls where someone answered</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">No answer</TooltipTrigger><TooltipContent>Voicemail or no answer</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Booked</TooltipTrigger><TooltipContent>Appointments booked for this period</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Held</TooltipTrigger><TooltipContent>Appointments that took place</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Missed</TooltipTrigger><TooltipContent>Appointments cancelled or not attended</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Tasks done</TooltipTrigger><TooltipContent>Tasks completed in the selected period</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                        <TableHead className="text-right">
                          <TooltipProvider><Tooltip><TooltipTrigger className="cursor-default underline decoration-dotted">Tasks overdue</TooltipTrigger><TooltipContent>Every open task past its due date</TooltipContent></Tooltip></TooltipProvider>
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {repMetrics.agents.map(row => {
                        const calls = row.callsByOutcome;
                        const appts = row.appointmentsByStatus;
                        const tasks = row.taskStats;

                        function metricCell(value: number | null | undefined, warn?: boolean) {
                          if (value === null || value === undefined) {
                            return (
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <span className="text-xs text-muted-foreground cursor-default">—</span>
                                  </TooltipTrigger>
                                  <TooltipContent>This could not be loaded</TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            );
                          }
                          return <span className={warn && value > 0 ? "text-orange-600 font-medium" : ""}>{value}</span>;
                        }

                        const totalCalls = calls?._total ?? null;
                        const conversations = calls?.human_conversation ?? (calls === null ? null : 0);
                        const vmNoAnswer = calls?.voicemail_or_no_answer ?? (calls === null ? null : 0);
                        const apptScheduled = appts?.scheduled ?? (appts === null ? null : 0);
                        const apptHeld = appts === null ? null : ((appts["completed"] ?? 0) + (appts["held"] ?? 0));
                        const apptNoShow = appts === null ? null : ((appts["no_show"] ?? 0) + (appts["cancelled"] ?? 0));
                        const tasksDone = tasks?.completed ?? null;
                        const tasksOverdue = tasks?.overdue ?? null;

                        return (
                          <TableRow key={row.agentId} data-testid={`metrics-row-${row.agentId}`}>
                            <TableCell>
                              <div className="font-medium">{row.name}</div>
                              <div className="text-xs text-muted-foreground">{row.email}</div>
                            </TableCell>
                            <TableCell className="text-right">{metricCell(totalCalls)}</TableCell>
                            <TableCell className="text-right">{metricCell(conversations)}</TableCell>
                            <TableCell className="text-right">{metricCell(vmNoAnswer)}</TableCell>
                            <TableCell className="text-right">{metricCell(apptScheduled)}</TableCell>
                            <TableCell className="text-right">{metricCell(apptHeld)}</TableCell>
                            <TableCell className="text-right">{metricCell(apptNoShow)}</TableCell>
                            <TableCell className="text-right">{metricCell(tasksDone)}</TableCell>
                            <TableCell className="text-right">{metricCell(tasksOverdue, true)}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* ── Section 2: Readiness & Assignment (existing) ── */}
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><BarChart3 className="w-5 h-5" />Setup and workload</CardTitle>
              <CardDescription>What each agent still needs before they can take leads, and what they hold now.</CardDescription>
            </CardHeader>
            <CardContent>
              {readinessError ? <p role="alert" className="py-4 text-center text-sm">The list could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryReadiness()}>Try again</Button></p> : !readiness ? (
                <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
              ) : readiness.length === 0 ? (
                <p className="text-sm text-muted-foreground py-4 text-center">No agents yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rep</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Setup</TableHead>
                        <TableHead className="text-right">Contacts</TableHead>
                        <TableHead className="text-right">Cleared to call</TableHead>
                        <TableHead className="text-right">Tasks overdue</TableHead>
                        <TableHead>Last call</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {readiness.map(row => (
                        <TableRow key={row.agentId} data-testid={`readiness-row-${row.agentId}`}>
                          <TableCell>
                            <div className="font-medium">{row.name}</div>
                            <div className="text-xs text-muted-foreground">{row.email}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{statusLabel(row.status)}</Badge>
                          </TableCell>
                          <TableCell>
                            {row.ready ? <Badge variant="outline" className="border-green-700 text-green-800 dark:text-green-300" data-testid={`badge-ready-${row.agentId}`}>Ready</Badge>
                              : <span className="text-sm" data-testid={`badge-issues-${row.agentId}`}>{row.reasons.map(issueLabel).join(", ") || "Not ready"}</span>}
                          </TableCell>
                          <TableCell className="text-right font-medium">{row.assignmentCount}</TableCell>
                          <TableCell className="text-right">
                            {row.cr04EligibleCount === null ? (
                              <span className="text-xs text-muted-foreground" title="This could not be loaded">—</span>
                            ) : row.cr04EligibleCount}
                          </TableCell>
                          <TableCell className="text-right">
                            {row.overdueTasksCount > 0 ? (
                              <span className="text-orange-600 font-medium">{row.overdueTasksCount}</span>
                            ) : row.overdueTasksCount}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {row.lastActivityAt ? formatBusinessDate(row.lastActivityAt) : "No calls logged"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ─── BIND USER MODAL ─── */}
      <Dialog open={!!bindAgent} onOpenChange={(open) => { if (!open) { setBindAgent(null); setBindPreview(null); setBindUserId(""); } }}>
        <DialogContent data-testid="dialog-bind-user">
          <DialogHeader><DialogTitle>Link a login to {bindAgent && agentName(bindAgent)}</DialogTitle><DialogDescription>The login decides which records this agent sees.</DialogDescription></DialogHeader>
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium">Search active sales rep logins
                <Input value={loginQuery} maxLength={100} onChange={e=>{setLoginQuery(e.target.value);setBindPreview(null);setBindUserId("")}}
                  placeholder="Search by name or email" className="mt-1"/>
              </label>
              <label className="mt-3 grid gap-1 text-sm">Login
                <select data-testid="input-bind-user-id" className="min-w-0 h-11 rounded-md border px-2 bg-card" value={bindUserId}
                  onChange={e=>{setBindUserId(e.target.value);setBindPreview(null)}}>
                  <option value="">{loginOptions.isLoading?"Loading…":"Select a rep"}</option>
                  {loginOptions.data?.items.map(x=><option key={x.id} value={x.id}>{x.name} · {x.email}</option>)}
                </select>
              </label>
              {loginOptions.isError?<Button variant="outline" onClick={()=>loginOptions.refetch()}>Retry login search</Button>:
               loginOptions.data?.more?<p className="text-sm">Showing the first 25 results. Narrow the search to find more.</p>:
               loginOptions.data&&!loginOptions.data.items.length?<p className="text-sm">No active rep found. An admin can invite a rep from Settings → Users.</p>:null}
            </div>
            {bindPreview && (
              <div className="rounded-lg border p-3 text-sm space-y-1 bg-muted/30" data-testid="bind-preview-result">
                {(bindPreview as any).valid ? (
                  <>
                    <div><strong>{(bindPreview as any).userEmail}</strong> can be linked to <strong>{(bindPreview as any).agentName}</strong>.</div>
                    {(bindPreview as any).currentUserId && (
                      <div className="text-muted-foreground text-xs">This replaces the login linked now.</div>
                    )}
                  </>
                ) : (
                  <div className="text-destructive">{(bindPreview as any).message}</div>
                )}
              </div>
            )}
          </div>
          <DialogFooter className="crm-dialog-footer gap-2">
            <Button type="button" variant="outline" onClick={() => setBindAgent(null)}>Cancel</Button>
            {bindPreview?.valid && bindPreview.userId === bindUserId && bindPreview.agentId === bindAgent?.id
              ? <Button disabled={binding} data-testid="button-confirm-bind" onClick={() => void bindLogin(false)}>{binding ? "Linking…" : "Link login"}</Button>
              : <Button disabled={!bindUserId || binding} data-testid="button-preview-bind" onClick={() => void bindLogin(true)}>{binding ? "Checking…" : "Check"}</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ─── AGENT PROFILE SHEET ─── */}
      <Sheet open={!!profileAgent} onOpenChange={(open) => { if (!open) setProfileAgent(null); }}>
        <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto" data-testid="sheet-agent-profile">
          {profileAgent && (
            <div className="space-y-6">
              <SheetHeader>
                <SheetTitle data-testid="text-profile-name">{profileAgent.firstName} {profileAgent.lastName}</SheetTitle>
                <div className="flex flex-wrap gap-2 items-center">
                  <Badge variant="secondary">{roleBadgeLabel(profileAgent.role || "sales_rep")}</Badge>
                  <Badge variant="outline">{statusLabel(profileAgent.status)}</Badge>
                  <span className="text-sm text-muted-foreground">{profileAgent.email}</span>
                </div>
              </SheetHeader>

              <div className="grid grid-cols-2 gap-4 text-sm">
                <div><div className="text-muted-foreground">Commission split</div><div className="font-semibold text-primary text-lg" data-testid="text-profile-split">{profileAgent.commissionSplitPercent ?? 60}%</div></div>
                <div><div className="text-muted-foreground">Owner share</div><div className="font-semibold text-green-700 dark:text-green-400 text-lg" data-testid="text-profile-override">{100 - (profileAgent.commissionSplitPercent ?? 60)}%</div></div>
                <div><div className="text-muted-foreground">Territory</div><div className="font-medium">{profileAgent.territory || "Not recorded"}</div></div>
                <div><div className="text-muted-foreground">Opportunities</div><div className="font-medium">{profileAgent.totalDeals || 0}</div></div>
                <div><div className="text-muted-foreground">Revenue managed</div><div className="font-medium">{formatCurrency(profileAgent.totalRevenue)}</div></div>
                <div><div className="text-muted-foreground">Vesting period</div><div className="font-medium">{profileAgent.vestingMonths ?? 3} months</div></div>
                {profileAgent.hireDate && <div><div className="text-muted-foreground">Start date</div><div className="font-medium">{/* A calendar day stored at midnight UTC; read it at noon so no time zone moves it. */formatBusinessDate(`${new Date(profileAgent.hireDate).toISOString().slice(0, 10)}T12:00:00Z`)}</div></div>}
                {profileAgent.phone && <div><div className="text-muted-foreground">Phone</div><div className="font-medium">{profileAgent.phone}</div></div>}
              </div>

              {/* Monthly Residual Summary */}
              {profileResiduals && profileResiduals.length > 0 && (() => {
                const totalMonthlyNet = profileResiduals.reduce((s, r) => s + parseFloat(r.netRevenue || "0"), 0);
                const totalCommission = profileResiduals.reduce((s, r) => s + parseFloat(r.agentCommission || "0"), 0);
                const ownerOverride = totalMonthlyNet - totalCommission;
                return (
                  <div className="rounded-lg border p-3 space-y-2 bg-muted/30" data-testid="profile-residual-summary">
                    <div className="text-sm font-medium">Monthly residuals</div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div><div className="text-muted-foreground">Net revenue</div><div className="font-semibold">{formatCurrency(totalMonthlyNet)}</div></div>
                      <div><div className="text-muted-foreground">Rep payout</div><div className="font-semibold text-primary">{formatCurrency(totalCommission)}</div></div>
                      <div><div className="text-muted-foreground">Owner share</div><div className="font-semibold text-green-700 dark:text-green-400">{formatCurrency(ownerOverride)}</div></div>
                    </div>
                    <div className="text-xs text-muted-foreground">{plural(profileResiduals.length, "merchant")} · Based on residual data on file</div>
                  </div>
                );
              })()}

              {profileAgent.notes && (
                <div>
                  <div className="text-sm text-muted-foreground mb-1">Notes, vesting and clawback</div>
                  <div className="text-sm p-3 rounded-lg bg-muted/40 whitespace-pre-wrap" data-testid="text-profile-notes">{profileAgent.notes}</div>
                </div>
              )}

              <Separator />

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold">Assigned merchants</h3>
                  <span className="text-sm text-muted-foreground" data-testid="text-merchant-count">{profileMerchants ? plural(profileMerchants.length, "merchant") : ""}</span>
                </div>

                <form onSubmit={assignForm.handleSubmit(d => assignMerchant.mutate(d))} className="mb-4 space-y-3 rounded-md border p-3">
                  <TaskPicker label="Assign a merchant" kind="deal" value={assignForm.watch("dealId") ? String(assignForm.watch("dealId")) : ""} choose={id => assignForm.setValue("dealId", id ? Number(id) : 0)} />
                  <label className="block space-y-1 text-sm font-medium">Merchant name (optional)<Input {...assignForm.register("merchantName")} data-testid="input-merchant-name" /></label>
                  <Button type="submit" variant="outline" disabled={assignMerchant.isPending || !assignForm.watch("dealId")} data-testid="button-assign-merchant">{assignMerchant.isPending ? "Assigning…" : "Assign merchant"}</Button>
                </form>

                {profileMerchantsError ? <p role="alert" className="text-sm">The merchant list could not be loaded. <Button size="sm" variant="outline" onClick={() => void retryProfileMerchants()}>Try again</Button></p> : !profileMerchants ? (
                  <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
                ) : profileMerchants.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4" data-testid="text-no-merchants">No merchants assigned yet.</p>
                ) : (
                  <div className="space-y-2" data-testid="list-assigned-merchants">
                    {profileMerchants.map((m) => (
                      <div key={m.id} className="flex items-center justify-between p-3 rounded-lg border bg-card" data-testid={`item-merchant-${m.id}`}>
                        <div>
                          <div className="font-medium text-sm">{m.merchantName || "Merchant name not recorded"}</div>
                          <div className="text-xs text-muted-foreground">Assigned {formatBusinessDate(m.assignedAt)}</div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => unassignMerchant.mutate(m.id)}
                          disabled={unassignMerchant.isPending}
                          data-testid={`button-unassign-${m.id}`}
                        >
                          Remove
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
