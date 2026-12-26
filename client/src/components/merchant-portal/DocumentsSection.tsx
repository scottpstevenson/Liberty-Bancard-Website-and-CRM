import { useCrmQuery } from "@/hooks/use-crm-query";
import { useState } from "react";
import { plainError } from "@/lib/report-error";
import { queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Upload, AlertCircle } from "lucide-react";
import { MERCHANT_DOC_LABELS, formatDate } from "./portal-format";
import type { Document as DocType } from "@shared/schema";
import { READER_NOT_STARTED, SAVED_BUT_NOT_READ_TEXT } from "./statement-reader";
import { MAX_UPLOAD_MB, MERCHANT_UPLOAD_CATEGORIES } from "@shared/merchant-upload";
import { DocumentChecklist } from "./DocumentChecklist";

export function DocumentsTab({ contactId, dealId }: { contactId: number | null | undefined; dealId: number | null | undefined }) {
  const { toast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploadCategory, setUploadCategory] = useState<string>("");
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  // Idempotency key: generated once per logical upload, reused on retry, rotated on success.
  const [uploadIdempotencyKey, setUploadIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const { data: documents = [], isLoading, isError:documentsError, refetch:retryDocuments } = useCrmQuery<DocType[]>({
    queryKey: ["/api/merchant-documents/contact", contactId],
    queryFn: async () => {
      if (!contactId) return [];
      const res = await fetch(`/api/merchant-documents/contact/${contactId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Documents unavailable");
      return res.json();
    },
    enabled: !!contactId,
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFileError(null);
    if (file) {
      if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
        setFileError(`This file is too large. Choose one of ${MAX_UPLOAD_MB} MB or less.`);
        setSelectedFile(null);
        e.target.value = "";
        return;
      }
      const ext = file.name.split(".").pop()?.toLowerCase();
      if (!["pdf", "png", "jpg", "jpeg", "csv"].includes(ext || "")) {
        setFileError("This kind of file cannot be used. Choose a PDF, PNG, JPG or CSV.");
        setSelectedFile(null);
        e.target.value = "";
        return;
      }
    }
    setSelectedFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile || !uploadCategory || uploading) return;
    setUploading(true);
    setUploadProgress(10);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      formData.append("category", uploadCategory);
      setUploadProgress(30);
      const uploadHeaders: Record<string, string> = {};
      const csrfVal = getCsrfToken();
      if (csrfVal) uploadHeaders["X-CSRF-Token"] = csrfVal;
      uploadHeaders["Idempotency-Key"] = uploadIdempotencyKey;
      const res = await fetch("/api/merchant-portal/upload-statement", {
        method: "POST",
        credentials: "include",
        body: formData,
        headers: uploadHeaders,
      });
      setUploadProgress(80);
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        // The server refused this attempt for good: the next try needs a new key, or it would be answered as already in progress.
        if (err.error === READER_NOT_STARTED || err.error === "IDEMPOTENCY_KEY_RECOVERABLE_FAILED") {
          setUploadIdempotencyKey(crypto.randomUUID());
          throw new Error("Document uploads are not working right now. Try again later or email the file to support@libertybancard.com.");
        }
        throw new Error(err.message || "");
      }
      setUploadProgress(100);
      toast({ title: "Document uploaded", description: `${selectedFile.name} is with our team.` });
      setSelectedFile(null);
      setUploadCategory("");
      setUploadProgress(0);
      const fileInput = document.querySelector('[data-testid="input-upload-file"]') as HTMLInputElement;
      if (fileInput) fileInput.value = "";
      // Rotate key after success so next upload is a new logical operation
      setUploadIdempotencyKey(crypto.randomUUID());
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-documents/contact", contactId] });
    } catch (err: any) {
      setUploadProgress(0);
      toast({ title: "The document was not uploaded", description: plainError(err), variant: "destructive" });
      // Keep same key on error so a retry is deduplicated
    } finally {
      setUploading(false);
    }
  };

  if(documentsError)return <p role="alert" className="text-sm">Your documents could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={()=>retryDocuments()}>Try again</Button></p>;
  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="documents-loading">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <DocumentChecklist dealId={dealId} />
      <Card data-testid="card-upload-section">
        <CardHeader>
          <CardTitle className="text-base">Upload a document</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-3 sm:max-w-md">
            <div className="min-w-0 space-y-2">
              <Label htmlFor="upload-category">What is it?</Label>
              <Select value={uploadCategory} onValueChange={setUploadCategory} disabled={uploading}>
                <SelectTrigger id="upload-category" className="w-full" data-testid="select-upload-category">
                  <SelectValue placeholder="Choose a type" />
                </SelectTrigger>
                <SelectContent>
                  {MERCHANT_UPLOAD_CATEGORIES.map(cat => (
                    <SelectItem key={cat} value={cat} data-testid={`option-category-${cat.replace(/\s+/g, "-").toLowerCase()}`}>{MERCHANT_DOC_LABELS[cat] ?? cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Label htmlFor="upload-file">File</Label>
              <Input
                id="upload-file"
                aria-describedby="upload-file-help"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.csv"
                onChange={handleFileChange}
                disabled={uploading}
                data-testid="input-upload-file"
                className="cursor-pointer"
              />
              <p id="upload-file-help" className="text-xs text-muted-foreground">
                <span data-testid="text-accepted-types">PDF, PNG, JPG or CSV</span>, <span data-testid="text-max-size">{MAX_UPLOAD_MB} MB or less</span>
              </p>
              {fileError && (
                <p role="alert" className="text-sm text-destructive flex items-center gap-1" data-testid="text-file-error">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  {fileError}
                </p>
              )}
            </div>
            <Button
              onClick={handleUpload}
              disabled={!selectedFile || !uploadCategory || uploading || !!fileError}
              data-testid="button-upload-statement"
              className="sm:self-start"
            >
              {uploading ? (
                <><Loader2 className="w-4 h-4 animate-spin mr-2" />Uploading…</>
              ) : (
                <><Upload className="w-4 h-4 mr-2" />Upload document</>
              )}
            </Button>
          </div>
          {uploading && (
            <div className="space-y-1" data-testid="upload-progress-container">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>Uploading {selectedFile?.name}...</span>
                <span>{uploadProgress}%</span>
              </div>
              <Progress label="Upload progress" value={uploadProgress} className="h-1.5" data-testid="upload-progress-bar" />
            </div>
          )}
        </CardContent>
      </Card>
      <Card data-testid="card-documents-list">
        <CardHeader>
          <CardTitle className="text-base">Your documents</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {documents.length === 0 ? <p className="px-4 pb-4 text-sm text-muted-foreground" data-testid="text-no-documents">No documents yet. Files you upload appear here.</p> : (
            <ul className="divide-y border-t">{documents.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm" data-testid={`row-document-${doc.id}`}>
                <span className="min-w-0"><span className="block truncate font-medium" title={doc.fileName} data-testid={`text-doc-name-${doc.id}`}>{doc.fileName}</span>
                  <span className="block text-muted-foreground" data-testid={`text-doc-date-${doc.id}`}>{DOCUMENT_TYPE_LABELS[doc.type ?? ""] ?? MERCHANT_DOC_LABELS[doc.category ?? ""] ?? doc.category ?? "Document"}, {formatDate(doc.createdAt)}</span></span>
                <Button
                  variant="outline"
                  className="min-h-11 shrink-0"
                  aria-label={`Open ${doc.fileName}`}
                  onClick={async () => {
                    try {
                      const res = await fetch(`/api/merchant-documents/${doc.id}/access-token`, { credentials: "include" });
                      if (!res.ok) throw new Error("Could not get download link");
                      const { url } = await res.json();
                      window.open(url, "_blank", "noopener,noreferrer");
                    } catch {
                      toast({ title: "The document could not be opened", description: "Reload the page and try again.", variant: "destructive" });
                    }
                  }}
                  data-testid={`button-download-doc-${doc.id}`}
                >Open</Button>
              </li>))}</ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const DOCUMENT_TYPE_LABELS: Record<string, string> = { statement: "Statement", voided_check: "Voided check", photo_id: "Photo ID", government_id: "Photo ID", merchant_statement: "Processing statement", ein_letter: "Tax ID (EIN) letter", signed_proposal: "Signed proposal", bank_statement: "Bank statement", kyc: "Identity document" };
