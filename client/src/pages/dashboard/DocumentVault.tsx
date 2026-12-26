import { DocumentViewButton } from "@/components/crm/DocumentViewer";
import {RecordChangeActions, RecordChangeDrawer} from "@/components/crm/RecordChangeActions";
import { RowMenu } from "@/components/crm/RowMenu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { useState,useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {useCrmQuery as useQuery,useCrmActorIdentity} from "@/hooks/use-crm-query";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { useLocation } from "wouter";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { DOCUMENT_CATEGORIES } from "@shared/schema";
import type { Document } from "@shared/schema";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FolderOpen, Search, FileText,
  FileImage, File, Calendar, User, Building2,
  CheckCircle2, XCircle, Clock, Archive, Package,
} from "lucide-react";
import { PageHeader } from "@/components/crm/CrmPresentation";

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return "Size not recorded";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getCategoryColor(category: string | null | undefined): string {
  switch (category) {
    case "Application": return "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200";
    case "Voided Check": return "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200";
    case "Photo ID": return "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200";
    case "Bank Statement": return "bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200";
    case "EIN Letter": return "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200";
    case "Signed Proposal": return "bg-teal-100 text-teal-800 dark:bg-teal-900 dark:text-teal-200";
    case "Processing Statement": return "bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200";
    default: return "bg-gray-100 text-gray-800 dark:bg-gray-800 dark:text-gray-200";
  }
}

