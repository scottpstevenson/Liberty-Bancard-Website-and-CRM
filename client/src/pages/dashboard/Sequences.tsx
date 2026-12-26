import { useReviewTarget } from "@/hooks/use-review-target";
import { humanErrorMessage } from "@/lib/api-error";
import { formatRate, plural } from "@shared/crm-format";
import { countText, plainLabel } from "@/lib/plain-label";
import { channelLabel, consentTierLabel } from "@/lib/outreach-labels";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { SequenceReadiness } from "@/components/communications/SequenceReadiness";
import { Link as DashboardLink } from "wouter";
import {RecordChangeActions} from "@/components/crm/RecordChangeActions";
import { useState, useEffect, useRef } from "react";
import { ContentWorkspaceEntrance } from "@/components/dashboard/ContentWorkspace";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { useCatalogReadiness } from "@/hooks/use-catalog-readiness";
import { EmailLaneStates, LaneVerdictLine } from "@/components/crm/EmailLaneStates";
import { packageScopeOf, sequenceLaneStates, type PackageScope } from "@/lib/email-lane-states";
import { useAuth } from "@/hooks/use-auth";
import {useRetainedLocalIntent} from "@/hooks/use-retained-local-intent";
import {useRetainedCreateIntent} from "@/hooks/use-retained-create-intent";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { WebsiteWarmRevisionsPanel } from "@/components/dashboard/WebsiteWarmRevisionsPanel";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { DataState } from "@/components/ui/data-state";
import {
  Plus, Trash2, Loader2, Play, Pause, Mail, MessageSquare, Phone,
  CheckSquare, Clock, ChevronDown, ChevronUp, Users, Zap, Send, ArrowDown,
  FlaskConical, Pencil, AlertTriangle, RotateCcw,
  Link2, Link2Off, Eye,
} from "lucide-react";
import EmailPreviewModal, { EmailPreviewContent } from "@/components/EmailPreviewModal";
import { isGovernedSequence } from "@/lib/sequence-activation";

interface ABTestConfig {
  splitRatio: number;
  minSampleSize: number;
  winnerCriteria: "open_rate" | "reply_rate";
}

interface SequenceStep {
  id?: number;
  stepOrder: number;
  actionType: string;
  delayDays: number;
  delayHours: number;
  subject?: string;
  body?: string;
  config?: any;
  variantBEnabled?: boolean;
  variantBSubject?: string;
  variantBBody?: string;
  abTestConfig?: ABTestConfig;
}

const STEP_TYPES = [
  { value: "email", label: "Send email", icon: Mail },
  { value: "sms", label: "Send text message", icon: MessageSquare },
  { value: "call_reminder", label: "Call reminder", icon: Phone },
  { value: "task", label: "Create task", icon: CheckSquare },
  { value: "wait", label: "Wait", icon: Clock },
];

const TRIGGER_TYPES = [
  { value: "manual", label: "Added by hand" },
  { value: "deal_stage_changed", label: "When an opportunity changes stage" },
  { value: "contact_created", label: "When a contact is created" },
  { value: "form_submitted", label: "When a form is submitted" },
];

type SequenceBucket =
  | "cold_outreach"
  | "onboarding"
  | "nurture_followup"
  | "vertical_specific"
  | "transactional_operational"
  | "uncategorized"
  | "unknown";

const BUCKET_ORDER: SequenceBucket[] = [
  "cold_outreach",
  "onboarding",
  "nurture_followup",
  "vertical_specific",
  "transactional_operational",
  "uncategorized",
  "unknown",
];

const BUCKET_LABELS: Record<SequenceBucket, string> = {
  cold_outreach: "Cold outreach",
  onboarding: "Onboarding",
  nurture_followup: "Follow-up",
  vertical_specific: "For one industry",
  transactional_operational: "Account messages",
  uncategorized: "No group",
  unknown: "Grouping unavailable",
};

type WiringStatus = "connected" | "missing" | "invalid_stale" | "not_applicable";

function WiringBadge({ status }: { status: WiringStatus }) {
  if (status === "connected") {
    return (
      <Badge variant="outline" className="text-green-700 border-green-300 bg-green-50 dark:bg-green-900/20 text-xs">
        <Link2 className="w-3 h-3 mr-1" /> Workflow linked
      </Badge>
    );
  }
  if (status === "missing") {
    return (
      <Badge variant="outline" className="text-red-700 border-red-300 bg-red-50 dark:bg-red-900/20 text-xs">
        <Link2Off className="w-3 h-3 mr-1" /> Workflow not linked
      </Badge>
    );
  }
  if (status === "invalid_stale") {
    return (
      <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50 dark:bg-amber-900/20 text-xs">
        <AlertTriangle className="w-3 h-3 mr-1" /> Workflow link out of date
      </Badge>
    );
  }
  return null;
}

const ACTIVATE_ACKS = [
  "I have read every message and checked the wait times.",
  "The consent shown above is right for this sequence.",
  "I understand contacts can start being added to it straight away.",
];

class SavedStepDiffersError extends Error {}

function stepIcon(actionType: string) {
  const found = STEP_TYPES.find(s => s.value === actionType);
  return found ? found.icon : Clock;
}

function stepLabel(actionType: string) {
  const found = STEP_TYPES.find(s => s.value === actionType);
  return found ? found.label : plainLabel(actionType);
}

function supportsABTest(actionType: string) {
  return actionType === "email" || actionType === "sms";
}

