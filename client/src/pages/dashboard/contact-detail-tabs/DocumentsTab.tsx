import { useState, useRef, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, Upload } from "lucide-react";
import { DOCUMENT_CATEGORIES, type Document } from "@shared/schema";
import { DocumentViewButton } from "@/components/crm/DocumentViewer";
import { RecordChangeActions } from "@/components/crm/RecordChangeActions";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { expectedDocumentsFor } from "@/lib/contact-documents-stage";
import { apiRequest, getCsrfToken } from "@/lib/queryClient";
import { Chip, DocFileIcon, formatDate, formatFileSize, LoadProblem, Panel, SectionLoading, sectionButton, words, type Tone } from "./shared";

const STATUS: Record<string, [string, Tone]> = { approved: ["Approved", "good"], rejected: ["Rejected", "bad"], archived: ["Archived", "plain"] };

export function ContactDocumentsTab({ contactId, userRole, isPartnerContact, lifecycleState }: { contactId: number; userRole?: string; isPartnerContact?: boolean; lifecycleState?: string | null }) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const placeholderInputRef = useRef<HTMLInputElement>(null);

  const [uploadCategory, setUploadCategory] = useState("Other");
  const [placeholderCategory, setPlaceholderCategory] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  // Idempotency key: generated once per logical upload, reused on retry, rotated on success.
  const [docUploadIdempotencyKey, setDocUploadIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const nameOf = useOwnerNames();
  const isAdminOrManager = userRole === 'admin' || userRole === 'manager';
  const expectation = expectedDocumentsFor({ lifecycleState, isPartner: !!isPartnerContact });
  const expectedDocs = expectation.expected;

  const { data: docs = [], isLoading, isError, refetch } = useQuery<Document[]>({
    queryKey: ["/api/merchant-documents/contact", contactId],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/merchant-documents/contact/${contactId}`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Authorized documents unavailable");
      const rows=await res.json();
      if (!Array.isArray(rows)) throw new Error("Invalid document collection");
      return rows;
    },
    enabled: !!contactId,
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await apiRequest("PATCH", `/api/merchant-documents/${id}/status`, { status });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents/contact", contactId] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents"] });
      toast({ title: "Document updated" });
    },
    onError: (error: Error) => {
      toast({ title: "Document not updated", description: humanErrorMessage(error), variant: "destructive" });
    },
  });

  const uploadFile = useCallback(async (file: File, categoryOverride?: string) => {
    if (isUploading) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("category", categoryOverride || uploadCategory);
      formData.append("contactId", String(contactId));

      const uploadHeaders: Record<string, string> = {};
      const csrfUpload = getCsrfToken();
      if (csrfUpload) uploadHeaders["X-CSRF-Token"] = csrfUpload;
      uploadHeaders["Idempotency-Key"] = docUploadIdempotencyKey;
      const res = await fetch("/api/merchant-documents/upload", {
        method: "POST",
        headers: uploadHeaders,
        credentials: "include",
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "The file could not be uploaded." }));
        throw new Error(err.message || "The file could not be uploaded.");
      }

      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents/contact", contactId] });
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents"] });
      setPlaceholderCategory(null);
      // Rotate key after success so next upload is a new logical operation
      setDocUploadIdempotencyKey(crypto.randomUUID());
      toast({ title: "Document uploaded", description: file.name });
    } catch (err: any) {
      toast({ title: "Document not uploaded", description: humanErrorMessage(err), variant: "destructive" });
      // Keep same key on error so a retry is deduplicated
    } finally {
      setIsUploading(false);
    }
  }, [contactId, uploadCategory, queryClient, toast, isUploading, docUploadIdempotencyKey]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) uploadFile(file);
    e.target.value = "";
  };

  const handlePlaceholderFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && placeholderCategory) uploadFile(file, placeholderCategory);
    e.target.value = "";
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) uploadFile(file);
  };

  const handleDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const handleDragLeave = () => setIsDragging(false);

  const uploadedCategories = new Set(docs.map(d => d.category || "Other"));
  const missingDocs = expectedDocs.filter(d => !uploadedCategories.has(d.category));
  const slug = (category: string) => category.replace(/\s+/g, "-").toLowerCase();
  const download = async (doc: Document) => {
    try {
      const res = await fetch(`/api/merchant-documents/${doc.id}/access-token`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to get access token");
      const { url, available } = await res.json();
      if (available === false) return void toast({ title: "This file is missing", description: "Ask the merchant to send it again.", variant: "destructive" });
      window.open(url, "_blank");
    } catch {
      toast({ title: "Document not downloaded", description: "The file could not be opened. Try again.", variant: "destructive" });
    }
  };

  if (isError) return <LoadProblem what="Documents" onRetry={() => void refetch()} />;
  if (isLoading) return <SectionLoading label="Loading documents" />;
  return (
    <div className="space-y-4" data-testid="contact-documents-tab">
      {missingDocs.length > 0 && <Panel title="Still needed">
        <ul className="divide-y text-sm">
          {missingDocs.map(missing => (
            <li key={missing.category} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2" data-testid={`placeholder-doc-${slug(missing.category)}`}>
              <span className="min-w-0 font-medium">{missing.label}</span>
              <Button variant="outline" size="sm" className={sectionButton} disabled={isUploading} aria-label={`Upload ${missing.label}`}
                onClick={() => { setPlaceholderCategory(missing.category); placeholderInputRef.current?.click(); }} data-testid={`button-upload-missing-${slug(missing.category)}`}>
                <Upload className="h-4 w-4" aria-hidden="true" />Upload</Button>
            </li>
          ))}
        </ul>
        <input ref={placeholderInputRef} type="file" className="hidden" onChange={handlePlaceholderFileChange} accept="*/*" data-testid="input-placeholder-file-upload" />
      </Panel>}

      <Panel title={docs.length ? `Documents (${docs.length})` : "Documents"} note={<span data-testid="documents-stage-note">{expectation.note}</span>}>
        {docs.length === 0 ? <p className="text-sm" data-testid="text-no-documents">No documents yet.</p> : (
          <ul className="divide-y">
            {docs.map(doc => {
              const [status, tone] = STATUS[doc.status ?? ""] ?? ["Needs review", "warn"];
              // Uploads from the website or the merchant portal store a source instead of a person.
              const by = doc.uploadedBy ? nameOf(doc.uploadedBy) : null;
              return (
                <li key={doc.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3 text-sm" data-testid={`doc-item-${doc.id}`}>
                  <div className="flex min-w-0 flex-1 basis-64 gap-3">
                    <span className="mt-0.5 shrink-0" aria-hidden="true"><DocFileIcon mimeType={doc.mimeType} /></span>
                    <div className="min-w-0 space-y-1">
                      <p className="break-words font-medium [overflow-wrap:anywhere]" data-testid={`text-doc-name-${doc.id}`}>{doc.fileName}</p>
                      <div className="flex flex-wrap items-center gap-2"><Chip tone={tone} testId={`badge-doc-status-${doc.id}`}>{status}</Chip><span data-testid={`badge-doc-category-${doc.id}`}>{doc.category || "Other"}</span>{doc.fileSize ? <span className="text-muted-foreground" data-testid={`text-doc-filesize-${doc.id}`}>{formatFileSize(doc.fileSize)}</span> : null}</div>
                      <p className="break-words text-muted-foreground">Added <span data-testid={`text-doc-date-${doc.id}`}>{formatDate(doc.createdAt)}</span>{by && <> by <span data-testid={`text-doc-uploader-${doc.id}`}>{by === doc.uploadedBy ? (by.includes("@") ? by : words(by)) : by}</span></>}</p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {isAdminOrManager && doc.status !== "approved" && <Button variant="outline" size="sm" className={sectionButton} onClick={() => statusMutation.mutate({ id: doc.id, status: "approved" })} disabled={statusMutation.isPending} aria-label={`Approve ${doc.fileName}`} data-testid={`button-approve-doc-${doc.id}`}>Approve</Button>}
                    {isAdminOrManager && doc.status !== "rejected" && <Button variant="outline" size="sm" className={sectionButton} onClick={() => statusMutation.mutate({ id: doc.id, status: "rejected" })} disabled={statusMutation.isPending} aria-label={`Reject ${doc.fileName}`} data-testid={`button-reject-doc-${doc.id}`}>Reject</Button>}
                    <DocumentViewButton id={doc.id} contactId={doc.contactId} fileName={doc.fileName} />
                    <Button variant="ghost" size="icon" className="h-11 w-11 md:h-8 md:w-8" onClick={() => void download(doc)} aria-label={`Download ${doc.fileName}`} data-testid={`button-download-${doc.id}`}><Download className="h-4 w-4" aria-hidden="true" /></Button>
                    <RecordChangeActions kind="document" ids={[doc.id]} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Panel>

      <Panel title="Add a document">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-0 flex-1 basis-56 space-y-2 sm:max-w-xs">
            <Label htmlFor="document-kind">What is it?</Label>
            <Select value={uploadCategory} onValueChange={setUploadCategory}>
              <SelectTrigger id="document-kind" className="min-h-11 text-base lg:min-h-9 lg:text-sm" data-testid="select-upload-category"><SelectValue /></SelectTrigger>
              <SelectContent>{DOCUMENT_CATEGORIES.map(cat => <SelectItem key={cat} value={cat}>{cat}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <Button className="min-h-11 gap-2 lg:min-h-9" disabled={isUploading} onClick={() => fileInputRef.current?.click()} data-testid="button-choose-document"><Upload className="h-4 w-4" aria-hidden="true" />{isUploading ? "Uploading…" : "Choose file"}</Button>
          <input ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} accept="*/*" data-testid="input-file-upload" />
        </div>
        {/* Dragging is a mouse shortcut for the button above, so phones do not see it. */}
        <div className={`mt-3 hidden rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground lg:block ${isDragging ? "border-primary bg-primary/5" : ""}`} onDrop={handleDrop} onDragOver={handleDragOver} onDragLeave={handleDragLeave} data-testid="dropzone-upload">Or drop a file here</div>
      </Panel>
    </div>
  );
}