function getStatusInfo(status: string | null | undefined): { label: string; className: string; icon: typeof Clock } {
  switch (status) {
    case "approved": return { label: "Approved", className: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200", icon: CheckCircle2 };
    case "rejected": return { label: "Rejected", className: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200", icon: XCircle };
    case "archived": return { label: "Archived", className: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400", icon: Archive };
    default: return { label: "Waiting for review", className: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200", icon: Clock };
  }
}

function FileIcon({ mimeType }: { mimeType: string | null | undefined }) {
  if (!mimeType) return <File className="h-5 w-5 text-muted-foreground" />;
  if (mimeType.startsWith("image/")) return <FileImage className="h-5 w-5 text-purple-500" />;
  if (mimeType === "application/pdf") return <FileText className="h-5 w-5 text-red-500" />;
  return <File className="h-5 w-5 text-muted-foreground" />;
}

/** The stored category names stay as they are; only what people read is in sentence case. */
const categoryLabel = (name: string | null | undefined) => !name ? "Other" : name === "KYC" ? "Identity check" : name.replace(/ ([A-Z])(?=[a-z])/g, (_, c) => ` ${c.toLowerCase()}`);
const isWaiting = (doc: { status?: string | null }) => !doc.status || doc.status === "pending";

type DocumentWithContact = Document & { contactName?: string; companyName?: string;contactRecordClass?:string;contactArchivedAt?:string|null };

export default function DocumentVault() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [recordScope,setRecordScope]=useState<"production"|"all">("production");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("pending");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const [rejecting, setRejecting] = useState<DocumentWithContact | null>(null);
  const [changing, setChanging] = useState<DocumentWithContact | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [replacing, setReplacing] = useState<{ doc: DocumentWithContact; file: File | null; key: string } | null>(null);
  const { user } = useAuth();
  const mayManage = user?.role === "admin" || user?.role === "manager";
  const actorIdentity=useCrmActorIdentity();
  useEffect(()=>{setSelectedIds(new Set());},[actorIdentity]);
  const { data: docs = [], isLoading: docsLoading,isError:docsError,error:docsReadError,refetch:retryDocuments } = useQuery<DocumentWithContact[]>({
    queryKey: ["/api/merchant-documents",recordScope],
    queryFn: async ({signal}) => {
      const params = new URLSearchParams({recordScope});
      const res = await fetch(`/api/merchant-documents?${params}`, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Document records unavailable`);
      const rows=await res.json();
      if(!Array.isArray(rows)||rows.some(row=>!Number.isInteger(row?.id)))throw new Error("Document records shape unavailable");
      return rows;
    },
  });

  const filtered = docs.filter(doc => {
    if (categoryFilter !== "all" && (doc.category || "Other") !== categoryFilter) return false;
    if (statusFilter !== "all" && (statusFilter === "pending" ? !isWaiting(doc) : doc.status !== statusFilter)) return false;
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      doc.fileName.toLowerCase().includes(q) ||
      (doc.contactName?.toLowerCase().includes(q)) ||
      (doc.companyName?.toLowerCase().includes(q)) ||
      (categoryLabel(doc.category).toLowerCase().includes(q)) ||
      (doc.uploadedBy?.toLowerCase().includes(q))
    );
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      if(docsLoading||docsError||!docs.some(doc=>doc.id===id))throw new Error("This list has changed. Reload it and try again.");
      await apiRequest("PATCH", `/api/merchant-documents/${id}/status`, { status });
    },
    onSuccess: (_done, { status }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents"] });
      setChanging(null);
      toast({ title: status === "approved" ? "Document approved" : status === "rejected" ? "Document rejected" : "Document is waiting for review again" });
    },
    onError: (err) => {
      toast({ title: "The document was not changed", description: plainError(err), variant: "destructive" });
    },
  });

  /** The new file goes up first and waits for review. Only then is the old one archived, so a failed upload never loses a file. */
  const replaceMutation = useMutation({
    mutationFn: async ({ doc, file, key }: { doc: DocumentWithContact; file: File; key: string }) => {
      const form = new FormData();
      form.append("file", file);
      form.append("category", doc.category || "Other");
      if (doc.contactId) form.append("contactId", String(doc.contactId));
      if (doc.dealId) form.append("dealId", String(doc.dealId));
      const csrfToken = getCsrfToken();
      const res = await fetch("/api/merchant-documents/upload", { method: "POST", credentials: "include", body: form,
        headers: { "Idempotency-Key": key, ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}) } });
      // 202 means the same upload is still being saved, so the new file is not there yet.
      if (!res.ok || res.status === 202) throw new Error((await res.json().catch(() => null))?.message || "The new file was not uploaded. The old one is unchanged.");
      return apiRequest("PATCH", `/api/merchant-documents/${doc.id}/status`, { status: "archived" }).then(() => true, () => false);
    },
    onSuccess: (oldArchived) => {
      setReplacing(null);
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents"] });
      toast(oldArchived
        ? { title: "File replaced", description: "The new file is waiting for review. The old one is archived." }
        : { title: "New file added, old one not archived", description: "Archive the old file from Edit details.", variant: "destructive" });
    },
    onError: (err) => toast({ title: "The file was not replaced", description: plainError(err), variant: "destructive" }),
  });

  async function download(doc: DocumentWithContact) {
    try {
      const res = await fetch(`/api/merchant-documents/${doc.id}/access-token`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to get access token");
      const { url, available } = await res.json();
      if (available === false) return void toast({ title: "This file is missing", description: "Ask the merchant to send it again.", variant: "destructive" });
      window.open(url, "_blank");
    } catch {
      toast({ title: "The file could not be opened", description: "Try again in a moment. If it keeps happening, ask for the file to be uploaded again.", variant: "destructive" });
    }
  }

  const categoryCount: Record<string, number> = {};
  docs.forEach(d => {
    const cat = d.category || "Other";
    categoryCount[cat] = (categoryCount[cat] || 0) + 1;
  });

  const allFilteredSelected = filtered.length > 0 && filtered.every(d => selectedIds.has(d.id));

  function toggleSelectAll() {
    if (allFilteredSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filtered.map(d => d.id)));
    }
  }

  function toggleSelectDoc(id: number) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleBulkDownload() {
    if(docsLoading||docsError||Array.from(selectedIds).some(id=>!docs.some(doc=>doc.id===id))){
      toast({title:"The list has changed",description:"Reload it, choose the files again, then download.",variant:"destructive"});return;
    }
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    setIsBulkDownloading(true);
    try {
      const csrfToken = getCsrfToken();
      const res = await fetch("/api/documents/bulk-download", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(csrfToken ? { "X-CSRF-Token": csrfToken } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ ids }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Download failed" }));
        throw new Error(err.message || "Try again in a moment.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `documents_${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: `Downloaded ${plural(ids.length, "document")}` });
    } catch (err: any) {
      toast({ title: "The documents were not downloaded", description: plainError(err), variant: "destructive" });
    } finally {
      setIsBulkDownloading(false);
    }
  }

  const filtersOn = !!search || categoryFilter !== "all" || statusFilter !== "pending";
  const total = (n: number) => docsLoading ? "Loading" : docsError ? "Unavailable" : n;
  const waitingOnly = statusFilter === "pending";

  return (
    <CrmPage className="space-y-4" data-testid="document-vault-page">
      <PageHeader
        title="Document vault"
        testId="text-vault-title"
        actions={
          <div className="flex flex-wrap items-center gap-3">
            {selectedIds.size > 0 && (
              <Button
                variant="outline"
                className="min-h-11"
                onClick={handleBulkDownload}
                disabled={isBulkDownloading}
                data-testid="button-bulk-download"
              >
                <Package className="h-4 w-4 mr-2" />
                {isBulkDownloading ? "Downloading…" : `Download ${plural(selectedIds.size, "file")}`}
              </Button>
            )}
            {selectedIds.size>0&&<RecordChangeActions kind="document" ids={Array.from(selectedIds)} onChanged={()=>setSelectedIds(new Set())}/>}
            <div className="text-sm text-muted-foreground" data-testid="text-doc-count">
              {docsLoading?"Loading documents…":docsError?"Document count unavailable":plural(docs.length,"document")}
            </div>
          </div>
        }
      />

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-auto sm:min-w-64 sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by file, merchant or type"
            aria-label="Search documents"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-search-docs"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-52 sm:flex-none" aria-label="Type of document" data-testid="select-category-filter">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {DOCUMENT_CATEGORIES.map(cat => (
              <SelectItem key={cat} value={cat}>{categoryLabel(cat)}{categoryCount[cat] ? ` (${categoryCount[cat]})` : ""}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="min-w-0 flex-1 sm:w-48 sm:flex-none" aria-label="Document status" data-testid="select-status-filter">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Waiting for review</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
        {filtersOn && (
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => { setSearch(""); setCategoryFilter("all"); setStatusFilter("pending"); }}
            data-testid="button-clear-filters"
          >
            Clear filters
          </Button>
        )}
      </div>

      <MerchantStatLine label="Document totals" testId="document-totals" items={[
        { label: "waiting for review", value: total(docs.filter(isWaiting).length), testId: "count-pending-kyc", itemTestId: "card-pending-kyc", selected: waitingOnly, onSelect: () => setStatusFilter(waitingOnly ? "all" : "pending") },
        ...DOCUMENT_CATEGORIES.filter(cat => docsLoading || docsError ? cat === "Application" : categoryCount[cat]).map(cat => {
          const id = cat.replace(/\s+/g, "-").toLowerCase();
          return { label: categoryLabel(cat), value: total(categoryCount[cat]), testId: `count-category-${id}`, itemTestId: `card-category-${id}`,
            selected: categoryFilter === cat, onSelect: () => setCategoryFilter(categoryFilter === cat ? "all" : cat) };
        }),
      ]} className="max-sm:hidden" />

      <div className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
        <span>{recordScope==='production'?'Files from test, archived and unreviewed contacts are hidden.':'Showing every file, including test, archived and unreviewed contacts.'}</span>
        <Button variant="ghost" className="min-h-11 px-2 text-primary underline underline-offset-4" onClick={()=>{setRecordScope(v=>v==='production'?'all':'production');setSelectedIds(new Set())}} data-testid="button-toggle-document-scope">{recordScope==='production'?'Show them':'Hide them'}</Button>
      </div>

      {/* Documents Table */}
      {docsError ? <CrmDataState state={/^403:/.test(docsReadError?.message||"")?"denied":"unavailable"} message={/^403:/.test(docsReadError?.message||"")?"You do not have access to the document vault. Ask a manager if you need a merchant's file.":"Documents could not be loaded. This does not mean there are none."} onRetry={()=>void retryDocuments()}/>
      : docsLoading ? (
        <div className="space-y-3">
          {[1,2,3,4,5].map(i => <Skeleton key={i} className="h-16" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground" data-testid="text-no-docs">
            <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">{filtersOn || !docs.length ? "No documents found" : "Nothing is waiting for review"}</p>
            <p className="text-sm mt-1">
              {filtersOn
                ? "Change or clear the filters to see more."
                : docs.length ? "Every file has a decision."
                : "A file appears here when a merchant or a colleague uploads it to a merchant record."}
            </p>
            {!filtersOn && docs.length > 0 && <Button variant="outline" className="mt-4 min-h-11" onClick={() => setStatusFilter("all")} data-testid="button-show-all-docs">Show all {plural(docs.length, "document")}</Button>}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-2">
            <div className="flex items-center justify-between">
              <CardTitle className="text-base flex items-center gap-3">
                <Checkbox
                  checked={allFilteredSelected}
                  onCheckedChange={toggleSelectAll}
                  aria-label="Select all documents"
                  data-testid="checkbox-select-all"
                />
                {filtered.length !== docs.length ? `${filtered.length} of ${plural(docs.length, "document")}` : plural(docs.length, "document")}
              </CardTitle>
              {selectedIds.size > 0 && (
                <span className="text-sm text-muted-foreground">{selectedIds.size} selected</span>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <div className="divide-y">
              {filtered.map(doc => {
                const statusInfo = getStatusInfo(doc.status);
                const StatusIcon = statusInfo.icon;
                return (
                  <div
                    key={doc.id}
                    className={`flex flex-wrap lg:flex-nowrap items-center gap-3 px-4 py-3 hover:bg-muted/50 transition-colors ${selectedIds.has(doc.id) ? "bg-primary/5" : ""}`}
                    data-testid={`doc-row-${doc.id}`}
                  >
                    <Checkbox
                      checked={selectedIds.has(doc.id)}
                      onCheckedChange={() => toggleSelectDoc(doc.id)}
                      aria-label={`Select ${doc.fileName}`}
                      data-testid={`checkbox-doc-${doc.id}`}
                    />

                    <div className="shrink-0">
                      <FileIcon mimeType={doc.mimeType} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm break-words lg:truncate" data-testid={`text-doc-filename-${doc.id}`}>
                        {doc.fileName}
                        {recordScope==='all'&&<span className="block text-xs text-muted-foreground">{doc.contactArchivedAt?'Archived contact':!doc.contactId?'No contact linked':['production','merchant','customer'].includes(doc.contactRecordClass??'')?'Reviewed contact':/test|demo|synthetic/.test(doc.contactRecordClass??'')?'Test contact':'Contact not reviewed yet'}</span>}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        {doc.companyName && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid={`text-doc-company-${doc.id}`}>
                            <Building2 className="h-3 w-3" /> {doc.companyName}
                          </span>
                        )}
                        {doc.contactName && (
                          <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid={`text-doc-contact-${doc.id}`}>
                            <User className="h-3 w-3" /> {doc.contactName}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0">
                      <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${getCategoryColor(doc.category)}`} data-testid={`badge-doc-category-${doc.id}`}>
                        {categoryLabel(doc.category)}
                      </span>
                      <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${statusInfo.className}`} data-testid={`badge-doc-status-${doc.id}`}>
                        <StatusIcon className="h-3 w-3" />
                        {statusInfo.label}
                      </span>
                      <span className="text-xs text-muted-foreground" data-testid={`text-doc-size-${doc.id}`}>
                        {formatFileSize(doc.fileSize)}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid={`text-doc-date-${doc.id}`}>
                        <Calendar className="h-3 w-3" /> {formatBusinessDate(doc.createdAt)}
                      </span>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-1 lg:w-auto lg:shrink-0 lg:flex-nowrap">
                      {/* Only a file that is waiting offers a decision. Changing one already made is in the menu. The server checks the role too. */}
                      {isWaiting(doc) && <>
                        <Button size="sm" className="min-h-11 lg:min-h-9" onClick={() => statusMutation.mutate({ id: doc.id, status: "approved" })} disabled={statusMutation.isPending}
                          aria-label={`Approve ${doc.fileName}`} data-testid={`button-approve-doc-${doc.id}`}>Approve</Button>
                        <Button size="sm" variant="outline" className="min-h-11 lg:min-h-9" onClick={() => setRejecting(doc)} disabled={statusMutation.isPending}
                          aria-label={`Reject ${doc.fileName}`} data-testid={`button-reject-doc-${doc.id}`}>Reject</Button>
                      </>}
                      <DocumentViewButton id={doc.id} contactId={doc.contactId} fileName={doc.fileName}/>
                      <RowMenu label={`More actions for ${doc.fileName}`} testId={`button-doc-menu-${doc.id}`}>
                        <DropdownMenuItem onSelect={() => void download(doc)} data-testid={`button-download-doc-${doc.id}`}>Download</DropdownMenuItem>
                        {doc.contactId && <DropdownMenuItem onSelect={() => setLocation(`/dashboard/contacts/${doc.contactId}`)} data-testid={`button-view-merchant-${doc.id}`}>Open merchant record</DropdownMenuItem>}
                        {mayManage && <>
                          <DropdownMenuSeparator />
                          {doc.contactId && doc.status !== "archived" && <DropdownMenuItem onSelect={() => setReplacing({ doc, file: null, key: crypto.randomUUID() })} data-testid={`button-replace-doc-${doc.id}`}>Replace file</DropdownMenuItem>}
                          <DropdownMenuItem onSelect={() => setEditing(doc.id)} data-testid={`button-edit-doc-${doc.id}`}>Edit details</DropdownMenuItem>
                          {(doc.status === "approved" || doc.status === "rejected") && <DropdownMenuItem onSelect={() => setChanging(doc)} data-testid={`button-change-decision-${doc.id}`}>Change decision</DropdownMenuItem>}
                        </>}
                      </RowMenu>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={!!rejecting} onOpenChange={open => { if (!open) setRejecting(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reject this document?</AlertDialogTitle>
            <AlertDialogDescription>{rejecting?.fileName} is marked rejected and the team is told it must be sent again. You can still approve it later.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (rejecting) statusMutation.mutate({ id: rejecting.id, status: "rejected" }); }} data-testid="button-confirm-reject-doc">Reject document</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!changing} onOpenChange={open => { if (!open) setChanging(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change the decision</DialogTitle>
            <DialogDescription>{changing?.fileName} is {changing?.status === "approved" ? "approved" : "rejected"} now. Rejecting tells the team it must be sent again.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" className="min-h-11" disabled={statusMutation.isPending} onClick={() => changing && statusMutation.mutate({ id: changing.id, status: "pending" })} data-testid="button-decision-waiting">Put back to waiting</Button>
            {changing?.status === "approved"
              ? <Button variant="destructive" className="min-h-11" disabled={statusMutation.isPending} onClick={() => statusMutation.mutate({ id: changing.id, status: "rejected" })} data-testid="button-decision-reject">Reject instead</Button>
              : <Button className="min-h-11" disabled={statusMutation.isPending} onClick={() => changing && statusMutation.mutate({ id: changing.id, status: "approved" })} data-testid="button-decision-approve">Approve instead</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!replacing} onOpenChange={open => { if (!open && !replaceMutation.isPending) setReplacing(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replace this file</DialogTitle>
            <DialogDescription>The new file waits for review under the same merchant and type. {replacing?.doc.fileName} is archived, not deleted.</DialogDescription>
          </DialogHeader>
          <Label htmlFor="replacement-file">New file</Label>
          <Input id="replacement-file" type="file" className="min-h-11" disabled={replaceMutation.isPending}
            onChange={(event) => { const file = event.target.files?.[0] ?? null; setReplacing((now) => now && { ...now, file, key: crypto.randomUUID() }); }} data-testid="input-replacement-file" />
          <DialogFooter className="gap-2">
            <Button variant="outline" className="min-h-11" disabled={replaceMutation.isPending} onClick={() => setReplacing(null)}>Cancel</Button>
            <Button className="min-h-11" disabled={!replacing?.file || replaceMutation.isPending} data-testid="button-confirm-replace"
              onClick={() => { if (replacing?.file) replaceMutation.mutate({ doc: replacing.doc, file: replacing.file, key: replacing.key }); }}>{replaceMutation.isPending ? "Uploading…" : "Replace file"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editing !== null && <RecordChangeDrawer kind="document" ids={[editing]} open onOpenChange={(open) => { if (!open) setEditing(null); }} />}
    </CrmPage>
  );
}
