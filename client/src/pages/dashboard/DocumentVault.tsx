import { DocumentViewButton } from "@/components/crm/DocumentViewer";
import {RecordChangeActions} from "@/components/crm/RecordChangeActions";
import { useState,useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {useCrmQuery as useQuery,useCrmActorIdentity} from "@/hooks/use-crm-query";
import { CrmDataState, CrmPage } from "@/components/crm/CrmPresentation";
import { useLocation } from "wouter";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { DOCUMENT_CATEGORIES } from "@shared/schema";
import type { Document, Contact } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  FolderOpen, Search, Download, Trash2, Filter, FileText,
  FileImage, File, Calendar, User, Building2, ExternalLink,
  CheckCircle2, XCircle, Clock, Archive, Package,
} from "lucide-react";
import { PageHeader, ProvenanceNote } from "@/components/crm/CrmPresentation";

function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes) return "—";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(dateStr: string | Date | null | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString("en-US", {
    year: "numeric", month: "short", day: "numeric",
  });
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
    default: return { label: "Pending", className: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200", icon: Clock };
  }
}

function FileIcon({ mimeType }: { mimeType: string | null | undefined }) {
  if (!mimeType) return <File className="h-5 w-5 text-muted-foreground" />;
  if (mimeType.startsWith("image/")) return <FileImage className="h-5 w-5 text-purple-500" />;
  if (mimeType === "application/pdf") return <FileText className="h-5 w-5 text-red-500" />;
  return <File className="h-5 w-5 text-muted-foreground" />;
}

type DocumentWithContact = Document & { contactName?: string; companyName?: string;contactRecordClass?:string;contactArchivedAt?:string|null };

