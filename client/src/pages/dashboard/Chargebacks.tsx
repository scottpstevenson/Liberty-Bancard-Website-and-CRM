import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useState, useRef } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { useChargebackSubmission } from "@/hooks/use-chargeback-submission";
import { ChargebackCommandStatus } from "@/components/crm/ChargebackCommandStatus";
import { DealPicker } from "@/components/crm/DealPicker";
import { RecordPicker } from "@/components/communications/RecordPicker";
import { ChargebackMidSelect } from "@/components/crm/ChargebackMidSelect";
import type { Chargeback } from "@shared/schema";
import { CHARGEBACK_STATUSES, CHARGEBACK_CARD_BRANDS, CHARGEBACK_DEADLINE_DAYS } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { byChargebackUrgency, chargebackDue, chargebackSettled, MAX_CHARGEBACK_FILES } from "@shared/chargeback-due";
import { mayDiscard } from "@/lib/discard-changes";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, formatBusinessDateTime, formatMoney, plural } from "@shared/crm-format";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertTriangle, Plus, Clock, FileText, X, Loader2, Sparkles,
  ClipboardCopy, Download, Check, AlertCircle, HelpCircle, ChevronDown, ChevronUp,
  UploadCloud, Send,
} from "lucide-react";

const STATUS_CONFIG: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline"; className?: string }> = {
  New: { label: "New", variant: "secondary" },
  "Under Review": { label: "Under review", variant: "outline" },
  Responded: { label: "Responded", variant: "default" },
  Won: { label: "Won", variant: "default", className: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" },
  Lost: { label: "Lost", variant: "destructive" },
};

const REASON_CODE_OPTIONS = [
  "13.1 – Merchandise/Services Not Received",
  "13.2 – Canceled Recurring",
  "13.3 – Not as Described",
  "13.4 – Counterfeit / Fraud",
  "13.5 – Misrepresentation",
  "13.6 – Credit Not Processed",
  "13.7 – Canceled Merchandise / Services",
  "4853 – Cardholder Dispute",
  "4855 – Non-Receipt of Merchandise",
  "4831 – Transaction Amount Differs",
  "4834 – Duplicate Processing",
  "4863 – Cardholder Does Not Recognize",
  "4849 – Questionable Merchant Activity",
  "C08 – Goods / Services Not Received",
  "C14 – Paid by Other Means",
  "C28 – Canceled Recurring",
  "C31 – Goods / Services Not as Described",
  "Other",
];

const isOverdue = (cb: Chargeback) => chargebackDue(cb).state === "late";
const daysUntilDeadline = (cb: Chargeback) => chargebackDue(cb).days;

const formatCurrency = (amount: number) => formatMoney(amount);

/** Sale dates and deadlines are stored as whole days, so they are read as that day and never shifted by a time zone. */
const day = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatDay = (d: string | Date | null | undefined) => d ? day.format(new Date(d)) : "Not recorded";
const deadlineNote = (days: number | null) => days === null ? "" : days < 0 ? `${plural(-days, "day")} late` : days === 0 ? "due today" : `${plural(days, "day")} left`;
const reasonText = (code: string) => code.replace(/\s+–\s+/, ": ");
const messageOf = async (res: Response, fallback: string) => ((await res.json().catch(() => null))?.message as string | undefined) || fallback;

interface ChargebackFormState {
  contactId: string;
  dealId: string;
  transactionDate: string;
  amount: string;
  cardBrand: string;
  reasonCode: string;
  reasonDescription: string;
  notes: string;
}

const DEFAULT_FORM: ChargebackFormState = {
  contactId: "",
  dealId: "",
  transactionDate: "",
  amount: "",
  cardBrand: "Visa",
  reasonCode: "",
  reasonDescription: "",
  notes: "",
};

type ChecklistItem = { item: string; status: "included" | "missing" | "partial"; notes?: string };

type AiPacket = {
  rebuttalletter: string;
  evidenceChecklist: ChecklistItem[];
  winLikelihood: { estimate: string; rationale: string };
  reasonCodeContext: string;
  generatedAt: string;
  finalizedAt?: string;
  editedRebuttal?: string;
  merchantProfile?: {
    merchantName: string;
    address?: string;
    city?: string;
    state?: string;
    website?: string;
    vertical?: string;
    mid?: string;
  };
};

function WinLikelihoodBadge({ estimate }: { estimate: string }) {
  if (estimate === "High") return <Badge className="bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">Good chance of winning</Badge>;
  if (estimate === "Moderate") return <Badge className="bg-amber-100 text-amber-800 dark:bg-amber-900 dark:text-amber-200">Fair chance of winning</Badge>;
  if (estimate === "Low") return <Badge variant="destructive">Low chance of winning</Badge>;
  return <Badge variant="outline">{estimate}</Badge>;
}

function ChecklistStatusIcon({ status }: { status: string }) {
  if (status === "included") return <Check className="w-4 h-4 text-green-600 shrink-0" />;
  if (status === "partial") return <HelpCircle className="w-4 h-4 text-amber-500 shrink-0" />;
  return <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />;
}

interface CopilotPanelProps {
  chargeback: Chargeback;
  onClose: () => void;
  onDirtyChange: (dirty: boolean) => void;
  merchant?: string;
}