export default function Sequences() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const sequenceIntents=useRetainedLocalIntent();
  const createIntents=useRetainedCreateIntent();
  const canAccessOutreachHub = user?.role === "admin" || user?.role === "manager";
  const [showCreate, setShowCreate] = useState(false);
  const [editingSeq, setEditingSeq] = useState<any | null>(null);
  const [editLoadingSteps, setEditLoadingSteps] = useState(false);
  const [originalStepIds, setOriginalStepIds] = useState<number[]>([]);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [expandedTierId, setExpandedTierId] = useState<number | null>(null);
  const [enrollDialogSeqId, setEnrollDialogSeqId] = useState<number | null>(null);
  const [enrollContactId, setEnrollContactId] = useState("");
  const [enrollDealId, setEnrollDealId] = useState("");
  const [enrollTab, setEnrollTab] = useState<"single" | "vertical">("single");
  const [bulkVertical, setBulkVertical] = useState("");
  const [bulkPreview, setBulkPreview] = useState<any>(null);
  const [bulkPreviewLoading, setBulkPreviewLoading] = useState(false);
  const [bulkConfirmText, setBulkConfirmText] = useState("");
  const [bodyPreviewTab, setBodyPreviewTab] = useState<Record<number, "write" | "preview">>({});
  const [activatingSeq, setActivatingSeq] = useState<any | null>(null);
  const [retiringSeq, setRetiringSeq] = useState<any | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const savedDraft = useRef("");
  const pause = useOutboundPauseObservation();
  const outreachOff = pause.data?.state !== "unpaused";
  const [activateChecks, setActivateChecks] = useState<boolean[]>([false, false, false]);

  useEffect(() => {
    if (activatingSeq !== null) setActivateChecks([false, false, false]);
  }, [activatingSeq]);

  const [form, setForm] = useState({
    name: "",
    description: "",
    triggerType: "manual",
    status: "active",
  });
  const [steps, setSteps] = useState<SequenceStep[]>([]);

  const isEditMode = editingSeq !== null;

  const {
    data: sequencesRaw,
    isLoading,
    isError: sequencesError,
    error: sequencesErrorObj,
    refetch: refetchSequences,
  } = useQuery<any[]>({
    queryKey: ["/api/sequences", "all"],
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/sequences?scope=all", undefined, undefined, signal)).json(),
  });
  const viewOnlyCount = Array.isArray(sequencesRaw) ? sequencesRaw.filter((seq) => seq.canEdit === false).length : 0;
  const sequences = Array.isArray(sequencesRaw) ? sequencesRaw : [];
  // A link to one sequence opens it here, the same way campaign links do.
  const missingReview = useReviewTarget("reviewSequence", Array.isArray(sequencesRaw) ? sequencesRaw : undefined, (id) => {
    setPackageFilter("all"); setBucketFilter("all"); setStatusFilter("all"); setWiringFilter("all"); setExpandedId(id);
  }, (id) => `[data-testid="card-sequence-${id}"]`);

  // Admin-only endpoint: a denied or failed read means the grouping is unknown,
  // not that every sequence is uncategorized.
  const { data: groupingMetaRaw, isError: groupingMetaError, error: groupingMetaErrorObj } = useQuery<any[]>({
    queryKey: ["/api/sequences/grouping-meta"],
  });
  const groupingMetaDenied = groupingMetaError && /^(401|403):/.test(String((groupingMetaErrorObj as Error)?.message ?? ""));
  const groupingMetaById = new Map<number, { bucket: SequenceBucket; wiring: { status: WiringStatus; workflowId: string | null } }>(
    (Array.isArray(groupingMetaRaw) ? groupingMetaRaw : []).map((m: any) => [m.id, { bucket: m.bucket, wiring: m.wiring }])
  );

  const [bucketFilter, setBucketFilter] = useState<"all" | SequenceBucket>("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "paused">("all");
  const [wiringFilter, setWiringFilter] = useState<"all" | "missing">("all");
  // Package grouping comes only from the catalog authority. It labels and filters; it never changes what a sequence can do,
  // and while the catalog cannot be read no sequence is hidden or called "other".
  const catalogRead = useCatalogReadiness();
  const [packageChoice, setPackageFilter] = useState<"all" | PackageScope | null>(null);
  const packageCounts = { current: 0, historical: 0, other: 0 };
  for (const seq of sequences) {
    const scope = packageScopeOf(catalogRead, "sequence", seq.id);
    if (scope) packageCounts[scope]++;
  }
  // Start on the current package, but never on an empty one while other sequences exist.
  const packageFilter = packageChoice ?? (packageCounts.current > 0 ? "current" : "all");

  const { data: allEnrollmentsRaw, isError: enrollmentReadError, isLoading: enrollmentReadLoading } = useQuery<any[]>({
    queryKey: ["/api/sequence-enrollments/owned", "all"],
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/sequence-enrollments/owned?scope=all", undefined, undefined, signal)).json(),
  });
  const allEnrollments = Array.isArray(allEnrollmentsRaw) ? allEnrollmentsRaw : [];

  const { data: contactsRes } = useQuery<{ data: any[]; total: number }>({
    queryKey: ["/api/contacts"],
  });
  const contacts = Array.isArray(contactsRes?.data) ? contactsRes.data : [];

  // A sequence row may be committed before every step is. The create command (ID + normalized fields) is retained, so a
  // lost response, double click, close or reload replays the same command and recovers the committed ID instead of
  // creating a duplicate; the recovered ID lets a retry read persisted steps back and save only the missing ones.
  const createIntent = createIntents.intent;
  const partialCreate = createIntent?.sequenceId ? { id: createIntent.sequenceId, name: createIntent.fields.name } : null;
  const createFieldsLocked = !!createIntent;

  const stepSignature = (row: any) => JSON.stringify([
    row.actionType, row.delayDays, row.delayHours, row.subject || null, row.body || null, row.config ?? null,
    row.variantBSubject || null, row.variantBBody || null,
  ]);
  const stepPayload = (s: SequenceStep, order: number) => ({
    stepOrder: order,
    actionType: s.actionType,
    delayDays: s.delayDays,
    delayHours: s.delayHours,
    subject: s.subject || null,
    body: s.body || null,
    config: s.config ?? null,

  });

  const createMutation = useMutation({
    mutationFn: async () => {
      // Server owns the initial paused status and step count. Retained fields win over the (locked) form.
      const intent = createIntents.begin({ name: form.name, description: form.description, triggerType: form.triggerType });
      let seq: { id: number; name: string } | null = intent.sequenceId ? { id: intent.sequenceId, name: intent.fields.name } : null;
      if (!seq) {
        const seqRes = await apiRequest("POST", "/api/sequences", {
          ...intent.fields, commandId: intent.commandId, expectedActorId: intent.actorId, expectedAccountVersion: intent.accountVersion,
        });
        const created = await seqRes.json();
        seq = { id: created.id, name: created.name ?? intent.fields.name };
        createIntents.recordCreated(seq.id);
      }
      const persistedRes = await apiRequest("GET", `/api/sequences/${seq.id}/steps`);
      const persisted: any[] = await persistedRes.json();
      // Steps already saved are authoritative: a differing editor copy is never silently skipped.
      for (const row of persisted) {
        const local = steps[row.stepOrder - 1];
        const expected = local ? stepSignature(stepPayload(local, row.stepOrder)) : null;
        if (expected !== stepSignature(row)) {
          throw new SavedStepDiffersError(`Step ${row.stepOrder} was already saved and differs from the editor. Restore the saved values, or close this dialog and edit the saved sequence; nothing further was saved.`);
        }
      }
      const persistedOrders = new Set(persisted.map((row) => row.stepOrder));
      for (let i = 0; i < steps.length; i++) {
        if (persistedOrders.has(i + 1)) continue;
        await apiRequest("POST", `/api/sequences/${seq.id}/steps`, stepPayload(steps[i], i + 1));
      }
      return seq;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      createIntents.clear();
      setShowCreate(false);
      setForm({ name: "", description: "", triggerType: "manual", status: "active" });
      setSteps([]);
      toast({ title: "Sequence created", description: "It is paused. You can activate it when you are ready." });
    },
    onError: (err: Error) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      toast({
        title: partialCreate ? "Sequence created but not all steps were saved" : "Sequence create not confirmed",
        description: `${humanErrorMessage(err)} Trying again will not create a second sequence.`,
        variant: "destructive",
      });
    },
  });

  // Confirm a retained create with no editor open (after close or reload): replaying the same command returns the
  // committed sequence or creates it once; never a second one.
  const confirmCreateMutation = useMutation({
    mutationFn: async () => {
      const intent = createIntent;
      if (!intent) throw new Error("There is no sequence waiting to be confirmed.");
      if (intent.sequenceId) return { id: intent.sequenceId };
      const res = await apiRequest("POST", "/api/sequences", {
        ...intent.fields, commandId: intent.commandId, expectedActorId: intent.actorId, expectedAccountVersion: intent.accountVersion,
      });
      const created = await res.json();
      createIntents.recordCreated(created.id);
      return created;
    },
    onSuccess: async (created: any) => {
      await queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      toast({ title: created?.replayed ? "Sequence already created" : "Sequence created paused",
        description: "It is paused. Open it to add or check its steps." });
    },
    onError: (err: Error) => toast({ title: "Create still not confirmed", description: humanErrorMessage(err), variant: "destructive" }),
  });
  const openSavedSequence = () => {
    const saved = sequencesRaw?.find((row: any) => row.id === createIntent?.sequenceId);
    if (!saved) { toast({ title: "Saved sequence not in the list yet", description: "Reload the list, then try again.", variant: "destructive" }); return; }
    createIntents.clear();
    void openEditDialog(saved);
  };

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const sequence=sequencesRaw?.find((row:any)=>row.id===id);
      if(!sequence?.version) throw new Error("This sequence is out of date on your screen. Reload the page, then retire it.");
      await apiRequest("DELETE", `/api/sequences/${id}`,sequenceIntents.payload(`retire:${id}`,{expectedVersion:sequence.version}));
      sequenceIntents.accepted(`retire:${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      setRetiringSeq(null);
      toast({ title: "Sequence retired",description:"Its history is kept. If you restore it, it comes back paused." });
    },
    onError:(error:Error)=>toast({title:"Sequence not retired",description:humanErrorMessage(error),variant:"destructive"}),
  });
  const restoreMutation=useMutation({
    mutationFn:async(id:number)=>{
      const sequence=sequencesRaw?.find((row:any)=>row.id===id);
      if(!sequence?.version) throw new Error("This sequence is out of date on your screen. Reload the page, then restore it.");
      await apiRequest("POST",`/api/sequences/${id}/restore`,sequenceIntents.payload(`restore:${id}`,{expectedVersion:sequence.version}));
      sequenceIntents.accepted(`restore:${id}`);
    },
    onSuccess:()=>{void queryClient.invalidateQueries({queryKey:["/api/sequences"]});toast({title:"Sequence restored",description:"It is paused. Nobody was added and nothing was sent."});},
    onError:(error:Error)=>toast({title:"Sequence not restored",description:humanErrorMessage(error),variant:"destructive"}),
  });

  const toggleMutation = useMutation({
    mutationFn: async (id: number) => {
      const sequence=sequencesRaw?.find((row:any)=>row.id===id);
      if(!sequence?.version) throw new Error("This sequence is out of date on your screen. Reload the page, then try again.");
      const res = await apiRequest("PUT", `/api/sequences/${id}/toggle-status`,sequenceIntents.payload(`toggle:${id}`,{expectedVersion:sequence.version}));
      sequenceIntents.accepted(`toggle:${id}`);
      return res.json();
    },
    onSuccess: (updated: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      setActivatingSeq(null);
      setActivateChecks([false, false, false]);
      toast({ title: updated?.status === "active" ? "Sequence activated" : updated?.status === "paused" ? "Sequence paused" : "Sequence updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Status not changed", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  // Pausing is immediate. Activating always asks first; Wave 6 sequences (see client/src/lib/sequence-activation.ts) can
  // start enrolling as soon as they are active, so theirs also needs the acknowledgement checklist.
  const handleToggleClick = (seq: any) => {
    if (seq.status !== "active") {
      setActivatingSeq(seq);
    } else {
      toggleMutation.mutate(seq.id);
    }
  };

  const handleConfirmActivate = () => {
    if (!activatingSeq) return;
    toggleMutation.mutate(activatingSeq.id);
  };

  const enrollMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/sequence-enrollments", {
        sequenceId: enrollDialogSeqId,
        contactId: enrollContactId ? Number(enrollContactId) : null,
        dealId: enrollDealId ? Number(enrollDealId) : null,
        status: "active",
        currentStep: 0,
        nextActionAt: new Date().toISOString(),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequence-enrollments"] });
      setEnrollDialogSeqId(null);
      setEnrollContactId("");
      setEnrollDealId("");
      toast({ title: "Contact enrolled in sequence" });
    },
    onError: (err: Error) => {
      toast({ title: "Contact not added", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const {
    data: verticalsData,
    isPending: verticalsIsPending,
    isError: verticalsIsError,
  } = useQuery<Array<{ vertical: string; count: number }>>({
    queryKey: ["/api/contacts/verticals"],
    enabled: enrollTab === "vertical" && enrollDialogSeqId !== null,
  });
  const verticalsList = Array.isArray(verticalsData) ? verticalsData : [];

  async function handleVerticalPreview() {
    if (!bulkVertical || !enrollDialogSeqId) return;
    setBulkPreviewLoading(true);
    setBulkPreview(null);
    try {
      const res = await apiRequest("POST", `/api/sequences/${enrollDialogSeqId}/enroll-vertical/preview`, { vertical: bulkVertical });
      const data = await res.json();
      setBulkPreview(data);
    } catch (err: any) {
      toast({ title: "Preview not loaded", description: humanErrorMessage(err), variant: "destructive" });
    } finally {
      setBulkPreviewLoading(false);
    }
  }

  const bulkEnrollMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/sequences/${enrollDialogSeqId}/enroll-vertical`, {
        vertical: bulkVertical,
        confirmed: true,
      });
      return res.json();
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequence-enrollments"] });
      setEnrollDialogSeqId(null);
      setBulkVertical("");
      setBulkPreview(null);
      setBulkConfirmText("");
      toast({
        title: `Bulk enrollment queued`,
        description: `Queued: ${data.queued} | Skipped already enrolled: ${data.skippedBreakdown?.alreadyEnrolled ?? 0} | Skipped ineligible/DNC/opt-out: ${data.skippedBreakdown?.ineligible ?? 0} | Skipped missing contact info: ${data.skippedBreakdown?.missingInfo ?? 0}`,
      });
    },
    onError: (err: Error) => {
      toast({ title: "Bulk enrollment failed", description: err.message, variant: "destructive" });
    },
  });

  const editMutation = useMutation({
    mutationFn: async () => {
      if (!editingSeq) return;
      if (editHydrationError) throw new Error("Existing steps did not load. Reload them before saving.");
      const editorSteps=steps.map((s,index)=>({
        ...(s.id?{id:s.id}:{}),stepOrder:index+1,actionType:s.actionType,delayDays:s.delayDays,delayHours:s.delayHours,
        subject:s.subject || null,body:s.body || null,config:s.config || null,

      }));
      await apiRequest("PUT", `/api/sequences/${editingSeq.id}`,sequenceIntents.payload(`edit:${editingSeq.id}`,{
        expectedVersion:editingSeq.version,
        name: form.name,
        description: form.description,
        triggerType: form.triggerType,
        steps:editorSteps,
      }));
      sequenceIntents.accepted(`edit:${editingSeq.id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/sequences"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sequences", editingSeq?.id, "steps"] });
      setEditingSeq(null);
      setOriginalStepIds([]);
      setForm({ name: "", description: "", triggerType: "manual", status: "active" });
      setSteps([]);
      toast({ title: "Sequence updated" });
    },
    onError: (err: Error) => {
      toast({ title: "Sequence not saved", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  const draftText = (fields: { name: string; description: string; triggerType: string }, list: unknown[]) =>
    JSON.stringify([fields.name, fields.description, fields.triggerType, list]);
  const [editHydrationError, setEditHydrationError] = useState<string | null>(null);

  // Each hydration owns a generation and an AbortController. A late response from an earlier open, another sequence
  // or another account can never write into the current editor.
  const hydrationGeneration = useRef(0);
  const hydrationAbort = useRef<AbortController | null>(null);
  const invalidateHydration = () => {
    hydrationGeneration.current++;
    hydrationAbort.current?.abort();
    hydrationAbort.current = null;
  };
  const hydrateEditSteps = async (seq: any) => {
    invalidateHydration();
    const generation = hydrationGeneration.current;
    const controller = new AbortController();
    hydrationAbort.current = controller;
    const current = () => generation === hydrationGeneration.current && !controller.signal.aborted;
    setEditLoadingSteps(true);
    setEditHydrationError(null);
    try {
      const res = await apiRequest("GET", `/api/sequences/${seq.id}/steps`, undefined, undefined, controller.signal);
      const existingSteps: any[] = await res.json();
      if (!current()) return;
      setOriginalStepIds(existingSteps.map((s: any) => s.id));
      const loadedSteps = existingSteps.map((s: any) => ({
        id: s.id,
        stepOrder: s.stepOrder,
        actionType: s.actionType,
        delayDays: s.delayDays,
        delayHours: s.delayHours,
        subject: s.subject || "",
        body: s.body || "",
        // Advanced step configuration is retained so a later save cannot clear it.
        config: s.config ?? null,
        variantBEnabled: !!(s.variantBBody || s.variantBSubject),
        variantBSubject: s.variantBSubject || "",
        variantBBody: s.variantBBody || "",
        abTestConfig: s.abTestConfig || { splitRatio: 50, minSampleSize: 100, winnerCriteria: "open_rate" as const },
      }));
      setSteps(loadedSteps);
      savedDraft.current = draftText({ name: seq.name, description: seq.description || "", triggerType: seq.triggerType || "manual" }, loadedSteps);
    } catch (err) {
      if (!current()) return;
      // A failed read must not become an empty step list that a save would persist.
      setSteps([]);
      setOriginalStepIds([]);
      setEditHydrationError(humanErrorMessage(err));
    } finally {
      if (current()) setEditLoadingSteps(false);
    }
  };

  const openEditDialog = async (seq: any) => {
    setEditingSeq(seq);
    setForm({
      name: seq.name,
      description: seq.description || "",
      triggerType: seq.triggerType || "manual",
      status: seq.status,
    });
    await hydrateEditSteps(seq);
  };

  const hasUnsavedDraft = (showCreate || isEditMode) && !editLoadingSteps && !editHydrationError && !(createIntent && !isEditMode)
    && draftText(form, steps) !== savedDraft.current;
  const requestCloseDialog = () => { if (hasUnsavedDraft) setConfirmDiscard(true); else closeDialog(); };
  const closeDialog = () => {
    setConfirmDiscard(false);
    invalidateHydration();
    setEditLoadingSteps(false);
    setEditHydrationError(null);
    const keepCreateDraft = !isEditMode && !!createIntent;
    setShowCreate(false);
    setEditingSeq(null);
    setOriginalStepIds([]);
    // A retained (unconfirmed or partial) create keeps its draft; confirm or discard it from the banner.
    if (!keepCreateDraft) {
      setForm({ name: "", description: "", triggerType: "manual", status: "active" });
      setSteps([]);
    }
  };

  // Another account (or a changed account version) never sees or edits the previous account's drafts, partial IDs or
  // in-flight editor reads.
  const actorIdentity = `${user?.id ?? ""}:${user?.accountVersion ?? ""}`;
  const previousActor = useRef(actorIdentity);
  useEffect(() => {
    if (previousActor.current === actorIdentity) return;
    previousActor.current = actorIdentity;
    invalidateHydration();
    setEditLoadingSteps(false);
    setEditHydrationError(null);
    setShowCreate(false);
    setEditingSeq(null);
    setOriginalStepIds([]);
    setForm({ name: "", description: "", triggerType: "manual", status: "active" });
    setSteps([]);
  }, [actorIdentity]);
  useEffect(() => () => invalidateHydration(), []);

  const openCreateDialog = () => {
    if (createIntent) {
      setForm({ ...form, ...createIntent.fields, status: "active" });
    }
    savedDraft.current = draftText({ name: "", description: "", triggerType: "manual" }, []);
    setShowCreate(true);
  };

  const addStep = () => {
    setSteps([...steps, {
      stepOrder: steps.length + 1,
      actionType: "email",
      delayDays: steps.length === 0 ? 0 : 2,
      delayHours: 0,
      subject: "",
      body: "",
      variantBEnabled: false,
      variantBSubject: "",
      variantBBody: "",
      abTestConfig: { splitRatio: 50, minSampleSize: 100, winnerCriteria: "open_rate" },
    }]);
  };

  const updateStep = (index: number, updates: Partial<SequenceStep>) => {
    const updated = [...steps];
    updated[index] = { ...updated[index], ...updates };
    setSteps(updated);
  };

  const removeStep = (index: number) => {
    setSteps(steps.filter((_, i) => i !== index).map((s, i) => ({ ...s, stepOrder: i + 1 })));
  };

  const totalEnrollments = allEnrollments?.length || 0;
  const activeEnrollments = enrollmentReadError ? "Not available" : enrollmentReadLoading ? "Loading" : allEnrollments.filter(e => e.status === "active").length;
  const completedEnrollments = enrollmentReadError ? "Not available" : enrollmentReadLoading ? "Loading" : allEnrollments.filter(e => e.status === "completed").length;

  if (isLoading) {
    return (
      <div className="space-y-6" data-testid="sequences-loading">
        <Skeleton className="h-8 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)}
        </div>
        <Skeleton className="h-48" />
      </div>
    );
  }

  if (sequencesError) {
    return (
      <div className="space-y-6" data-testid="sequences-page">
      <ContentWorkspaceEntrance />
        <div>
          <h2 className="text-xl font-bold" data-testid="text-page-heading">Sequences</h2>
        </div>
        <DataState
          query={{ isLoading: false, isError: true, error: sequencesErrorObj, refetch: refetchSequences }}
          errorTitle="Sequences could not be loaded"
          testId="sequences"
        >
          <></>
        </DataState>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="sequences-page">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold" data-testid="text-page-heading">Sequences</h2>
        </div>
        <Button onClick={openCreateDialog} className="gap-2" data-testid="button-create-sequence">
          <Plus className="w-4 h-4" /> Create sequence
        </Button>
      </div>

      {createIntent && !showCreate && !isEditMode && (
        <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-4 text-sm dark:bg-amber-900/20" data-testid="sequence-create-retained">
          <p className="font-medium">
            {createIntent.sequenceId
              ? `Sequence "${createIntent.fields.name}" was created paused, but its steps were not confirmed saved.`
              : `Creating "${createIntent.fields.name}" was not confirmed.`}
          </p>
          <p className="mt-1 text-muted-foreground">
            {createIntent.sequenceId
              ? "Open the saved sequence to check or add its steps. Nothing was activated or sent."
              : "Confirm to finish creating it. You will not get a second copy."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {createIntent.sequenceId
              ? <Button size="sm" onClick={openSavedSequence} data-testid="button-open-saved-sequence">Open saved sequence</Button>
              : <Button size="sm" onClick={() => confirmCreateMutation.mutate()} disabled={confirmCreateMutation.isPending} data-testid="button-confirm-create">
                  {confirmCreateMutation.isPending ? "Confirming…" : "Confirm create"}
                </Button>}
            <Button size="sm" variant="outline" onClick={() => { createIntents.clear(); setForm({ name: "", description: "", triggerType: "manual", status: "active" }); setSteps([]); }} data-testid="button-discard-create">Dismiss</Button>
          </div>
        </div>
      )}

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm" aria-label="Sequence totals">
        {([
          ["kpi-total-sequences", "Sequences", String(sequences?.length || 0)],
          ["kpi-total-emails-sent", "Emails sent", sequences?.every((s:any)=>Number.isSafeInteger(s.totalSent)) ? sequences.reduce((sum:number,s:any)=>sum+s.totalSent,0).toLocaleString() : "Not available"],
          ["kpi-active-enrollments", "Active members", String(activeEnrollments)],
          ["kpi-completed", "Completed", String(completedEnrollments)],
          ["kpi-conversion", "Completion rate", enrollmentReadError ? "Not available" : enrollmentReadLoading ? "Loading" : formatRate(Number(completedEnrollments), totalEnrollments)],
        ] as const).map(([id, label, value]) => <div key={id} className="flex items-baseline gap-1.5" data-testid={id}><dt className="text-muted-foreground">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd></div>)}
      </dl>

      {(!sequences || sequences.length === 0) ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Zap className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-2">No sequences yet</p>
            <p className="text-sm text-muted-foreground mb-4">A sequence is a set of emails, texts and tasks sent over several days. A new one starts paused.</p>
            <Button onClick={openCreateDialog} data-testid="button-empty-create">
              <Plus className="w-4 h-4 mr-2" /> Create sequence
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {viewOnlyCount > 0 && <p className="text-sm text-muted-foreground" data-testid="text-sequences-view-only">You can view {viewOnlyCount === sequences.length ? "these sequences" : `${viewOnlyCount} of these sequences`} but not change them, because an administrator or another manager made them. Ask an administrator if one needs a change.</p>}
          {groupingMetaError && (
            <p role="status" className="text-sm text-muted-foreground" data-testid="grouping-meta-unavailable">
              {groupingMetaDenied
                ? "Groups and workflow links are shown to administrators only."
                : "Groups and workflow links could not be loaded, so they are not shown."}
            </p>
          )}
          <p className="text-sm text-muted-foreground" data-testid="text-sequence-readiness-note">
            Members on hold are not contacted. Sales campaign holds are listed in <Link className="underline" href="/dashboard/lead-ops?tab=sfp">Lead Ops</Link>.
          </p>
          <Card data-testid="card-sequence-filters">
            <CardContent className="p-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label htmlFor="seq-filter-package" className="text-xs text-muted-foreground">Package</Label>
                  {catalogRead.status === "ready" ? (
                    <Select value={packageFilter} onValueChange={(v) => setPackageFilter(v as "all" | PackageScope)}>
                      <SelectTrigger id="seq-filter-package" data-testid="select-package-filter">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">{`All sequences (${sequences.length})`}</SelectItem>
                        <SelectItem value="current">{`Current package (${packageCounts.current})`}</SelectItem>
                        <SelectItem value="historical">{`Older packages (${packageCounts.historical})`}</SelectItem>
                        <SelectItem value="other">{`Other, not in a package (${packageCounts.other})`}</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    <p role="status" className="text-xs text-muted-foreground" data-testid="package-filter-unavailable">
                      {catalogRead.status === "loading" ? "Loading packages." : "Packages could not be loaded, so every sequence is shown."}
                    </p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="seq-filter-group" className="text-xs text-muted-foreground">Group</Label>
                  <Select value={bucketFilter} onValueChange={(v) => setBucketFilter(v as any)}>
                    <SelectTrigger id="seq-filter-group" data-testid="select-bucket-filter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All groups</SelectItem>
                      {BUCKET_ORDER.map(b => (
                        <SelectItem key={b} value={b}>{BUCKET_LABELS[b]}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="seq-filter-status" className="text-xs text-muted-foreground">Status</Label>
                  <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v as any)}>
                    <SelectTrigger id="seq-filter-status" data-testid="select-status-filter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All statuses</SelectItem>
                      <SelectItem value="active">Active</SelectItem>
                      <SelectItem value="paused">Paused</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="seq-filter-workflow" className="text-xs text-muted-foreground">GoHighLevel workflow</Label>
                  <Select value={wiringFilter} onValueChange={(v) => setWiringFilter(v as any)}>
                    <SelectTrigger id="seq-filter-workflow" data-testid="select-wiring-filter">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">Any</SelectItem>
                      <SelectItem value="missing">Workflow not linked</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>
          {missingReview && <p role="status" className="text-sm text-muted-foreground">That sequence could not be found in this account.</p>}

          {(() => {
            const enriched = sequences.map((seq: any) => {
              const meta = groupingMetaById.get(seq.id);
              const bucket: SequenceBucket = meta?.bucket || (groupingMetaError ? "unknown" : "uncategorized");
              const wiring = meta?.wiring || { status: "not_applicable" as WiringStatus, workflowId: null };
              return { seq, bucket, wiring };
            });
            const filtered = enriched.filter(({ seq, bucket, wiring }) => {
              if (catalogRead.status === "ready" && packageFilter !== "all" && packageScopeOf(catalogRead, "sequence", seq.id) !== packageFilter) return false;
              if (bucketFilter !== "all" && bucket !== bucketFilter) return false;
              if (statusFilter !== "all" && seq.status !== statusFilter) return false;
              if (wiringFilter === "missing" && wiring.status !== "missing" && wiring.status !== "invalid_stale") return false;
              return true;
            });
            if (filtered.length === 0) {
              return (
                <Card>
                  <CardContent className="py-10 text-center text-sm text-muted-foreground" data-testid="text-no-filtered-sequences">
                    No sequences match the selected filters.
                  </CardContent>
                </Card>
              );
            }
            const groups = new Map<SequenceBucket, typeof filtered>();
            for (const item of filtered) {
              const arr = groups.get(item.bucket) || [];
              arr.push(item);
              groups.set(item.bucket, arr);
            }
            const bucketsToRender = bucketFilter === "all" ? BUCKET_ORDER : [bucketFilter];
            return (
              <div className="space-y-6">
                {bucketsToRender.map(bucket => {
                  const items = groups.get(bucket);
                  if (!items || items.length === 0) return null;
                  return (
                    <div key={bucket} data-testid={`group-${bucket}`}>
                      {bucketFilter === "all" && (
                        <div className="flex items-center gap-2 mb-2">
                          <h3 className="text-sm font-semibold text-muted-foreground" data-testid={`heading-group-${bucket}`}>
                            {BUCKET_LABELS[bucket]}
                          </h3>
                          <Badge variant="secondary" className="text-xs">{items.length}</Badge>
                        </div>
                      )}
                      <div className="space-y-3">
                        {items.map(({ seq, wiring }) => {
            const seqEnrollments = allEnrollments?.filter(e => e.sequenceId === seq.id) || [];
            const isExpanded = expandedId === seq.id;
            const hasSmsSteps = seq.channelsAllowed?.includes("sms");
            return (
              <Card key={seq.id} data-testid={`card-sequence-${seq.id}`}>
                {(enrollmentReadError || enrollmentReadLoading) && <p role="status" className="px-4 pt-3 text-sm">{enrollmentReadError ? "Member counts could not be loaded." : "Loading member counts…"}</p>}
                <CardContent className="pt-4 pb-4">
                  <div className="flex flex-col items-start justify-between gap-3 sm:flex-row">
                    <div className="w-full min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="min-w-0 break-words font-semibold" data-testid={`text-seq-name-${seq.id}`}>{seq.name}</h3>
                        <Badge variant={seq.status === "active" ? "default" : "secondary"} data-testid={`badge-seq-status-${seq.id}`}>
                          {seq.status === "paused" && !seq.retiredAt && <Pause aria-hidden="true" className="mr-1 h-3 w-3" data-testid={`badge-paused-${seq.id}`} />}
                          {seq.retiredAt ? "Retired" : plainLabel(seq.status, "Status not recorded")}
                        </Badge>
                        <Badge variant="outline" data-testid={`badge-seq-trigger-${seq.id}`}>
                          {TRIGGER_TYPES.find(t => t.value === seq.triggerType)?.label || plainLabel(seq.triggerType)}
                        </Badge>
                        {seq.sequenceFamily && (
                          <Badge variant="outline" className="text-xs" data-testid={`badge-family-${seq.id}`}>
                            {plainLabel(seq.sequenceFamily)}
                          </Badge>
                        )}
                        {groupingMetaById.get(seq.id)?.wiring ? <WiringBadge status={wiring.status} /> : <span className="text-xs text-muted-foreground">Workflow link not checked</span>}
                      {/* #986 — Enrolled contacts count badge */}
                      {seqEnrollments.length > 0 && (
                        <Badge variant="outline" className="text-xs" data-testid={`badge-enrolled-${seq.id}`}>
                          <Users className="w-3 h-3 mr-1" />{plural(seqEnrollments.length, "member")}
                        </Badge>
                      )}
                      </div>
                      {seq.description && (
                        <p className="text-sm text-muted-foreground mt-1 break-words">{seq.description}</p>
                      )}
                      {/* #905 — Avg sequence length + step count sub-line */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-2 text-xs text-muted-foreground">
                        <span data-testid={`text-step-count-${seq.id}`}>{seq.totalSteps == null ? "Steps not recorded" : plural(seq.totalSteps, "step")}</span>
                        {/* #1443 — Avg step delay computed from sequence steps */}
                        {(seq as any).avgDelayDays > 0 && (
                          <span data-testid={`text-avg-delay-${seq.id}`}>About {plural((seq as any).avgDelayDays, "day")} between steps</span>
                        )}
                        <span>{enrollmentReadError ? "Not available" : enrollmentReadLoading ? "Loading" : `${seqEnrollments.filter((e: any) => e.status === "active").length} active`}</span>
                        <span>{enrollmentReadError ? "" : enrollmentReadLoading ? "" : `${seqEnrollments.filter((e: any) => e.status === "completed").length} completed`}</span>
                      </div>
                      <SequenceReadiness sequenceId={seq.id} facts={(seq as any).runtimeFacts} />
                      {(() => {
                        const lanes = sequenceLaneStates({
                          sequence: { id: seq.id, status: seq.status, totalSteps: seq.totalSteps ?? null, retiredAt: seq.retiredAt ?? null },
                          catalog: catalogRead,
                          enrollments: enrollmentReadError || enrollmentReadLoading ? null : seqEnrollments,
                        });
                        return (
                          <div className="mt-2 space-y-1.5" data-testid={`lanes-${seq.id}`}>
                            <LaneVerdictLine states={lanes} testId={`lane-verdict-${seq.id}`} />
                            <EmailLaneStates states={lanes} testId={`lane-states-${seq.id}`} />
                          </div>
                        );
                      })()}
                      {/* #547 — Per-card completion percent bar */}
                      {seqEnrollments.length > 0 && (() => {
                        const completed = seqEnrollments.filter((e: any) => e.status === "completed").length;
                        const pct = Math.round((completed / seqEnrollments.length) * 100);
                        return (
                          <div className="mt-2 flex items-center gap-2" data-testid={`completion-bar-${seq.id}`}>
                            <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                              <div className="h-full bg-primary rounded-full transition-all" style={{ width: `${pct}%` }} data-testid={`completion-fill-${seq.id}`} />
                            </div>
                            <span className="text-xs text-muted-foreground shrink-0">{pct}% complete</span>
                          </div>
                        );
                      })()}
                      {(seq.eligibleConsentTiers?.length > 0 || seq.channelsAllowed?.length > 0 || seq.offerRoutes?.length > 0) && (
                        <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                          {seq.channelsAllowed?.length > 0 && (
                            <div className="flex gap-1" data-testid={`channels-${seq.id}`}><dt className="text-muted-foreground">Sends by</dt><dd>{seq.channelsAllowed.map((ch: string) => channelLabel(ch)).join(", ")}</dd></div>
                          )}
                          {seq.eligibleConsentTiers?.length > 0 && (
                            <div className="flex gap-1" data-testid={`consent-tiers-${seq.id}`}><dt className="shrink-0 text-muted-foreground">Consent</dt><dd>{seq.eligibleConsentTiers.map((tier: string) => consentTierLabel(tier)).join("; ")}</dd></div>
                          )}
                          {seq.offerRoutes?.length > 0 && (
                            <div className="flex gap-1" data-testid={`offer-routes-${seq.id}`}><dt className="text-muted-foreground">Offers</dt><dd>{seq.offerRoutes.map((route: string) => plainLabel(route)).join(", ")}</dd></div>
                          )}
                        </dl>
                      )}
                      {seq.sequenceFamily && (!seq.totalSteps || seq.totalSteps === 0) && (
                        <div className="flex items-center gap-1 mt-2 text-xs text-destructive" data-testid={`warn-no-steps-${seq.id}`}>
                          <AlertTriangle className="w-3 h-3" />
                          It has no steps yet. Add steps before you activate it.
                        </div>
                      )}
                      {seq.status === "active" && seq.canEdit !== false && <p className="mt-2 text-xs text-muted-foreground">Pause it before you edit or retire it.</p>}
                      {hasSmsSteps && seq.status !== "active" && (
                        <div className="flex items-center gap-1 mt-2 text-xs text-amber-700 dark:text-amber-300" data-testid={`warn-sms-paused-${seq.id}`}>
                          <AlertTriangle className="w-3 h-3" />
                          It has text messages. Those only go to contacts who gave written consent.
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {seq.canEdit === false ? <Badge variant="outline" data-testid={`badge-view-only-${seq.id}`}>View only</Badge> : <><RecordChangeActions kind="sequence" ids={[seq.id]}/>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${seq.name}`}
                        title={seq.status === "active" ? "Pause it before you edit it" : "Edit this sequence"}
                        className="max-md:h-11 max-md:w-11"
                        onClick={() => openEditDialog(seq)}
                        disabled={seq.status === "active"}
                        data-testid={`button-edit-${seq.id}`}
                      >
                        <Pencil className="w-4 h-4" />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={seq.status === "active" ? `Pause ${seq.name}` : `Activate ${seq.name}`}
                        onClick={() => handleToggleClick(seq)}
                        disabled={!!seq.retiredAt || toggleMutation.isPending || (seq.status !== "active" && seq.status !== "paused" && seq.status !== "draft")}
                        title={seq.status === "active" ? "Pause this sequence" : "Activate this sequence"}
                        className="max-md:h-11 max-md:w-11"
                        data-testid={`button-toggle-${seq.id}`}
                      >
                        {seq.status === "active" ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </Button></>}
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={isExpanded ? `Hide steps of ${seq.name}` : `Show steps of ${seq.name}`}
                        aria-expanded={isExpanded}
                        title={isExpanded ? "Hide steps" : "Show steps"}
                        className="max-md:h-11 max-md:w-11"
                        onClick={() => setExpandedId(isExpanded ? null : seq.id)}
                        data-testid={`button-expand-${seq.id}`}
                      >
                        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </Button>
                      {seq.canEdit !== false && <Button
                        size="icon"
                        variant="ghost"
                        aria-label={seq.retiredAt ? `Restore ${seq.name}` : `Retire ${seq.name}`}
                        title={seq.retiredAt ? "Restore this sequence, paused" : seq.status === "active" ? "Pause it before you retire it" : "Retire this sequence"}
                        className="max-md:h-11 max-md:w-11"
                        disabled={seq.retiredAt ? restoreMutation.isPending : deleteMutation.isPending || seq.status === "active"}
                        onClick={() => seq.retiredAt ? restoreMutation.mutate(seq.id) : setRetiringSeq(seq)}
                        data-testid={`button-delete-${seq.id}`}
                      >
                        {seq.retiredAt ? <RotateCcw className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                      </Button>}
                    </div>
                  </div>

                  <div className="mt-2">
                    <button
                      className="flex min-h-11 items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground md:min-h-8"
                    aria-expanded={expandedTierId === seq.id}
                      onClick={() => setExpandedTierId(expandedTierId === seq.id ? null : seq.id)}
                      data-testid={`button-tier-breakdown-${seq.id}`}
                    >
                      {expandedTierId === seq.id ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      Members by consent
                    </button>
                    {expandedTierId === seq.id && (
                      <TierBreakdown seqId={seq.id} eligibleTiers={seq.eligibleConsentTiers || []} />
                    )}
                  </div>

                  {isExpanded && (
                    <SequenceStepsView sequenceId={seq.id} enrollments={seqEnrollments} />
                  )}
                </CardContent>
              </Card>
            );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </>
      )}

      {canAccessOutreachHub && <WebsiteWarmRevisionsPanel canControl={user?.role === "admin"} sequences={sequences} />}

      <Dialog open={showCreate || isEditMode} onOpenChange={(open) => { if (!open) requestCloseDialog(); }}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto" data-testid="dialog-create-sequence">
          <DialogHeader>
            <DialogTitle>{isEditMode ? `Edit ${editingSeq?.name}` : "Create sequence"}</DialogTitle>
          </DialogHeader>
          {isEditMode && editLoadingSteps && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
              <span className="ml-2 text-sm text-muted-foreground">Loading steps…</span>
            </div>
          )}
          {isEditMode && !editLoadingSteps && editHydrationError && (
            <div role="alert" className="rounded-md border border-destructive p-4 text-sm" data-testid="sequence-hydration-error">
              <p className="font-medium">Existing steps could not be loaded.</p>
              <p className="text-muted-foreground">{editHydrationError} Saving is blocked so the sequence is not overwritten with an empty step list.</p>
              <Button className="mt-3" variant="outline" onClick={() => editingSeq && hydrateEditSteps(editingSeq)} data-testid="button-retry-hydration">Reload steps</Button>
            </div>
          )}
          {!isEditMode && !createMutation.isPending && createIntent && !partialCreate && (
            <div role="status" className="rounded-md border p-4 text-sm" data-testid="sequence-create-unconfirmed">
              A previous create of "{createIntent.fields.name}" was not confirmed. The name and trigger are locked. Create sequence tries the same one again, so you will not get two.
            </div>
          )}
          {!isEditMode && !createMutation.isPending && partialCreate && (
            <div role="status" className="rounded-md border p-4 text-sm" data-testid="sequence-partial-create">
              Sequence "{partialCreate.name}" was created paused, but some steps may not be saved.
              Create sequence saves only the missing steps. It will not make a second sequence.
              If a saved step is different from yours, nothing changes and you are told which one.
            </div>
          )}
          {(!isEditMode || (!editLoadingSteps && !editHydrationError)) && <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="seq-name">Sequence name</Label>
                <Input
                  id="seq-name"
                  value={form.name}
                  onChange={e => setForm({ ...form, name: e.target.value })}
                  disabled={!isEditMode && createFieldsLocked}
                  placeholder="e.g., New Lead Follow-up"
                  data-testid="input-seq-name"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="seq-trigger">Who gets added</Label>
                <Select value={form.triggerType} onValueChange={v => setForm({ ...form, triggerType: v })} disabled={!isEditMode && createFieldsLocked}>
                  <SelectTrigger id="seq-trigger" data-testid="select-seq-trigger">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {TRIGGER_TYPES.map(t => (
                      <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="seq-description">Description</Label>
              <Textarea
                id="seq-description"
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                disabled={!isEditMode && createFieldsLocked}
                placeholder="What this sequence is for"
                data-testid="input-seq-description"
              />
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-semibold">Steps</h3>
                <Button variant="outline" size="sm" onClick={addStep} data-testid="button-add-step">
                  <Plus className="w-4 h-4 mr-1" /> Add step
                </Button>
              </div>

              {steps.length === 0 && (
                <div className="border border-dashed rounded-md p-6 text-center text-muted-foreground">
                  <p className="text-sm">No steps yet. Add the first message or task.</p>
                </div>
              )}

              <div className="space-y-2">
                {steps.map((step, index) => (
                  <div key={index}>
                    {index > 0 && (
                      <div className="flex items-center justify-center py-1">
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <ArrowDown className="w-3 h-3" />
                          <span>Wait {plural(step.delayDays, "day")}{step.delayHours > 0 ? ` ${plural(step.delayHours, "hour")}` : ""}</span>
                        </div>
                      </div>
                    )}
                    <Card className="border-l-2 border-l-primary" data-testid={`step-card-${index}`}>
                      <CardContent className="pt-3 pb-3">
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex min-w-0 flex-1 items-center gap-2">
                            <Badge variant="outline" className="shrink-0 text-xs">Step {index + 1}</Badge>
                            <Select
                              value={step.actionType}
                              onValueChange={v => updateStep(index, { actionType: v, variantBEnabled: false })}
                            >
                              <SelectTrigger className="w-full min-w-0 sm:w-48" aria-label={`Step ${index + 1} type`} data-testid={`select-step-type-${index}`}>
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {STEP_TYPES.map(st => (
                                  <SelectItem key={st.value} value={st.value}>
                                    {st.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </div>
                          <Button
                            size="icon"
                            variant="ghost"
                            aria-label={step.id ? "Saved steps cannot be removed" : "Remove step"}
                            disabled={!!step.id}
                            title={step.id ? "Saved steps cannot be removed because their history is kept. Edit the step, or retire the sequence." : undefined}
                            onClick={() => removeStep(index)}
                            data-testid={`button-remove-step-${index}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>

                        {index > 0 && (
                          <div className="flex items-center gap-3 mb-3">
                            <div className="space-y-1 flex-1">
                              <Label htmlFor={`seq-days-${index}`} className="text-xs">Wait, days</Label>
                              <Input
                                id={`seq-days-${index}`}
                                type="number"
                                min={0}
                                value={step.delayDays}
                                onChange={e => updateStep(index, { delayDays: Number(e.target.value) })}
                                data-testid={`input-delay-days-${index}`}
                              />
                            </div>
                            <div className="space-y-1 flex-1">
                              <Label htmlFor={`seq-hours-${index}`} className="text-xs">Wait, hours</Label>
                              <Input
                                id={`seq-hours-${index}`}
                                type="number"
                                min={0}
                                value={step.delayHours}
                                onChange={e => updateStep(index, { delayHours: Number(e.target.value) })}
                                data-testid={`input-delay-hours-${index}`}
                              />
                            </div>
                          </div>
                        )}

                        {(step.actionType === "email" || step.actionType === "call_reminder") && (
                          <div className="space-y-2">
                            <div>
                              <Label className="text-xs text-muted-foreground mb-1 block" htmlFor={`seq-subject-${index}`}>{step.actionType === "email" ? "Subject line" : "What to call about"}</Label>
                              <Input
                                id={`seq-subject-${index}`}
                                placeholder={step.actionType === "email" ? "Subject line" : "Reason for the call"}
                                value={step.subject || ""}
                                onChange={e => updateStep(index, { subject: e.target.value })}
                                data-testid={`input-step-subject-${index}`}
                              />
                            </div>
                            {step.actionType === "email" && (
                              <div className="space-y-1">
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => setBodyPreviewTab(prev => ({ ...prev, [index]: "write" }))}
                                    className={`text-xs px-2 py-0.5 rounded border transition-colors ${(bodyPreviewTab[index] ?? "write") === "write" ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-transparent hover:border-border"}`}
                                    data-testid={`tab-write-${index}`}
                                  >
                                    Write
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setBodyPreviewTab(prev => ({ ...prev, [index]: "preview" }))}
                                    className={`text-xs px-2 py-0.5 rounded border transition-colors flex items-center gap-1 ${(bodyPreviewTab[index] ?? "write") === "preview" ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-transparent hover:border-border"}`}
                                    data-testid={`tab-preview-${index}`}
                                  >
                                    <Eye className="w-3 h-3" /> Preview
                                  </button>
                                </div>
                                {(bodyPreviewTab[index] ?? "write") === "write" ? (
                                  <Textarea
                                    aria-label={`Step ${index + 1} email message`}
                                    placeholder="Write the email. {{firstName}} and {{companyName}} fill in for you."
                                    value={step.body || ""}
                                    onChange={e => updateStep(index, { body: e.target.value })}
                                    className="min-h-[80px]"
                                    data-testid={`input-step-body-${index}`}
                                  />
                                ) : (
                                  <div className="rounded border p-2 bg-muted/20 min-h-[80px]">
                                    <EmailPreviewContent
                                      subject={step.subject}
                                      body={step.body || ""}
                                      contentType="html"
                                      showComplianceNotice={false}
                                    />
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        )}

                        {step.actionType === "sms" && (
                          <div className="space-y-2">
                            <Label className="text-xs text-muted-foreground block" htmlFor={`seq-sms-${index}`}>Text message</Label>
                            <div className="space-y-1">
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setBodyPreviewTab(prev => ({ ...prev, [index]: "write" }))}
                                  className={`text-xs px-2 py-0.5 rounded border transition-colors ${(bodyPreviewTab[index] ?? "write") === "write" ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-transparent hover:border-border"}`}
                                  data-testid={`tab-write-${index}`}
                                >
                                  Write
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setBodyPreviewTab(prev => ({ ...prev, [index]: "preview" }))}
                                  className={`text-xs px-2 py-0.5 rounded border transition-colors flex items-center gap-1 ${(bodyPreviewTab[index] ?? "write") === "preview" ? "bg-primary text-primary-foreground border-primary" : "bg-muted text-muted-foreground border-transparent hover:border-border"}`}
                                  data-testid={`tab-preview-${index}`}
                                >
                                  <Eye className="w-3 h-3" /> Preview
                                </button>
                              </div>
                              {(bodyPreviewTab[index] ?? "write") === "write" ? (
                                <Textarea
                                  id={`seq-sms-${index}`}
                                  placeholder="Write the text message. {{firstName}} fills in for you."
                                  value={step.body || ""}
                                  onChange={e => updateStep(index, { body: e.target.value })}
                                  className="min-h-[60px]"
                                  data-testid={`input-step-sms-${index}`}
                                />
                              ) : (
                                <div className="rounded border p-2 bg-muted/20 min-h-[60px]">
                                  <EmailPreviewContent
                                    body={step.body || ""}
                                    contentType="text"
                                    showComplianceNotice={false}
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {step.actionType === "task" && (
                          <Input
                            aria-label={`Step ${index + 1} task`}
                            placeholder="Task title"
                            value={step.subject || ""}
                            onChange={e => updateStep(index, { subject: e.target.value })}
                            data-testid={`input-step-task-${index}`}
                          />
                        )}

                        {step.actionType === "wait" && (
                          <p className="text-sm text-muted-foreground">
                            The sequence waits here before the next step.
                          </p>
                        )}

                        {supportsABTest(step.actionType) && <div className="mt-3 border-t pt-3 space-y-2">
                          <p className="text-sm font-medium">Subject line experiments</p>
                          <p className="text-xs text-muted-foreground">Tests of two subject lines are set up and read in Reports. You cannot change one from here.</p>
                          <DashboardLink className="inline-flex items-center min-h-11 underline text-sm" href="/dashboard/reporting?tab=outreach-analytics&outreachView=ab-testing">Open subject line tests in Reports</DashboardLink>
                          {step.variantBEnabled&&<details><summary className="min-h-11 cursor-pointer text-sm">Older second version (read only)</summary><p className="text-sm whitespace-pre-wrap break-words">{step.variantBSubject}</p><pre className="text-xs whitespace-pre-wrap break-words">{step.variantBBody}</pre></details>}
                        </div>}
                      </CardContent>
                    </Card>
                  </div>
                ))}
              </div>
            </div>

            {(!form.name || steps.length === 0) && <p className="text-sm text-muted-foreground" data-testid="text-sequence-save-hint">{!form.name ? (steps.length === 0 ? "Add a name and at least one step to save." : "Add a name to save.") : "Add at least one step to save."}</p>}
            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" onClick={requestCloseDialog} data-testid="button-cancel-create">
                Cancel
              </Button>
              {isEditMode ? (
                <Button
                  onClick={() => editMutation.mutate()}
                  disabled={!form.name || steps.length === 0 || editMutation.isPending || editLoadingSteps}
                  data-testid="button-save-sequence"
                >
                  {editMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Saving...</>
                  ) : (
                    <><Pencil className="w-4 h-4 mr-2" /> Save changes</>
                  )}
                </Button>
              ) : (
                <Button
                  onClick={() => createMutation.mutate()}
                  disabled={!form.name || steps.length === 0 || createMutation.isPending}
                  data-testid="button-save-sequence"
                >
                  {createMutation.isPending ? (
                    <><Loader2 className="w-4 h-4 animate-spin mr-2" /> Creating...</>
                  ) : (
                    <><Send className="w-4 h-4 mr-2" /> Create sequence</>
                  )}
                </Button>
              )}
            </div>
          </div>}
        </DialogContent>
      </Dialog>

      <Dialog open={enrollDialogSeqId !== null} onOpenChange={(open) => {
        if (!open) {
          setEnrollDialogSeqId(null);
          setEnrollTab("single");
          setBulkVertical("");
          setBulkPreview(null);
          setBulkConfirmText("");
        }
      }}>
        <DialogContent data-testid="dialog-enroll" className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Enroll Contact in Sequence</DialogTitle>
          </DialogHeader>
          <Tabs value={enrollTab} onValueChange={(v) => { setEnrollTab(v as "single" | "vertical"); setBulkVertical(""); setBulkPreview(null); setBulkConfirmText(""); }}>
            <TabsList className="flex-wrap h-auto gap-1 mb-4" data-testid="enroll-tab-list">
              <TabsTrigger value="single" data-testid="tab-single-contact">Single Contact</TabsTrigger>
              <TabsTrigger value="vertical" data-testid="tab-by-vertical">By Vertical</TabsTrigger>
            </TabsList>

            <TabsContent value="single">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Select Contact</Label>
                  <Select value={enrollContactId} onValueChange={setEnrollContactId}>
                    <SelectTrigger data-testid="select-enroll-contact">
                      <SelectValue placeholder="Choose a contact..." />
                    </SelectTrigger>
                    <SelectContent>
                      {(contacts || []).map((c: any) => (
                        <SelectItem key={c.id} value={String(c.id)}>
                          {c.firstName} {c.lastName} - {c.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Deal ID (optional)</Label>
                  <Input
                    value={enrollDealId}
                    onChange={e => setEnrollDealId(e.target.value)}
                    placeholder="Optional deal ID"
                    data-testid="input-enroll-deal"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setEnrollDialogSeqId(null)} data-testid="button-cancel-enroll">
                    Cancel
                  </Button>
                  <Button
                    onClick={() => enrollMutation.mutate()}
                    disabled={!enrollContactId || enrollMutation.isPending}
                    data-testid="button-confirm-enroll"
                  >
                    {enrollMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Users className="w-4 h-4 mr-2" />}
                    Enroll
                  </Button>
                </div>
              </div>
            </TabsContent>

            <TabsContent value="vertical">
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Select Vertical</Label>
                  <Select value={bulkVertical} onValueChange={(v) => { setBulkVertical(v); setBulkPreview(null); setBulkConfirmText(""); }} data-testid="select-bulk-vertical">
                    <SelectTrigger data-testid="trigger-bulk-vertical">
                      <SelectValue placeholder="Choose a vertical..." />
                    </SelectTrigger>
                    <SelectContent>
                      {verticalsIsPending && (
                        <SelectItem value="_loading" disabled>Loading verticals…</SelectItem>
                      )}
                      {!verticalsIsPending && verticalsIsError && (
                        <SelectItem value="_error" disabled>Could not load verticals — try again</SelectItem>
                      )}
                      {!verticalsIsPending && !verticalsIsError && verticalsList.length === 0 && (
                        <SelectItem value="_empty" disabled>No verticals yet</SelectItem>
                      )}
                      {!verticalsIsPending && !verticalsIsError && verticalsList.map((v) => (
                        <SelectItem key={v.vertical} value={v.vertical}>
                          {v.vertical}
                          <Badge variant="secondary" className="ml-2 text-xs">{v.count}</Badge>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* Enrichment guidance — shown only on successful empty result, never on error */}
                  {!verticalsIsPending && !verticalsIsError && verticalsList.length === 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      No contacts have been classified into verticals yet. Enrich your contacts first.{" "}
                      {canAccessOutreachHub ? (
                        <DashboardLink href="/dashboard/outreach-hub?tab=command" className="underline hover:text-foreground">
                          Open Outreach page
                        </DashboardLink>
                      ) : (
                        "Ask an admin to run enrichment from the Outreach page."
                      )}
                    </p>
                  )}
                </div>

                {bulkVertical && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleVerticalPreview}
                    disabled={bulkPreviewLoading}
                    data-testid="button-preview-vertical"
                  >
                    {bulkPreviewLoading ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Eye className="w-4 h-4 mr-2" />}
                    Preview Eligibility
                  </Button>
                )}

                {bulkPreview && (
                  <div className="border rounded-md p-3 space-y-2 text-sm bg-muted/30" data-testid="bulk-preview-results">
                    <div className="flex gap-4 flex-wrap">
                      <span>Total matching: <strong data-testid="preview-total">{bulkPreview.totalMatching}</strong></span>
                      <span className="text-green-700 dark:text-green-400">Eligible: <strong data-testid="preview-eligible">{bulkPreview.eligible}</strong></span>
                      <span className="text-amber-700 dark:text-amber-400">Already enrolled: <strong>{bulkPreview.alreadyEnrolled}</strong></span>
                      <span className="text-red-700 dark:text-red-400">Ineligible: <strong>{bulkPreview.notEligible}</strong></span>
                    </div>
                    {bulkPreview.previewContacts?.length > 0 && (
                      <div>
                        <p className="text-muted-foreground text-xs mb-1">First {bulkPreview.previewContacts.length} eligible contact(s):</p>
                        <ul className="space-y-0.5" data-testid="preview-contact-list">
                          {bulkPreview.previewContacts.map((c: any) => (
                            <li key={c.id} className="text-xs text-muted-foreground">
                              {c.firstName} {c.lastName} — {c.email}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {Object.keys(bulkPreview.skippedBreakdown ?? {}).length > 0 && (
                      <div>
                        <p className="text-xs text-muted-foreground mb-1">Skip reasons:</p>
                        <ul className="text-xs text-muted-foreground space-y-0.5">
                          {Object.entries(bulkPreview.skippedBreakdown).map(([reason, cnt]: [string, any]) => (
                            <li key={reason}>{reason}: {cnt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}

                {bulkPreview && bulkPreview.eligible >= 100 && (
                  <div className="space-y-1">
                    <Label className="text-sm">Type <strong>ENROLL</strong> to confirm ({bulkPreview.eligible} eligible contacts)</Label>
                    <Input
                      value={bulkConfirmText}
                      onChange={e => setBulkConfirmText(e.target.value)}
                      placeholder="ENROLL"
                      data-testid="input-bulk-confirm"
                    />
                  </div>
                )}

                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setEnrollDialogSeqId(null)} data-testid="button-cancel-bulk-enroll">
                    Cancel
                  </Button>
                  <Button
                    onClick={() => bulkEnrollMutation.mutate()}
                    disabled={
                      !bulkVertical ||
                      !bulkPreview ||
                      bulkPreview.eligible === 0 ||
                      bulkEnrollMutation.isPending ||
                      (bulkPreview.eligible >= 100 && bulkConfirmText !== "ENROLL")
                    }
                    data-testid="button-queue-vertical-enroll"
                  >
                    {bulkEnrollMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Users className="w-4 h-4 mr-2" />}
                    Queue Eligible Contacts
                  </Button>
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <ConfirmDialog open={retiringSeq !== null} title={`Retire ${retiringSeq?.name ?? "this sequence"}?`}
        description="It stops being used and nobody new can be added. Its history is kept, and you can restore it later. A restored sequence comes back paused."
        confirmLabel="Retire sequence" destructive busy={deleteMutation.isPending}
        onConfirm={() => retiringSeq && deleteMutation.mutate(retiringSeq.id)} onClose={() => setRetiringSeq(null)} testId="dialog-retire-sequence" />
      <ConfirmDialog open={confirmDiscard} title={isEditMode ? "Discard your changes?" : "Discard this new sequence?"}
        description="What you typed has not been saved." confirmLabel="Discard" cancelLabel="Keep editing" destructive
        onConfirm={closeDialog} onClose={() => setConfirmDiscard(false)} testId="dialog-discard-sequence" />

      <Dialog open={activatingSeq !== null} onOpenChange={(open) => { if (!open) { setActivatingSeq(null); setActivateChecks([false, false, false]); } }}>
        <DialogContent data-testid="dialog-activate-confirm">
          <DialogHeader>
            <DialogTitle>Activate {activatingSeq?.name}?</DialogTitle>
          </DialogHeader>
          <p className="text-sm" role="status" data-testid="text-activate-pause-state">{outreachOff ? "Outreach is paused, so nothing goes out after you activate it. Messages stay on hold until an administrator turns outreach back on." : "Outreach is on. Messages can go out as soon as contacts are added and pass the contact rules."}</p>
          <div className="space-y-4">
            <div className="space-y-2 text-sm rounded-md border p-3">
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground w-28 shrink-0">Type</span>
                <span data-testid="activate-family">
                  {activatingSeq?.sequenceFamily ? plainLabel(activatingSeq.sequenceFamily) : "Not recorded"}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground w-28 shrink-0">Consent needed</span>
                <div className="flex flex-wrap gap-1" data-testid="activate-consent-tiers">
                  {activatingSeq?.eligibleConsentTiers?.length > 0
                    ? activatingSeq.eligibleConsentTiers.map((tier: string) => (
                        <Badge key={tier} variant="outline" className="text-xs">
                          {consentTierLabel(tier)}
                        </Badge>
                      ))
                    : <span className="text-muted-foreground">Not recorded</span>
                  }
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground w-28 shrink-0">Channels</span>
                <div className="flex flex-wrap gap-1" data-testid="activate-channels">
                  {activatingSeq?.channelsAllowed?.length > 0
                    ? activatingSeq.channelsAllowed.map((ch: string) => (
                        <Badge key={ch} variant="secondary" className="text-xs">
                          {channelLabel(ch)}
                        </Badge>
                      ))
                    : <span className="text-muted-foreground">Not recorded</span>
                  }
                </div>
              </div>
              <div className="flex items-start gap-2">
                <span className="text-muted-foreground w-28 shrink-0">Steps</span>
                <span data-testid="activate-steps">
                  {activatingSeq?.totalSteps != null ? activatingSeq.totalSteps : "Not recorded"}
                </span>
              </div>
            </div>

            <div className="space-y-3" data-testid="activate-checklist">
              {isGovernedSequence(activatingSeq) && ACTIVATE_ACKS.map((label, i) => (
                <div key={i} className="flex items-start gap-2">
                  <Checkbox
                    id={`activate-ack-${i}`}
                    checked={activateChecks[i]}
                    onCheckedChange={(checked) =>
                      setActivateChecks((prev) => prev.map((v, j) => (j === i ? !!checked : v)))
                    }
                    data-testid={`checkbox-activate-ack-${i}`}
                  />
                  <Label htmlFor={`activate-ack-${i}`} className="text-sm leading-snug cursor-pointer">
                    {label}
                  </Label>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="outline"
                data-testid="button-cancel-activate"
                onClick={() => {
                  setActivatingSeq(null);
                  setActivateChecks([false, false, false]);
                }}
              >
                Cancel
              </Button>
              <Button
                disabled={(isGovernedSequence(activatingSeq) && !activateChecks.every(Boolean)) || toggleMutation.isPending}
                data-testid="button-confirm-activate"
                onClick={handleConfirmActivate}
              >
                {toggleMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin mr-2" />Activating…</> : "Activate sequence"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}

function TierBreakdown({ seqId, eligibleTiers }: { seqId: number; eligibleTiers: string[] }) {
  const { data, isLoading, isError, refetch } = useQuery<{ consentTier: string; count: number }[]>({
    queryKey: ["/api/sequences", seqId, "enrollments", "by-tier"],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/sequences/${seqId}/enrollments/by-tier`, undefined, undefined, signal);
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="mt-2 space-y-1.5" data-testid={`tier-breakdown-loading-${seqId}`}>
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-4 w-32" />
      </div>
    );
  }

  if (isError) {
    return (
      <div role="alert" className="mt-2 border rounded-md px-3 py-2 text-xs" data-testid={`tier-breakdown-error-${seqId}`}>
        The member list could not be loaded, so no count is shown.
        <Button size="sm" variant="outline" className="ml-2" onClick={() => refetch()}>Try again</Button>
      </div>
    );
  }

  const serverRows = data || [];
  const serverTiers = new Set(serverRows.map((r) => r.consentTier));
  const zeroRows = eligibleTiers
    .filter((t) => !serverTiers.has(t))
    .map((t) => ({ consentTier: t, count: 0 }));
  const allRows = [...serverRows, ...zeroRows];

  if (allRows.length === 0) {
    return (
      <p className="mt-2 text-xs text-muted-foreground" data-testid={`tier-breakdown-empty-${seqId}`}>
        No active members
      </p>
    );
  }

  return (
    <div className="mt-2 border rounded-md px-3 py-2 text-xs" data-testid={`tier-breakdown-${seqId}`}>
      <p className="text-muted-foreground mb-1.5 font-medium">Active members by consent</p>
      {allRows.map(({ consentTier, count }) => (
        <div
          key={consentTier}
          className={`flex justify-between py-0.5${count === 0 ? " text-muted-foreground" : ""}`}
          data-testid={`row-tier-${seqId}-${consentTier}`}
        >
          <span>{consentTierLabel(consentTier)}</span>
          <span>{count}</span>
        </div>
      ))}
    </div>
  );
}

function SequenceStepsView({ sequenceId, enrollments }: { sequenceId: number; enrollments: any[] }) {
  const { data: steps, isLoading, isError: stepsError, refetch: refetchSteps } = useQuery<any[]>({
    queryKey: ["/api/sequences", sequenceId, "steps"],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/sequences/${sequenceId}/steps`, undefined, undefined, signal);
      return res.json();
    },
  });

  const { data: contactsRes2 } = useQuery<{ data: any[]; total: number }>({
    queryKey: ["/api/contacts"],
  });
  const contacts = contactsRes2?.data;

  const contactMap = new Map((contacts || []).map((c: any) => [c.id, c]));

  const [previewStep, setPreviewStep] = useState<any | null>(null);

  if (isLoading) return <Skeleton className="h-20 mt-4" />;

  return (
    <div className="mt-4 space-y-4">
      {previewStep && (
        <EmailPreviewModal
          open={!!previewStep}
          onOpenChange={(open) => { if (!open) setPreviewStep(null); }}
          subject={previewStep.subject || ""}
          body={previewStep.body || ""}
          contentType={previewStep.actionType === "sms" ? "text" : "html"}
          asset={previewStep.actionType === "email" && previewStep.id ? { assetType: "sequence", assetId: sequenceId, stepId: previewStep.id } : undefined}
        />
      )}

      <div>
        <h4 className="text-sm font-semibold mb-2">Steps</h4>
        {stepsError ? (
          <div role="alert" className="text-sm" data-testid={`steps-error-${sequenceId}`}>
            The steps could not be loaded.
            <Button size="sm" variant="outline" className="ml-2" onClick={() => refetchSteps()}>Try again</Button>
          </div>
        ) : (!steps || steps.length === 0) ? (
          <p className="text-sm text-muted-foreground">No steps yet.</p>
        ) : (
          <div className="space-y-1">
            {steps.map((step: any, i: number) => {
              const StepIcon = stepIcon(step.actionType);
              const hasABTest = !!(step.abTestConfig && (step.variantBSubject || step.variantBBody));
              const abResults = step.abTestResults as any;
              const canPreview = true;
              return (
                <div key={step.id} className="space-y-1" data-testid={`view-step-${step.id}`}>
                  <div className="flex items-center gap-3 py-1.5">
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <Badge variant="outline" className="text-xs shrink-0">{i + 1}</Badge>
                      <StepIcon className="w-4 h-4 shrink-0 text-muted-foreground" />
                      <span className="text-sm font-medium">{stepLabel(step.actionType)}</span>
                      {step.subject && <span className="min-w-0 break-words text-xs text-muted-foreground">{step.subject}</span>}
                      {hasABTest && (
                        <Badge variant="outline" className="text-xs shrink-0 border-purple-400 text-purple-600 dark:text-purple-400">
                          <FlaskConical className="w-3 h-3 mr-1" /> Older subject test
                        </Badge>
                      )}
                      {step.actionType === "call_reminder" && (
                        <Badge variant="outline" className="text-xs shrink-0 border-amber-400 text-amber-600 dark:text-amber-400">
                          <AlertTriangle className="w-3 h-3 mr-1" /> Automatic calls are off
                        </Badge>
                      )}
                      {/* #902 — Per-step email sent count badge */}
                      {(() => {
                        const abRes = step.abTestResults as any;
                        const sentCount = step.sentCount != null
                          ? step.sentCount
                          : abRes
                          ? (abRes.variantASent || 0) + (abRes.variantBSent || 0)
                          : null;
                        if (!sentCount) return null;
                        return (
                          <Badge variant="secondary" className="text-xs shrink-0" data-testid={`badge-step-sent-${step.id}`}>
                            <Send className="w-3 h-3 mr-1" />{sentCount} sent
                          </Badge>
                        );
                      })()}
                    </div>
                    {(step.delayDays > 0 || step.delayHours > 0) && (
                      <Badge variant="secondary" className="text-xs shrink-0">
                        Wait {[step.delayDays > 0 && plural(step.delayDays, "day"), step.delayHours > 0 && plural(step.delayHours, "hour")].filter(Boolean).join(" ")}
                      </Badge>
                    )}
                    {hasABTest && abResults?.winnerSelected && (
                      <Badge variant="default" className="text-xs shrink-0 bg-green-600">
                        Winner: {abResults.winnerSelected}
                      </Badge>
                    )}
                    {canPreview && (
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label="Preview step content"
                        onClick={() => setPreviewStep(step)}
                        className="h-11 w-11 shrink-0 md:h-8 md:w-8"
                        data-testid={`button-preview-step-${step.id}`}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                    )}
                  </div>
                  {hasABTest && abResults && (
                    <div className="ml-8 grid grid-cols-2 gap-2 text-xs text-muted-foreground pb-1">
                      <div className="rounded border p-2">
                        <p className="font-semibold mb-0.5">First version</p>
                        <p>Sent: {countText(abResults.variantASent)}</p>
                        <p>Opens: {countText(abResults.aOpens)}</p>
                        <p>Replies: {countText(abResults.aReplies)}</p>
                      </div>
                      <div className="rounded border p-2">
                        <p className="font-semibold mb-0.5">Second version</p>
                        <p>Sent: {countText(abResults.variantBSent)}</p>
                        <p>Opens: {countText(abResults.bOpens)}</p>
                        <p>Replies: {countText(abResults.bReplies)}</p>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {enrollments.length > 0 && (
        <div>
          <h4 className="text-sm font-semibold mb-2">Members ({enrollments.length})</h4>
          <div className="space-y-1">
            {enrollments.slice(0, 10).map((e: any) => {
              const contact = contactMap.get(e.contactId);
              return (
                <div key={e.id} className="flex items-center justify-between py-1 text-sm" data-testid={`enrollment-${e.id}`}>
                  <div className="flex items-center gap-2 min-w-0">
                    {/* #546 — Link to contact profile from enrollment */}
                    <DashboardLink
                      href={`/dashboard/contacts/${e.contactId}`}
                      className="font-medium truncate hover:underline text-primary"
                      data-testid={`link-enrollment-contact-${e.id}`}
                      onClick={ev => { ev.stopPropagation(); }}
                    >
                      {contact ? `${contact.firstName} ${contact.lastName}` : "Open contact"}
                    </DashboardLink>
                    <Badge variant={e.status === "active" ? "default" : e.status === "completed" ? "secondary" : "outline"} className="text-xs">
                      {plainLabel(e.status)}
                    </Badge>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">
                    Step {e.currentStep ?? 0} of {steps?.length ?? "—"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