export default function DocumentVault() {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [recordScope,setRecordScope]=useState<"production"|"all">("production");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [isBulkDownloading, setIsBulkDownloading] = useState(false);
  const actorIdentity=useCrmActorIdentity();
  useEffect(()=>{setSelectedIds(new Set());},[actorIdentity]);
  const { data: docs = [], isLoading: docsLoading,isError:docsError,error:docsReadError,refetch:retryDocuments } = useQuery<Document[]>({
    queryKey: ["/api/merchant-documents", categoryFilter, statusFilter,recordScope],
    queryFn: async ({signal}) => {
      const params = new URLSearchParams({recordScope});
      if (categoryFilter !== "all") params.set("category", categoryFilter);
      if (statusFilter !== "all") params.set("status", statusFilter);
      const res = await fetch(`/api/merchant-documents?${params}`, { credentials: "include",signal });
      if (!res.ok) throw new Error(`${res.status}: Document records unavailable`);
      const rows=await res.json();
      if(!Array.isArray(rows)||rows.some(row=>!Number.isInteger(row?.id)))throw new Error("Document records shape unavailable");
      return rows;
    },
  });

  const { data: contactsRes,isLoading:contactsLoading,isError:contactsError,refetch:retryContactNames } = useQuery<{ data: Contact[]; total: number }>({
    queryKey: ["/api/contacts"],
    enabled:!docsLoading&&!docsError&&docs.some(doc=>doc.contactId!=null),
  });
  const contacts = contactsLoading||contactsError?[]:contactsRes?.data ?? [];
  const contactMap = new Map(contacts.map(c => [c.id, c]));

  const enrichedDocs: DocumentWithContact[] = docs.map(doc => {
    const contact = doc.contactId ? contactMap.get(doc.contactId) : undefined;
    return {
      ...doc,
      contactName: contact ? `${contact.firstName} ${contact.lastName}` : doc.contactId!=null?`Contact #${doc.contactId} — name unavailable in loaded directory`:undefined,
      companyName: contact?.companyName || undefined,
    };
  });

  const filtered = enrichedDocs.filter(doc => {
    if (!search) return true;
    const q = search.toLowerCase();
    return (
      doc.fileName.toLowerCase().includes(q) ||
      (doc.contactName?.toLowerCase().includes(q)) ||
      (doc.companyName?.toLowerCase().includes(q)) ||
      (doc.category?.toLowerCase().includes(q)) ||
      (doc.uploadedBy?.toLowerCase().includes(q))
    );
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      if(docsLoading||docsError||!docs.some(doc=>doc.id===id))throw new Error("Current document read required");
      await apiRequest("PATCH", `/api/merchant-documents/${id}/status`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents"] });
      toast({ title: "Document status updated" });
    },
    onError: () => {
      toast({ title: "Failed to update status", variant: "destructive" });
    },
  });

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
      toast({title:"Current document read required",variant:"destructive"});return;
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
        throw new Error(err.message);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `documents_${Date.now()}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      toast({ title: `Downloaded ${ids.length} document${ids.length !== 1 ? "s" : ""} as ZIP` });
    } catch (err: any) {
      toast({ title: "Bulk download failed", description: err.message, variant: "destructive" });
    } finally {
      setIsBulkDownloading(false);
    }
  }

  return (
    <CrmPage className="space-y-6" data-testid="document-vault-page">
      <PageHeader
        title="Document Vault"
        subtitle="All merchant KYC documents across all records"
        testId="text-vault-title"
        actions={
          <div className="flex items-center gap-3">
            {selectedIds.size > 0 && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleBulkDownload}
                disabled={isBulkDownloading}
                data-testid="button-bulk-download"
              >
                <Package className="h-4 w-4 mr-2" />
                {isBulkDownloading ? "Downloading..." : `Download ${selectedIds.size} as ZIP`}
              </Button>
            )}
            {selectedIds.size>0&&<RecordChangeActions kind="document" ids={Array.from(selectedIds)} onChanged={()=>setSelectedIds(new Set())}/>}
            <div className="text-sm text-muted-foreground" data-testid="text-doc-count">
              {docsLoading?"Document count loading":docsError?"Document count unavailable":`${docs.length} document${docs.length!==1?"s":""}`}
            </div>
          </div>
        }
      />

      {/* Pending KYC Summary Card — quick-filter shortcut */}
      {(() => {
        const pendingKycCount = docs.filter(d => d.category === "KYC" && (!d.status || d.status === "pending")).length;
        const isKycPendingActive = categoryFilter === "KYC" && statusFilter === "pending";
        const togglePending=()=>{
          setCategoryFilter(isKycPendingActive?"all":"KYC");
          setStatusFilter(isKycPendingActive?"all":"pending");
        };
        return (
          <Card
            className={`cursor-pointer transition-all hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring border-amber-300 dark:border-amber-700 ${isKycPendingActive ? "ring-2 ring-amber-500" : ""}`}
            role="button" tabIndex={0} aria-pressed={isKycPendingActive}
            onClick={togglePending}
            onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();togglePending();}}}
            data-testid="card-pending-kyc"
          >
            <CardContent className="py-3 flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-100 dark:bg-amber-900 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              </div>
              <div>
                <div className={`${docsLoading||docsError?"text-sm":"text-2xl"} font-bold text-amber-700 dark:text-amber-400`} data-testid="count-pending-kyc">
                  {docsLoading?"Loading":docsError?"Unavailable":pendingKycCount}
                </div>
                <div className="text-xs text-muted-foreground">Pending KYC</div>
              </div>
            </CardContent>
          </Card>
        );
      })()}

      {/* Category Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
        {DOCUMENT_CATEGORIES.slice(0, 8).map(cat => (
          <Card
            key={cat}
            className={`cursor-pointer transition-all hover:shadow-md focus-visible:ring-2 focus-visible:ring-ring ${categoryFilter === cat ? "ring-2 ring-primary" : ""}`}
            role="button" tabIndex={0} aria-pressed={categoryFilter===cat}
            onClick={() => setCategoryFilter(categoryFilter === cat ? "all" : cat)}
            onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setCategoryFilter(categoryFilter===cat?"all":cat);}}}
            data-testid={`card-category-${cat.replace(/\s+/g, "-").toLowerCase()}`}
          >
            <CardContent className="flex items-center justify-between gap-2 px-3 py-2.5 text-left sm:block sm:px-6 sm:py-3 sm:text-center">
              <div className={`${docsLoading||docsError?"text-sm":"text-base sm:text-2xl"} order-last font-bold sm:break-words`} data-testid={`count-category-${cat.replace(/\s+/g, "-").toLowerCase()}`}>
                {docsLoading?"Loading":docsError?"Unavailable":categoryCount[cat] || 0}
              </div>
              <div className="text-xs text-muted-foreground leading-tight sm:mt-0.5">{cat}</div>
            </CardContent>
          </Card>
        ))}
      </div>

      <ProvenanceNote testId="document-vault-provenance"
        summary="Counts and search cover the category and status you chose. Contact names are matched where possible, so this is not complete relationship coverage.">
        <p>A document without a matching contact shows no name.</p>
        <p>Counts are read one after another, so they can differ slightly while files are being added.</p>
      </ProvenanceNote>
      {contactsError&&<CrmDataState state="unavailable" message="Contact names could not be loaded. The documents below are complete." onRetry={()=>void retryContactNames()}/>}
      <div className="flex flex-wrap items-center gap-3 text-sm"><p>{recordScope==='production'?'Real customers only. Documents from test, archived or unreviewed contacts are hidden.':'All documents, including those from test and unreviewed contacts.'}</p><Button variant="outline" size="sm" onClick={()=>{setRecordScope(v=>v==='production'?'all':'production');setSelectedIds(new Set())}}>{recordScope==='production'?'Show unreviewed and history':'Show production'}</Button></div>
      {/* Filters */}
      <div className="flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, merchant, category..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="pl-9"
            data-testid="input-search-docs"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-48" data-testid="select-category-filter">
            <Filter className="h-4 w-4 mr-2" />
            <SelectValue placeholder="All categories" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {DOCUMENT_CATEGORIES.map(cat => (
              <SelectItem key={cat} value={cat}>{cat}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-40" data-testid="select-status-filter">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="approved">Approved</SelectItem>
            <SelectItem value="rejected">Rejected</SelectItem>
            <SelectItem value="archived">Archived</SelectItem>
          </SelectContent>
        </Select>
        {(search || categoryFilter !== "all" || statusFilter !== "all") && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => { setSearch(""); setCategoryFilter("all"); setStatusFilter("all"); }}
            data-testid="button-clear-filters"
          >
            Clear Filters
          </Button>
        )}
      </div>

      {/* Documents Table */}
      {docsError ? <CrmDataState state={/^403:/.test(docsReadError?.message||"")?"denied":"unavailable"} message="Documents could not be loaded. This does not mean there are none." onRetry={()=>void retryDocuments()}/>
      : docsLoading ? (
        <div className="space-y-3">
          {[1,2,3,4,5].map(i => <Skeleton key={i} className="h-16" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-16 text-center text-muted-foreground" data-testid="text-no-docs">
            <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-medium">No documents found</p>
            <p className="text-sm mt-1">
              {search || categoryFilter !== "all" || statusFilter !== "all"
                ? "Try adjusting your filters"
                : "Documents uploaded from merchant records will appear here"}
            </p>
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
                {filtered.length} document{filtered.length !== 1 ? "s" : ""}
                {(search || categoryFilter !== "all" || statusFilter !== "all") && " matching filters"}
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
                        {recordScope==='all'&&<span className="block text-xs text-muted-foreground">Identity: {doc.contactRecordClass??'unknown'}{doc.contactArchivedAt?' · Contact archived':''}</span>}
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
                        {doc.category || "Other"}
                      </span>
                      <span className={`flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${statusInfo.className}`} data-testid={`badge-doc-status-${doc.id}`}>
                        <StatusIcon className="h-3 w-3" />
                        {statusInfo.label}
                      </span>
                      <span className="text-xs text-muted-foreground" data-testid={`text-doc-size-${doc.id}`}>
                        {formatFileSize(doc.fileSize)}
                      </span>
                      <span className="flex items-center gap-1 text-xs text-muted-foreground" data-testid={`text-doc-date-${doc.id}`}>
                        <Calendar className="h-3 w-3" /> {formatDate(doc.createdAt)}
                      </span>
                    </div>

                    <div className="flex w-full flex-wrap items-center gap-1 lg:w-auto lg:shrink-0 lg:flex-nowrap">
                      {/* Status actions (admin/manager only — enforced server-side too) */}
                      {doc.status !== 'approved' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-green-700 hover:text-green-800 hover:bg-green-50 dark:text-green-400"
                          onClick={() => statusMutation.mutate({ id: doc.id, status: 'approved' })}
                          disabled={statusMutation.isPending}
                          aria-label={`Approve ${doc.fileName}`}
                          data-testid={`button-approve-doc-${doc.id}`}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Approve
                        </Button>
                      )}
                      {doc.status !== 'rejected' && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 px-2 text-xs text-red-700 hover:text-red-800 hover:bg-red-50 dark:text-red-400"
                          onClick={() => statusMutation.mutate({ id: doc.id, status: 'rejected' })}
                          disabled={statusMutation.isPending}
                          aria-label={`Reject ${doc.fileName}`}
                          data-testid={`button-reject-doc-${doc.id}`}
                        >
                          <XCircle className="h-3.5 w-3.5 mr-1" /> Reject
                        </Button>
                      )}
                      {doc.contactId && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => setLocation(`/dashboard/contacts/${doc.contactId}`)}
                          aria-label={`View merchant record for ${doc.fileName}`}
                          data-testid={`button-view-merchant-${doc.id}`}
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <DocumentViewButton id={doc.id} fileName={doc.fileName}/>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        onClick={async () => {
                          try {
                            const res = await fetch(`/api/merchant-documents/${doc.id}/access-token`, { credentials: "include" });
                            if (!res.ok) throw new Error("Failed to get access token");
                            const { url } = await res.json();
                            window.open(url, "_blank");
                          } catch {
                            toast({ title: "Download failed", description: "Could not generate download link", variant: "destructive" });
                          }
                        }}
                        aria-label={`Download ${doc.fileName}`}
                        data-testid={`button-download-doc-${doc.id}`}
                      >
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                      <RecordChangeActions kind="document" ids={[doc.id]}/>

                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <p className="text-xs text-muted-foreground">Documents are retained evidence. Archive through Edit record → Retention status. Restore returns the file to pending review and preserves its original bytes and links.</p>
    </CrmPage>
  );
}
