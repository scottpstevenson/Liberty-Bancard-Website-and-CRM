import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CheckCircle, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCsrfToken } from "@/lib/queryClient";
import { DOCUMENT_SAFETY_NOTE, MAX_APPLICATION_DOCUMENTS, MAX_UPLOAD_MB, type MerchantUploadCategory } from "@shared/merchant-upload";

/** How this browser proves the application is the applicant's own: the saved draft, or a signed upload link. */
export type ApplicationDocumentProof = { applicationId: number; draftToken: string } | { applicationId: number; link: string };

/** What each choice is called for the applicant, and the document type it is stored under. */
const CHOICES: ReadonlyArray<{ value: MerchantUploadCategory; label: string }> = [
  { value: "Statement", label: "Recent processing statement" },
  { value: "Voided Check", label: "Voided check or bank letter" },
  { value: "Photo ID", label: "Government-issued photo ID" },
  { value: "Bank Statement", label: "Bank statement" },
  { value: "EIN Letter", label: "EIN letter" },
  { value: "Other", label: "Another document we asked for" },
];
const labelFor = (category: string) => CHOICES.find((c) => c.value === category)?.label ?? "Document";

interface Added { id: number; fileName: string; category: string }

/** The signed link's first part is the application it opens. */
export function proofFromLink(link: string): ApplicationDocumentProof | null {
  const id = Number(/^(\d{1,9})\.\d{10}\.[A-Za-z0-9_-]{43}$/.exec(link)?.[1]);
  return id > 0 ? { applicationId: id, link } : null;
}

export function ApplicationDocuments({ proof, onUnavailable }: { proof: ApplicationDocumentProof; onUnavailable?: () => void }) {
  const fieldId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [added, setAdded] = useState<Added[] | null>(null);
  const [category, setCategory] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const url = `/api/merchant-applications/${proof.applicationId}/documents`;
  const secret = "link" in proof ? proof.link : proof.draftToken;
  const isLink = "link" in proof;
  const proofHeader = useCallback((): Record<string, string> => (isLink ? { "X-Document-Link": secret } : { "X-Draft-Token": secret }), [isLink, secret]);

  const load = useCallback(async () => {
    setProblem(null);
    try {
      const res = await fetch(url, { headers: proofHeader(), credentials: "include" });
      if (res.status === 404) { onUnavailable?.(); throw new Error("closed"); }
      if (!res.ok) throw new Error("failed");
      setAdded((await res.json()).documents);
    } catch {
      setProblem("We could not load your documents. Check your connection and try again.");
    }
  }, [url, proofHeader, onUnavailable]);
  useEffect(() => { void load(); }, [load]);

  const send = async () => {
    setNote(null);
    if (!category) { setProblem("Choose what this file is."); return; }
    if (!file) { setProblem("Choose a file first."); return; }
    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) { setProblem(`This file is too large. Choose one of ${MAX_UPLOAD_MB} MB or less.`); return; }
    setProblem(null);
    setSending(true);
    try {
      const body = new FormData();
      body.append("category", category);
      body.append("file", file);
      const csrf = getCsrfToken();
      const res = await fetch(url, { method: "POST", headers: { ...proofHeader(), ...(csrf ? { "X-CSRF-Token": csrf } : {}) }, credentials: "include", body });
      const reply = await res.json().catch(() => ({}));
      if (!res.ok) { setProblem(reply.message || "The file was not added. Try again."); return; }
      const known = new Set((added ?? []).map((d) => d.id));
      const isNew = (reply.documents as Added[]).some((d) => !known.has(d.id));
      setAdded(reply.documents);
      setNote(isNew ? `${file.name} was added.` : `You already added this file, so ${file.name} was not added again.`);
      setFile(null);
      setCategory("");
      if (fileRef.current) fileRef.current.value = "";
    } catch {
      setProblem("The file was not added. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const full = (added?.length ?? 0) >= MAX_APPLICATION_DOCUMENTS;
  return (
    <div className="space-y-4" data-testid="application-documents">
      <p className="text-sm text-muted-foreground">
        Add a recent processing statement, a voided check or bank letter, and a photo ID for each owner. PDF, JPG or PNG, up to {MAX_UPLOAD_MB} MB each. {DOCUMENT_SAFETY_NOTE}
      </p>
      {added && added.length > 0 && (
        <ul className="space-y-2" data-testid="list-application-documents">
          {added.map((d) => (
            <li key={d.id} className="flex items-start gap-2 text-sm">
              <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              <span className="min-w-0 break-words"><span className="font-medium text-foreground">{labelFor(d.category)}</span>: {d.fileName}</span>
            </li>
          ))}
        </ul>
      )}
      {full ? <p className="text-sm">You have added the most files this page can take. Contact us if you need to add more.</p> : (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor={`${fieldId}-type`} className="mb-1 block text-sm font-medium text-foreground">What is this file?</label>
            <select id={`${fieldId}-type`} value={category} onChange={(e) => { setCategory(e.target.value); setProblem(null); }} disabled={sending}
              className="h-11 w-full rounded-md border border-input bg-background px-3 text-base text-foreground md:text-sm" data-testid="select-document-type">
              <option value="">Choose one</option>
              {CHOICES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor={`${fieldId}-file`} className="mb-1 block text-sm font-medium text-foreground">File</label>
            <input ref={fileRef} id={`${fieldId}-file`} type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={sending}
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setProblem(null); }}
              className="block h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground" data-testid="input-document-file" />
          </div>
          <Button type="button" variant="outline" onClick={send} disabled={sending} className="min-h-11 gap-2 sm:col-span-2" data-testid="button-add-document">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Upload className="h-4 w-4" aria-hidden="true" />}
            {sending ? "Adding file" : "Add this file"}
          </Button>
        </div>
      )}
      <div aria-live="polite">
        {problem && <p className="text-sm text-destructive" data-testid="text-document-problem">{problem}</p>}
        {note && <p className="text-sm text-foreground" data-testid="text-document-added">{note}</p>}
      </div>
      {problem && added === null && <Button type="button" variant="outline" size="sm" onClick={() => void load()}>Try again</Button>}
    </div>
  );
}