function CopilotPanel({ chargeback: cb, onClose, onDirtyChange, merchant }: CopilotPanelProps) {
  const { toast } = useToast();
  const [submissionMid,setSubmissionMid]=useState("");
  const {mutation:submission}=useChargebackSubmission(cb.id,cb.contactId);
  const existing = cb.aiEvidencePacket as AiPacket | null;
  const [packet, setPacket] = useState<AiPacket | null>(existing);
  const [editedRebuttal, setEditedRebuttal] = useState(existing?.editedRebuttal || existing?.rebuttalletter || "");
  const [editedChecklist, setEditedChecklist] = useState<ChecklistItem[]>(existing?.evidenceChecklist || []);
  const [copied, setCopied] = useState(false);
  const [checklistOpen, setChecklistOpen] = useState(true);

  const syncState = (p: AiPacket) => {
    setPacket(p);
    setEditedRebuttal(p.editedRebuttal || p.rebuttalletter || "");
    setEditedChecklist(p.evidenceChecklist || []);
  };

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", `/api/ai/chargeback-copilot/${cb.id}`, {});
      if (!res.ok) { const err = await res.json(); throw new Error(err.message || "Try again in a few minutes."); }
      return res.json();
    },
    onSuccess: (data) => {
      if (data?.error) {
        toast({ title: "Evidence packet not written", description: data.errorType === "credential" ? "The AI service is not set up. Ask an admin to check it." : data.errorType === "quota" ? "The AI service has reached its limit. Try again later." : "The AI service did not answer. Try again in a few minutes.", variant: "destructive" });
        return;
      }
      syncState(data.packet as AiPacket);
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      toast({ title: "Evidence packet written", description: "Check it and make your changes, then save it." });
    },
    onError: (err: any) => toast({ title: "Evidence packet not written", description: plainError(err), variant: "destructive" }),
  });

  const finalizeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("PATCH", `/api/ai/chargeback-copilot/${cb.id}/finalize`, {
        editedRebuttal,
        editedChecklist,
      });
      if (!res.ok) { const err = await res.json(); throw new Error(err.message || "Try again in a moment."); }
      return res.json();
    },
    onSuccess: (data) => {
      const p = data.chargeback?.aiEvidencePacket as AiPacket;
      if (p) syncState(p);
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      toast({ title: "Evidence packet saved", description: "It is ready to download." });
    },
    onError: (err: any) => toast({ title: "Evidence packet not saved", description: plainError(err), variant: "destructive" }),
  });

  const downloadPdfMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/chargebacks/${cb.id}/pdf`, { credentials: "include" });
      if (!res.ok) {
        throw new Error(await messageOf(res, "The PDF could not be made. Try again in a moment."));
      }
      return res.blob();
    },
    onSuccess: (blob) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chargeback-evidence-${cb.id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    },
    onError: (err: any) => toast({ title: "PDF not downloaded", description: plainError(err), variant: "destructive" }),
  });

  // #285 — Submit evidence packet to card brand
  const submitToCardBrandMutation = useMutation({
    mutationFn: async () => {
      return submission.mutateAsync({midId:Number(submissionMid)});
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      toast({ title: "Evidence queued", description: "It has not reached the processor yet." });
    },
      onError: (err: any) => toast({ title: "We could not confirm that this was queued", description: `${plainError(err)} Refresh the status below before you try again.`, variant: "destructive" }),
  });

  const dirty = !!packet && (editedRebuttal !== (packet.editedRebuttal || packet.rebuttalletter || "") || JSON.stringify(editedChecklist) !== JSON.stringify(packet.evidenceChecklist || []));
  useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty]);
  const close = () => { if (mayDiscard(dirty)) onClose(); };

  const updateChecklistItem = (i: number, changes: Partial<ChecklistItem>) => {
    setEditedChecklist(prev => prev.map((c, idx) => idx === i ? { ...c, ...changes } : c));
  };

  const handleCopy = async () => {
    if (!packet) return;
    const cl = editedChecklist.length ? editedChecklist : packet.evidenceChecklist;
    const text = [
      "CHARGEBACK EVIDENCE PACKET",
      "=".repeat(40),
      `Merchant: ${packet.merchantProfile?.merchantName || ""}`,
      `Reason Code: ${cb.reasonCode}`,
      `Card Brand: ${cb.cardBrand}`,
      `Amount: ${formatCurrency(cb.amount)}`,
      `Transaction Date: ${formatDay(cb.transactionDate)}`,
      "",
      "REBUTTAL LETTER",
      "=".repeat(40),
      editedRebuttal || packet.rebuttalletter,
      "",
      "EVIDENCE CHECKLIST",
      "=".repeat(40),
      ...cl.map(c => `[${c.status.toUpperCase()}] ${c.item}${c.notes ? ` — ${c.notes}` : ""}`),
      "",
      `WIN LIKELIHOOD: ${packet.winLikelihood.estimate}`,
      packet.winLikelihood.rationale,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: "Evidence packet copied" });
    } catch {
      toast({ title: "Not copied", description: "Download the PDF instead.", variant: "destructive" });
    }
  };

  const included = editedChecklist.filter(c => c.status === "included").length;
  const total = editedChecklist.length;

  return (
    <div className="flex flex-col h-full" data-testid="copilot-panel">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 pb-4 border-b shrink-0">
        <div>
          <DialogTitle className="text-lg font-semibold">Evidence packet</DialogTitle>
          <p className="text-sm text-muted-foreground mt-0.5">
            {(merchant || packet?.merchantProfile?.merchantName) && <span className="block font-medium text-foreground">{merchant || packet?.merchantProfile?.merchantName}</span>}
            {formatCurrency(cb.amount)}, {cb.cardBrand}, {reasonText(cb.reasonCode)}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Close evidence packet" onClick={close} data-testid="button-close-copilot">
          <X className="w-4 h-4" />
        </Button>
      </div>

      {!packet ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 py-10">
          <Sparkles className="w-12 h-12 text-muted-foreground" />
          <div className="text-center">
            <p className="font-semibold text-base">No evidence packet yet</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md">
              AI writes a first letter to the card company and a list of the proof you need. You check and change it before anything is sent.
            </p>
          </div>
          <Button
            onClick={() => generateMutation.mutate()}
            disabled={generateMutation.isPending}
            size="lg"
            data-testid="button-generate-packet"
          >
            {generateMutation.isPending ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Sparkles className="w-4 h-4 mr-2" />}
            {generateMutation.isPending ? "Writing…" : "Write evidence packet"}
          </Button>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 pb-4 pr-1">

            {/* LEFT COLUMN — context + checklist */}
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <WinLikelihoodBadge estimate={packet.winLikelihood.estimate} />
                <Badge variant="outline">{included} of {total} items ready</Badge>
                {packet.finalizedAt && <Badge className="bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200">Saved</Badge>}
                <span className="text-xs text-muted-foreground ml-auto">Written {formatBusinessDateTime(packet.generatedAt)}</span>
              </div>

              {packet.reasonCodeContext && (
                <div className="rounded-md bg-muted/60 px-4 py-3 text-sm border">
                  <p className="mb-1 font-medium">About this type of dispute</p>
                  <p>{packet.reasonCodeContext}</p>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-sm font-semibold">Why we think so</p>
                <p className="text-sm">{packet.winLikelihood.rationale}</p>
              </div>

              {/* Editable Evidence Checklist */}
              <div className="space-y-2">
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between text-left"
                  aria-expanded={checklistOpen}
                  onClick={() => setChecklistOpen(v => !v)}
                  data-testid="button-toggle-checklist"
                >
                  <span className="text-sm font-semibold">Proof to include ({included} of {total} ready)</span>
                  {checklistOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                </button>
                {checklistOpen && (
                  <div className="border rounded-md divide-y" data-testid="evidence-checklist">
                    {editedChecklist.map((c, i) => (
                      <div key={i} className="px-3 py-3 space-y-2" data-testid={`checklist-item-${i}`}>
                        <div className="flex items-center gap-2">
                          <ChecklistStatusIcon status={c.status} />
                          <span className="text-sm font-medium flex-1">{c.item}</span>
                          <Select
                            value={c.status}
                            onValueChange={(val) => updateChecklistItem(i, { status: val as ChecklistItem["status"] })}
                          >
                            <SelectTrigger
                              className="min-h-11 w-32 shrink-0"
                              aria-label={`${c.item}: status`}
                              data-testid={`select-checklist-status-${i}`}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="included">Ready</SelectItem>
                              <SelectItem value="partial">Partly ready</SelectItem>
                              <SelectItem value="missing">Missing</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <Input
                          value={c.notes || ""}
                          onChange={e => updateChecklistItem(i, { notes: e.target.value })}
                          placeholder="Add a note"
                          aria-label={`${c.item}: note`}
                          data-testid={`input-checklist-notes-${i}`}
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN — rebuttal letter */}
            <div className="space-y-2 flex flex-col">
              <Label htmlFor="rebuttal-letter">Letter to the card company</Label>
              <Textarea
                value={editedRebuttal}
                onChange={e => setEditedRebuttal(e.target.value)}
                id="rebuttal-letter"
                className="flex-1 min-h-[420px]"
                data-testid="textarea-rebuttal"
              />
            </div>
          </div>
        </div>
      )}

      {/* Action bar — always visible */}
      {packet && (
        <div className="flex flex-wrap items-end gap-2 pt-3 border-t shrink-0 [&_button]:min-h-11">
          <Button
            onClick={() => { if (mayDiscard(dirty)) generateMutation.mutate(); }}
            disabled={generateMutation.isPending}
            variant="outline"
            size="sm"
            data-testid="button-regenerate"
          >
            {generateMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Sparkles className="w-3 h-3 mr-1" />}
            Write again
          </Button>

          <Button
            onClick={() => finalizeMutation.mutate()}
            disabled={finalizeMutation.isPending}
            size="sm"
            data-testid="button-finalize"
          >
            {finalizeMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Check className="w-3 h-3 mr-1" />}
            Save packet
          </Button>

          <Button
            onClick={handleCopy}
            variant="outline"
            size="sm"
            data-testid="button-copy-packet"
          >
            {copied ? <Check className="w-3 h-3 mr-1 text-green-600" /> : <ClipboardCopy className="w-3 h-3 mr-1" />}
            Copy
          </Button>

          <Button
            onClick={() => downloadPdfMutation.mutate()}
            disabled={downloadPdfMutation.isPending}
            variant="outline"
            size="sm"
            data-testid="button-download-pdf"
          >
            {downloadPdfMutation.isPending ? <Loader2 className="w-3 h-3 mr-1 animate-spin" /> : <Download className="w-3 h-3 mr-1" />}
            Download PDF
          </Button>

          {/* #285 — Submit evidence to card brand */}
          {packet?.finalizedAt && <ChargebackMidSelect id={cb.id} value={submissionMid} onChange={setSubmissionMid} disabled={submission.isPending || submission.isSuccess}/>}
          {packet?.finalizedAt && (
            <Button
              onClick={() => submitToCardBrandMutation.mutate()}
              disabled={submitToCardBrandMutation.isPending || submission.isSuccess || !submissionMid.trim() || cb.status.toLowerCase() === "responded"}
              variant={cb.status.toLowerCase() === "responded" ? "outline" : "default"}
              size="sm"
              data-testid="button-submit-to-card-brand"
              className={cb.status.toLowerCase() === "responded" ? "border-green-300 text-green-700" : ""}
            >
              {submitToCardBrandMutation.isPending
                ? <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                : cb.status.toLowerCase() === "responded"
                  ? <Check className="w-3 h-3 mr-1 text-green-600" />
                  : <Send className="w-3 h-3 mr-1" />}
              {submission.isSuccess ? "Accepted and queued" : cb.status.toLowerCase() === "responded" ? "Response recorded" : "Send to the processor"}
            </Button>
          )}
        </div>
      )}
      <ChargebackCommandStatus id={cb.id}/>
    </div>
  );
}

interface DetailPanelProps {
  chargeback: Chargeback;
  onClose: () => void;
  /** The saved row, so the panel stays open and shows what was stored. */
  onUpdated: (saved: Chargeback) => void;
  onOpenCopilot: () => void;
  merchant?: string;
  onDirtyChange: (dirty: boolean) => void;
}

function ChargebackDetailPanel({ chargeback: cb, onClose, onUpdated, onOpenCopilot, merchant, onDirtyChange }: DetailPanelProps) {
  const { toast } = useToast();
  const [notes, setNotes] = useState(cb.notes || "");
  const notesChanged = notes !== (cb.notes || "");
  useEffect(() => { onDirtyChange(notesChanged); return () => onDirtyChange(false); }, [notesChanged]);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const updateMutation = useMutation({
    mutationFn: async (body: Record<string, any>) => {
      const res = await apiRequest("PATCH", `/api/chargebacks/${cb.id}`, body);
      return res.json();
    },
    onSuccess: (saved: Chargeback) => {
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks/stats"] });
      toast({ title: "Chargeback saved" });
      onUpdated(saved);
    },
    onError: (err: Error) => toast({ title: "Chargeback not saved", description: plainError(err), variant: "destructive" }),
  });

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const evidenceFiles = (cb.evidenceFiles as any[]) || [];
    if (evidenceFiles.length >= MAX_EVIDENCE_FILES) {
      toast({ title: `You can add up to ${MAX_EVIDENCE_FILES} files`, variant: "destructive" });
      return;
    }

    const file = files[0];
    if (file.size > MAX_EVIDENCE_BYTES) {
      toast({ title: "This file is too large", description: "Choose a file of 10 MB or less.", variant: "destructive" });
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const formData = new FormData();
    formData.append("file", file);

    setUploading(true);
    try {
      const csrfToken = getCsrfToken();
      const res = await fetch(`/api/chargebacks/${cb.id}/evidence/upload`, {
        method: "POST",
        headers: csrfToken ? { "x-csrf-token": csrfToken } : {},
        credentials: "include",
        body: formData,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.message || "Try again in a moment.");
      }
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      toast({ title: "File uploaded" });
      onUpdated(await res.json());
    } catch (err: any) {
      toast({ title: "File not uploaded", description: plainError(err), variant: "destructive" });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  const overdue = isOverdue(cb);
  const days = daysUntilDeadline(cb);
  const statusConfig = STATUS_CONFIG[cb.status] || STATUS_CONFIG["New"];
  const evidenceFiles = (cb.evidenceFiles as any[]) || [];
  const aiPacket = cb.aiEvidencePacket as AiPacket | null;

  return (
    <div className="flex flex-col gap-6" data-testid="chargeback-detail-panel">
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <Badge className={statusConfig.className} variant={statusConfig.variant} data-testid="badge-detail-status">
              {statusConfig.label}
            </Badge>
            {overdue && (
              <Badge variant="destructive" data-testid="badge-detail-overdue">
                <AlertTriangle className="w-3 h-3 mr-1" /> Late
              </Badge>
            )}
            <Badge variant="outline" data-testid="badge-detail-brand">{cb.cardBrand}</Badge>
          </div>
          <DialogTitle className="mt-2 text-xl font-semibold"><span data-testid="text-detail-amount">{formatCurrency(cb.amount)}</span>{merchant ? `, ${merchant}` : ""}</DialogTitle>
          <p className="text-sm text-muted-foreground" data-testid="text-detail-reason-code">{reasonText(cb.reasonCode)}</p>
        </div>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Close chargeback" onClick={onClose} data-testid="button-close-detail">
          <X className="w-4 h-4" />
        </Button>
      </div>

      <Button
        onClick={onOpenCopilot}
        className="min-h-11 w-full"
        variant={aiPacket ? "outline" : "default"}
        data-testid="button-open-copilot"
      >
        <Sparkles className="w-4 h-4 mr-2" />
        {aiPacket ? "Open evidence packet" : "Write evidence packet"}
        {aiPacket && (
          <Badge variant="secondary" className="ml-2 text-xs">
            {(aiPacket as any).finalizedAt ? "Saved" : "Draft"}
          </Badge>
        )}
      </Button>

      {/* #1445 — Download PDF Evidence Packet (available once AI packet is finalized) */}
      {aiPacket && (aiPacket as any).finalizedAt && (
        <Button asChild variant="outline" className="min-h-11 w-full">
          <a href={`/api/chargebacks/${cb.id}/pdf`} target="_blank" rel="noopener noreferrer" data-testid="link-download-pdf">
            <Download className="w-4 h-4 mr-2" />
            Download evidence PDF
          </a>
        </Button>
      )}

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <span className="text-muted-foreground block">Date of sale</span>
          <span className="font-medium" data-testid="text-detail-tx-date">{formatDay(cb.transactionDate)}</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Answer by</span>
          <span className={`font-medium ${overdue ? "text-red-600 dark:text-red-400" : days !== null && days <= 7 ? "text-amber-600 dark:text-amber-400" : ""}`} data-testid="text-detail-deadline">
            {cb.responseDeadline ? (
              <>
                {formatDay(cb.responseDeadline)}
                {days !== null && (
                  <span className="ml-1 text-xs">({deadlineNote(days)})</span>
                )}
              </>
            ) : "Not recorded"}
          </span>
        </div>
        <div>
          <span className="text-muted-foreground block">Card</span>
          <span className="font-medium" data-testid="text-detail-card-brand">{cb.cardBrand}</span>
        </div>
        <div>
          <span className="text-muted-foreground block">Added</span>
          <span className="font-medium" data-testid="text-detail-created">{formatBusinessDate(cb.createdAt)}</span>
        </div>
        {cb.respondedAt && (
          <div>
            <span className="text-muted-foreground block">Answered</span>
            <span className="font-medium" data-testid="text-detail-responded">{formatBusinessDate(cb.respondedAt)}</span>
          </div>
        )}
        {cb.outcome && (
          <div>
            <span className="text-muted-foreground block">Outcome</span>
            <span className="font-medium" data-testid="text-detail-outcome">{cb.outcome}</span>
          </div>
        )}
      </div>

      {cb.reasonDescription && (
        <div>
          <p className="text-sm text-muted-foreground mb-1">More about the reason</p>
          <p className="text-sm" data-testid="text-detail-reason-desc">{cb.reasonDescription}</p>
        </div>
      )}

      <div className="border-t pt-4">
        <p className="text-sm font-medium mb-2" id="cb-status-label">Status</p>
        <div className="flex flex-wrap gap-2" role="group" aria-labelledby="cb-status-label">
          {CHARGEBACK_STATUSES.map(s => (
            <Button
              key={s}
              className="min-h-11"
              aria-pressed={cb.status === s}
              variant={cb.status === s ? "default" : "outline"}
              onClick={() => {
                const body: Record<string, any> = { status: s };
                if (s === "Won" || s === "Lost") body.outcome = s;
                else if (cb.outcome) body.outcome = null; // a reopened dispute has no result any more
                if (s === "Responded") body.respondedAt = new Date().toISOString();
                updateMutation.mutate(body);
              }}
              disabled={updateMutation.isPending}
              data-testid={`button-status-${s.toLowerCase().replace(/\s+/g, "-")}`}
            >
              {STATUS_CONFIG[s]?.label ?? s}
            </Button>
          ))}
        </div>
      </div>

      <div className="border-t pt-4">
        <Label htmlFor="cb-notes" className="mb-2 block">Notes</Label>
        <Textarea
          id="cb-notes"
          value={notes}
          onChange={e => setNotes(e.target.value)}
          rows={3}
          data-testid="textarea-notes"
        />
        <Button
          variant="outline"
          className="mt-2 min-h-11"
          onClick={() => updateMutation.mutate({ notes })}
          disabled={updateMutation.isPending || !notesChanged}
          data-testid="button-save-notes"
        >
          Save notes
        </Button>
      </div>

      <div className="border-t pt-4">
        <div className="flex items-center justify-between mb-2">
          <p className="text-sm font-medium">Files ({evidenceFiles.length} of {MAX_EVIDENCE_FILES})</p>
          {evidenceFiles.length > 0 && (
            <span className="text-xs text-muted-foreground">PDF, JPG, PNG or CSV, 10 MB or less</span>
          )}
        </div>

        {evidenceFiles.length > 0 && (
          <div className="space-y-2 mb-3">
            {evidenceFiles.map((f: any, i: number) => {
              const downloadUrl = f.storageKey
                ? `/api/chargebacks/${cb.id}/evidence/download?key=${encodeURIComponent(f.storageKey)}`
                : f.url;
              return (
                <div key={i} className="flex items-center gap-2 text-sm bg-muted/40 rounded px-2 py-1.5" data-testid={`evidence-file-${i}`}>
                  <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
                  <a
                    href={downloadUrl}
                    target={f.storageKey ? undefined : "_blank"}
                    download={f.storageKey ? f.name : undefined}
                    rel="noopener noreferrer"
                    className="text-primary hover:underline truncate flex-1"
                  >
                    {f.name}
                  </a>
                  {f.from === "merchant" && <Badge variant="outline" className="shrink-0">From the merchant</Badge>}
                  {f.fileSize && (
                    <span className="text-xs text-muted-foreground shrink-0">
                      {f.fileSize < 1024 * 1024
                        ? `${Math.round(f.fileSize / 1024)} KB`
                        : `${(f.fileSize / (1024 * 1024)).toFixed(1)} MB`}
                    </span>
                  )}
                  <span className="text-xs text-muted-foreground shrink-0">{formatBusinessDate(f.uploadedAt)}</span>
                  {f.storageKey && (
                    <a
                      href={downloadUrl}
                      download={f.name}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground"
                      aria-label={`Download ${f.name}`}
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {evidenceFiles.length < MAX_EVIDENCE_FILES ? (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept={EVIDENCE_ACCEPT}
              className="hidden"
              data-testid="input-evidence-file"
              onChange={handleFileUpload}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              data-testid="button-attach-evidence"
              className="w-full flex flex-col items-center gap-1.5 rounded-md border-2 border-dashed border-muted-foreground/30 hover:border-primary/50 hover:bg-muted/30 transition-colors px-4 py-4 text-sm text-muted-foreground disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {uploading ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Uploading…</span>
                </>
              ) : (
                <>
                  <UploadCloud className="w-5 h-5" />
                  <span className="font-medium text-primary">Add a file</span>
                  <span className="text-xs">PDF, JPG, PNG or CSV, 10 MB or less</span>
                </>
              )}
            </button>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground text-center py-2">
            This chargeback has the most files it can hold ({MAX_EVIDENCE_FILES}).
          </p>
        )}
      </div>
    </div>
  );
}

export default function Chargebacks() {
  const { toast } = useToast();
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [brandFilter, setBrandFilter] = useState<string>("all");
  const [overdueFilter, setOverdueFilter] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedCb, setSelectedCb] = useState<Chargeback | null>(null);
  const [copilotCb, setCopilotCb] = useState<Chargeback | null>(null);
  const [form, setForm] = useState<ChargebackFormState>(DEFAULT_FORM);
  const [downloadingPdfId, setDownloadingPdfId] = useState<number | null>(null);

  async function downloadRowPdf(e: React.MouseEvent, cbId: number) {
    e.stopPropagation();
    if (downloadingPdfId !== null) return;
    setDownloadingPdfId(cbId);
    try {
      const res = await fetch(`/api/chargebacks/${cbId}/pdf`, { credentials: "include" });
      if (!res.ok) {
        throw new Error(await messageOf(res, "The PDF could not be made. Try again in a moment."));
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chargeback-evidence-${cbId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      toast({ title: "PDF not downloaded", description: plainError(err), variant: "destructive" });
    } finally {
      setDownloadingPdfId(null);
    }
  }

  const queryParams = new URLSearchParams();
  if (statusFilter !== "all") queryParams.set("status", statusFilter);
  if (brandFilter !== "all") queryParams.set("cardBrand", brandFilter);
  if (overdueFilter) queryParams.set("overdueOnly", "true");

  const { data: chargebackList = [], isLoading, isError, refetch } = useQuery<Chargeback[]>({
    queryKey: ["/api/chargebacks", statusFilter, brandFilter, overdueFilter],
    queryFn: async () => {
      const res = await fetch(`/api/chargebacks?${queryParams}`, { credentials: "include" });
      if (!res.ok) throw new Error("Chargebacks could not be loaded");
      return res.json();
    },
  });

  const { data: stats } = useQuery<{
    total: number; open: number; overdue: number; won: number; lost: number; thisMonthWinRate: number | null; thisMonthWinRateBasis?: { numerator: number; denominator: number; available: boolean }; totalAtRiskAmount: number;
  }>({
    queryKey: ["/api/chargebacks/stats"],
  });

  // Names come from the contact read, so a person only sees the merchants they are allowed to open.
  const contactIds = [...new Set(chargebackList.flatMap(cb => cb.contactId ? [cb.contactId] : []))].sort((a, b) => a - b);
  const { data: merchantNames = {} } = useQuery<Record<number, string>>({
    queryKey: ["/api/contacts", "chargeback-merchants", contactIds],
    enabled: contactIds.length > 0,
    queryFn: async ({ signal }) => {
      const names: Record<number, string> = {};
      const waiting = [...contactIds];
      await Promise.all(Array.from({ length: Math.min(4, waiting.length) }, async () => {
        for (let id = waiting.shift(); id; id = waiting.shift()) {
          const contact = await fetch(`/api/contacts/${id}`, { credentials: "include", signal }).then(res => res.ok ? res.json() : null).catch(() => null);
          const name = contact?.companyName || [contact?.firstName, contact?.lastName].filter(Boolean).join(" ");
          if (name) names[id] = name;
        }
      }));
      return names;
    },
  });

  // Asked before a dialog with typed text is closed.
  const [panelDirty, setPanelDirty] = useState(false);
  const formDirty = Object.keys(DEFAULT_FORM).some(key => form[key as keyof ChargebackFormState] !== DEFAULT_FORM[key as keyof ChargebackFormState]);
  const closeCreate = () => { if (mayDiscard(formDirty)) { setShowCreate(false); setForm(DEFAULT_FORM); } };
  const amountBad = form.amount !== "" && !(Number(form.amount) > 0);

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/chargebacks", {
        contactId: form.contactId ? Number(form.contactId) : undefined,
        dealId: form.dealId ? Number(form.dealId) : undefined,
        transactionDate: form.transactionDate,
        amount: parseFloat(form.amount),
        cardBrand: form.cardBrand,
        reasonCode: form.reasonCode,
        reasonDescription: form.reasonDescription || undefined,
        notes: form.notes || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/chargebacks/stats"] });
      toast({ title: "Chargeback added" });
      setShowCreate(false);
      setForm(DEFAULT_FORM);
    },
    onError: (err: any) => {
      toast({ title: "Chargeback not added", description: plainError(err), variant: "destructive" });
    },
  });

  const deadlineDays = CHARGEBACK_DEADLINE_DAYS[form.cardBrand] ?? 30;

  return (
    <div className="space-y-4" data-testid="page-chargebacks">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageTitle className="text-2xl font-bold" data-testid="text-page-title">Chargebacks</PageTitle>
        <Button className="min-h-11" onClick={() => setShowCreate(true)} data-testid="button-log-chargeback">
          <Plus className="w-4 h-4 mr-2" /> Add chargeback
        </Button>
      </div>

      <MerchantStatLine label="Chargeback totals" items={[
        { label: "open", value: stats?.open ?? "—", testId: "text-stat-open", itemTestId: "card-stat-open" },
        { label: "late", value: stats?.overdue ?? "—", testId: "text-stat-overdue", itemTestId: "card-stat-overdue", tone: stats?.overdue ? "danger" : undefined, selected: overdueFilter, onSelect: () => setOverdueFilter(v => !v) },
        { label: "in open disputes", value: stats ? formatCurrency(stats.totalAtRiskAmount) : "—", testId: "text-stat-at-risk", itemTestId: "card-stat-at-risk" },
        { label: stats?.thisMonthWinRateBasis?.denominator ? `won this month (${stats.thisMonthWinRateBasis.numerator} of ${stats.thisMonthWinRateBasis.denominator})` : "decided this month", value: stats?.thisMonthWinRate == null ? stats ? "None" : "—" : `${stats.thisMonthWinRate}%`, testId: "text-stat-winrate", itemTestId: "card-stat-winrate" },
      ]} />

      <div className="flex flex-wrap items-center gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-44 sm:flex-none" aria-label="Status" data-testid="select-status-filter">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            {CHARGEBACK_STATUSES.map(s => (
              <SelectItem key={s} value={s}>{STATUS_CONFIG[s]?.label ?? s}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={brandFilter} onValueChange={setBrandFilter}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-40 sm:flex-none" aria-label="Card" data-testid="select-brand-filter">
            <SelectValue placeholder="All cards" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All cards</SelectItem>
            {CHARGEBACK_CARD_BRANDS.map(b => (
              <SelectItem key={b} value={b}>{b}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Button
          variant={overdueFilter ? "default" : "outline"}
          className="min-h-11"
          aria-pressed={overdueFilter}
          onClick={() => setOverdueFilter(v => !v)}
          data-testid="button-filter-overdue"
        >
          <Clock className="w-4 h-4 mr-1" /> Late only
        </Button>

        {(statusFilter !== "all" || brandFilter !== "all" || overdueFilter) && (
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => { setStatusFilter("all"); setBrandFilter("all"); setOverdueFilter(false); }}
            data-testid="button-clear-filters"
          >
            Clear filters
          </Button>
        )}
      </div>

      <section aria-label="Chargebacks" data-testid="card-chargeback-list">
        {isError ? <CrmDataState state="unavailable" message="Chargebacks could not be loaded." onRetry={() => void refetch()} />
          : isLoading ? <div className="space-y-2" data-testid="chargebacks-loading">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-24" />)}</div>
          : chargebackList.length === 0 ? (
            <div className="rounded-lg border bg-card px-4 py-10 text-center" data-testid="text-no-chargebacks">
              <p className="font-medium">No chargebacks found</p>
              <p className="mt-1 text-sm text-muted-foreground">{statusFilter !== "all" || brandFilter !== "all" || overdueFilter ? "Change or clear the filters to see more." : "When a merchant tells you about one, use Add chargeback so the deadline is tracked."}</p>
            </div>
          ) : (
            <ul className="divide-y rounded-lg border bg-card">
              {byChargebackUrgency(chargebackList).map(cb => {
                const overdue = isOverdue(cb);
                const days = daysUntilDeadline(cb);
                const statusConf = STATUS_CONFIG[cb.status] || STATUS_CONFIG["New"];
                const aiPacket = cb.aiEvidencePacket as AiPacket | null;
                const open = !chargebackSettled(cb.status);
                const merchant = cb.contactId ? merchantNames[cb.contactId] : undefined;
                return (
                  <li key={cb.id} className="flex flex-col gap-1 px-4 py-3 md:flex-row md:items-center md:gap-4" data-testid={`row-chargeback-${cb.id}`}>
                    <button type="button" className="min-w-0 flex-1 space-y-0.5 rounded-sm text-left hover:underline" onClick={() => setSelectedCb(cb)} aria-label={`Open the ${formatCurrency(cb.amount)} chargeback${merchant ? ` for ${merchant}` : ""}`}>
                      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="num font-semibold" data-testid={`text-cb-amount-${cb.id}`}>{formatCurrency(cb.amount)}</span>
                        <span className="min-w-0 break-words font-medium" data-testid={`text-cb-merchant-${cb.id}`}>{merchant ?? (cb.contactId ? "" : "No merchant linked")}</span>
                        <Badge className={statusConf.className} variant={statusConf.variant} data-testid={`badge-cb-status-${cb.id}`}>{statusConf.label}</Badge>
                        {overdue && <Badge variant="destructive" data-testid={`badge-cb-overdue-${cb.id}`}>Late</Badge>}
                        {days === 0 && <Badge variant="destructive" data-testid={`badge-cb-today-${cb.id}`}>Due today</Badge>}
                        {aiPacket && <Badge variant="outline" data-testid={`badge-cb-ai-${cb.id}`}>{aiPacket.finalizedAt ? "Packet saved" : "Packet draft"}</Badge>}
                      </span>
                      <span className="block text-sm text-muted-foreground"><span data-testid={`badge-cb-brand-${cb.id}`}>{cb.cardBrand}</span>, <span data-testid={`text-cb-reason-${cb.id}`}>{reasonText(cb.reasonCode)}</span></span>
                      <span className="block text-sm text-muted-foreground">
                        Sale {formatDay(cb.transactionDate)}
                        {cb.responseDeadline && <span className={open && overdue ? "font-medium text-[hsl(var(--crm-danger-text))]" : open && days !== null && days <= 7 ? "font-medium text-foreground" : ""}>. Answer by {formatDay(cb.responseDeadline)}{open ? ` (${deadlineNote(days)})` : ""}</span>}
                      </span>
                    </button>
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variant="outline"
                        className="min-h-11 md:min-h-9"
                        onClick={() => setCopilotCb(cb)}
                        data-testid={`button-copilot-${cb.id}`}
                      >
                        {aiPacket ? "Open packet" : "Write packet"}
                      </Button>
                      {aiPacket && <Button
                        variant="ghost"
                        className="min-h-11 md:min-h-9"
                        onClick={e => void downloadRowPdf(e, cb.id)}
                        disabled={downloadingPdfId === cb.id}
                        aria-label={`Download the evidence PDF${merchant ? ` for ${merchant}` : ""}`}
                        data-testid={`button-pdf-${cb.id}`}
                      >
                        {downloadingPdfId === cb.id ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Download className="w-4 h-4 mr-1" />}
                        PDF
                      </Button>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
      </section>

      <Dialog open={showCreate} onOpenChange={open => { if (!open) closeCreate(); }}>
        <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col gap-0 p-0" data-testid="dialog-create-chargeback">
          <DialogHeader className="border-b p-4 pr-12">
            <DialogTitle>Add chargeback</DialogTitle>
          </DialogHeader>
          <div className="flex-1 space-y-4 overflow-y-auto p-4">
            <RecordPicker kind="contact" label="Merchant (optional)" placeholder="Choose a merchant" testId="input-contact-id" value={form.contactId ? Number(form.contactId) : undefined} onSelect={choice => setForm(p => ({ ...p, contactId: choice ? String(choice.id) : "" }))} />
            <DealPicker label="Deal (optional)" testId="input-deal-id" value={form.dealId ? Number(form.dealId) : null} onChange={id => setForm(p => ({ ...p, dealId: id ? String(id) : "" }))} />

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="cb-date">Date of sale</Label>
                <Input
                  id="cb-date"
                  type="date"
                  max={new Date().toLocaleDateString("en-CA")}
                  value={form.transactionDate}
                  onChange={e => setForm(p => ({ ...p, transactionDate: e.target.value }))}
                  data-testid="input-transaction-date"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cb-amount">Amount ($)</Label>
                <Input
                  id="cb-amount"
                  type="number"
                  inputMode="decimal"
                  min="0.01"
                  step="0.01"
                  aria-invalid={amountBad}
                  value={form.amount}
                  onChange={e => setForm(p => ({ ...p, amount: e.target.value }))}
                  data-testid="input-amount"
                />
                {amountBad && <p className="text-sm text-destructive" role="alert">Enter an amount above 0.</p>}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cb-brand">Card</Label>
              <Select value={form.cardBrand} onValueChange={v => setForm(p => ({ ...p, cardBrand: v }))}>
                <SelectTrigger id="cb-brand" data-testid="select-card-brand">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHARGEBACK_CARD_BRANDS.map(b => (
                    <SelectItem key={b} value={b}>{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-sm text-muted-foreground">The answer is due {deadlineDays} days after the sale for {form.cardBrand}. The deadline is set for you.</p>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cb-reason">Reason</Label>
              <Select value={form.reasonCode} onValueChange={v => setForm(p => ({ ...p, reasonCode: v }))}>
                <SelectTrigger id="cb-reason" data-testid="select-reason-code">
                  <SelectValue placeholder="Choose the reason on the notice" />
                </SelectTrigger>
                <SelectContent>
                  {REASON_CODE_OPTIONS.map(r => (
                    <SelectItem key={r} value={r}>{reasonText(r)}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cb-reason-more">More about the reason (optional)</Label>
              <Input
                id="cb-reason-more"
                maxLength={500}
                value={form.reasonDescription}
                onChange={e => setForm(p => ({ ...p, reasonDescription: e.target.value }))}
                data-testid="input-reason-description"
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="cb-form-notes">Notes (optional)</Label>
              <Textarea
                id="cb-form-notes"
                maxLength={5000}
                value={form.notes}
                onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                rows={3}
                data-testid="textarea-form-notes"
              />
            </div>

          </div>
            <div className="flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:min-h-11">
              <Button variant="outline" onClick={closeCreate} data-testid="button-cancel-create">
                Cancel
              </Button>
              <Button
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending || !form.transactionDate || !form.amount || amountBad || !form.reasonCode}
                data-testid="button-submit-create"
              >
                {createMutation.isPending && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}
                Add chargeback
              </Button>
            </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!selectedCb && !copilotCb} onOpenChange={open => { if (!open && mayDiscard(panelDirty)) setSelectedCb(null); }}>
        <DialogContent className="max-h-[90dvh] max-w-xl overflow-y-auto [&>.crm-dialog-close]:hidden" aria-describedby={undefined} data-testid="dialog-chargeback-detail">
          {selectedCb && (
            <ChargebackDetailPanel
              chargeback={selectedCb}
              merchant={selectedCb.contactId ? merchantNames[selectedCb.contactId] : undefined}
              onDirtyChange={setPanelDirty}
              onClose={() => { if (mayDiscard(panelDirty)) setSelectedCb(null); }}
              onUpdated={setSelectedCb}
              onOpenCopilot={() => {
                if (!mayDiscard(panelDirty)) return;
                setCopilotCb(selectedCb);
                setSelectedCb(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!copilotCb} onOpenChange={open => { if (!open && mayDiscard(panelDirty)) setCopilotCb(null); }}>
        <DialogContent size="workspace" className="flex h-[95dvh] flex-col gap-0 overflow-y-auto p-4 sm:p-6 lg:overflow-hidden [&>.crm-dialog-close]:hidden" aria-describedby={undefined} data-testid="dialog-copilot">
          {copilotCb && (
            <CopilotPanel
              chargeback={copilotCb}
              merchant={copilotCb.contactId ? merchantNames[copilotCb.contactId] : undefined}
              onDirtyChange={setPanelDirty}
              onClose={() => setCopilotCb(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

const EVIDENCE_ACCEPT = ".pdf,.jpg,.jpeg,.png,.csv";

const MAX_EVIDENCE_FILES = MAX_CHARGEBACK_FILES;

const MAX_EVIDENCE_BYTES = 10 * 1024 * 1024; // 10 MB
