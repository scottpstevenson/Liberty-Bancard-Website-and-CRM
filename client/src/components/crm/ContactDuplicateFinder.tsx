import { useState } from "react";
import { Merge } from "lucide-react";
import { z } from "zod";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { readableCode, recordedEmail } from "@/lib/record-text";
import { formatPhone } from "@shared/crm-format";

interface DuplicateGroup {
  email: string;
  phone: string;
  contacts: any[];
}

const mergeReceipt = z.object({
  id: z.string().uuid(),
  survivor_contact_id: z.number().int().positive(),
  deprecated_contact_id: z.number().int().positive(),
  status: z.enum(["previewed", "approved", "executing", "committed", "reconciliation_pending", "completed", "blocked", "undone"]),
});
/** Finds one contact's possible duplicates and takes a manager through the reviewed merge. The server decides what may merge. */
export function ContactDuplicateFinder({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { toast } = useToast();
  const [selectedGroup, setSelectedGroup] = useState<DuplicateGroup | null>(null);
  const [primaryId, setPrimaryId] = useState<string>("");
  const [sourceContactId, setSourceContactId] = useState<string>("");
  const [operationId, setOperationId] = useState<string | null>(null);
  const [operationStatus, setOperationStatus] = useState<string | null>(null);
  const [previewEvidence, setPreviewEvidence] = useState<any | null>(null);
  const [isMerging, setIsMerging] = useState(false);

  const previewMatchesPair = !!previewEvidence && String(previewEvidence.survivorContactId) === primaryId
    && String(previewEvidence.deprecatedContactId) === sourceContactId;

  const unresolved = ["unconfirmed", "executing", "committed", "reconciliation_pending"].includes(operationStatus ?? "");
  const pairLocked = isMerging || unresolved;
  const readMergeStatus = (receipt: unknown) => {
    const operation = mergeReceipt.parse(receipt);
    if (operation.id !== operationId || String(operation.survivor_contact_id) !== primaryId
      || String(operation.deprecated_contact_id) !== sourceContactId) throw new Error("Merge receipt mismatch");
    return operation.status;
  };
  const resetPair = () => {
    if (pairLocked) return;
    setSelectedGroup(null);
    setPrimaryId("");
    setPreviewEvidence(null);
    setOperationId(null);
    setOperationStatus(null);
  };
  const handleMerge = async () => {
    if (!sourceContactId || !primaryId || pairLocked) return;
    setIsMerging(true);
    try {
      const response = await apiRequest("POST", "/api/contacts/merge-operations/preview", {
        survivorContactId: Number(primaryId),
        deprecatedContactId: Number(sourceContactId),
        idempotencyKey: crypto.randomUUID(),
        fieldDecisions: { email: "survivor", phone: "survivor" },
      });
      const preview = await response.json();
      if (!z.string().uuid().safeParse(preview?.operationId).success || !Array.isArray(preview.conflicts)
        || String(preview.survivorContactId) !== primaryId || String(preview.deprecatedContactId) !== sourceContactId) {
        throw new Error("Merge preview mismatch");
      }
      setOperationId(preview.operationId);
      setOperationStatus(preview.conflicts?.length ? "blocked" : "previewed");
      setPreviewEvidence(preview);
      toast({
        title: preview.conflicts?.length ? "This merge is not allowed" : "Ready for approval",
        description: preview.conflicts?.length
          ? preview.conflicts.map((item: unknown) => readableCode(String(item))).join(", ")
          : "An administrator can approve and run it below.",
      });
    } catch (error: any) {
      toast({ title: "This merge could not be checked", description: "Check both contacts and try again.", variant: "destructive" });
    } finally {
      setIsMerging(false);
    }
  };
  const advanceOperation = async (action: "approve" | "execute" | "undo") => {
    if (!operationId || !previewMatchesPair || isMerging) return;
    setIsMerging(true);
    try {
      const operationEndpoints = {
        approve: "/api/contact-merge-operations/:operationId/approve",
        execute: "/api/contact-merge-operations/:operationId/execute",
        undo: "/api/contact-merge-operations/:operationId/undo",
      } as const;
      const response = await apiRequest("POST", operationEndpoints[action].replace(":operationId", operationId));
      const status = readMergeStatus(await response.json());
      const expected = { approve: ["approved"], execute: ["completed", "reconciliation_pending", "committed", "executing"], undo: ["undone"] };
      if (!expected[action].includes(status)) throw new Error("Unexpected merge status");
      setOperationStatus(status);
      toast({ title: status === "completed" ? "Merge completed" : status === "approved" ? "Merge approved"
        : status === "undone" ? "Merge undone" : "Merge still processing. Check the saved status again." });
    } catch (error: any) {
      setOperationStatus("unconfirmed");
      toast({ title: "We could not confirm the merge", description: "Check its saved status before you do anything else.", variant: "destructive" });
    } finally {
      setIsMerging(false);
    }
  };
  const checkMergeStatus = async () => {
    if (!operationId || !previewMatchesPair || isMerging) return;
    setIsMerging(true);
    try {
      const response = await apiRequest("GET", `/api/contact-merge-operations/${encodeURIComponent(operationId)}/evidence`);
      const { operation } = await response.json();
      setOperationStatus(readMergeStatus(operation));
    } catch {
      toast({ title: "Status still unavailable", description: "Try checking the saved status again later.", variant: "destructive" });
    } finally {
      setIsMerging(false);
    }
  };
  const loadCandidates = async () => {
    if (pairLocked || !/^[1-9]\d*$/.test(sourceContactId)) return;
    setIsMerging(true);
    try {
      const response = await fetch(`/api/contacts/${sourceContactId}/merge-candidates`, { credentials: "include" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message ?? "Unable to load reviewed candidates");
      const candidates = result.candidates ?? [];
      setSelectedGroup({ email: "", phone: "", contacts: candidates });
      setPrimaryId(String(candidates[0]?.id ?? ""));
      if (!candidates.length) toast({ title: "No duplicates found", description: "A shared inbox or a shared phone number alone does not count as a duplicate." });
    } catch (error: any) {
      toast({ title: "Couldn’t load possible matches", description: "Check the contact number and try again.", variant: "destructive" });
    } finally {
      setIsMerging(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) resetPair(); }}>
      <DialogContent className="max-h-[calc(100dvh-24px)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="text-duplicates-title">
            {selectedGroup ? "Merge duplicate contacts" : "Find duplicates"}
          </DialogTitle>
        </DialogHeader>

        {!selectedGroup ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Enter the number of one contact. It is the last part of that contact’s page address. Nothing is merged yet.</p>
            <div className="flex gap-2">
              <Input aria-label="Contact number" disabled={pairLocked} value={sourceContactId} onChange={(event) => setSourceContactId(event.target.value)} placeholder="Contact number" inputMode="numeric" />
              <Button onClick={loadCandidates} disabled={!/^[1-9]\d*$/.test(sourceContactId) || pairLocked}>Find duplicates</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Button variant="ghost" size="sm" disabled={pairLocked} onClick={resetPair} data-testid="button-back-to-list">
              Back
            </Button>

            <div>
              <p className="text-sm font-medium mb-2">Which contact do you want to keep?</p>
              <div className="space-y-2" data-testid="radio-primary-select">
                {selectedGroup.contacts.map((c: any) => (
                  <Card
                    key={c.id}
                    className={`cursor-pointer ${primaryId === String(c.id) ? "border-primary" : ""}`}
                    onClick={() => { if (!pairLocked) setPrimaryId(String(c.id)); }}
                    data-testid={`merge-candidate-${c.id}`}
                  >
                    <CardContent className="p-4">
                      <div className="flex items-start gap-3">
                        <input
                          type="radio"
                          name="primary-contact" disabled={pairLocked}
                          value={String(c.id)}
                          checked={primaryId === String(c.id)}
                          onChange={() => setPrimaryId(String(c.id))}
                          className="mt-1"
                          data-testid={`radio-contact-${c.id}`}
                        />
                        <div className="flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-medium">{c.firstName} {c.lastName}</span>
                            {primaryId === String(c.id) && (
                              <Badge variant="default" data-testid={`badge-primary-${c.id}`}>Keep</Badge>
                            )}
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 mt-2 text-sm text-muted-foreground">
                            <span data-testid={`merge-email-${c.id}`}>Email: {recordedEmail(c.email) ?? "Not recorded"}</span>
                            <span data-testid={`merge-phone-${c.id}`}>Phone: {formatPhone(c.phone)}</span>
                            <span data-testid={`merge-company-${c.id}`}>Company: {c.companyName || "Not recorded"}</span>
                            <span data-testid={`merge-status-${c.id}`}>Status: {c.status || "Not recorded"}</span>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>

            <div className="rounded-md border p-3 bg-muted/50" data-testid="merge-preview">
              <p className="text-sm font-medium mb-1">Check before merging</p>
              <p className="text-xs text-muted-foreground">Checking changes nothing. A merge is refused while either contact is in an active sequence or their identities conflict.</p>
              {previewMatchesPair && (
                <div className="mt-3 space-y-2 text-xs">
                  <p><strong>Matching details:</strong> {previewEvidence.evidence?.length ?? 0}. Shared phone numbers are not counted.</p>
                  <p><strong>Records that move:</strong> {Object.entries(previewEvidence.relationshipCounts ?? {}).map(([name, count]) => `${readableCode(name)} ${count}`).join(", ") || "none"}</p>
                  <p><strong>Result:</strong> {previewEvidence.conflicts?.length ? `Not allowed: ${previewEvidence.conflicts.map((item: unknown) => readableCode(String(item))).join(", ")}` : "No conflicts found. It is checked again when the merge runs."}</p>
                  <p><strong>Cannot be undone:</strong> waiting messages are cancelled, and the merge can then no longer be undone. Consent and message history are kept.</p>
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="outline" disabled={pairLocked} onClick={resetPair} data-testid="button-merge-cancel">
                Cancel
              </Button>
              <Button
                onClick={handleMerge}
                disabled={!primaryId || pairLocked}
                data-testid="button-confirm-merge"
              >
                <Merge className="h-4 w-4 mr-2" />
                {isMerging ? "Checking…" : "Check this merge"}
              </Button>
            </div>
            {operationId && previewMatchesPair && (
              <div className="rounded-md border p-3 space-y-2" data-testid="reviewed-merge-lifecycle">
                <p className="text-sm">Merge status: {operationStatus ? readableCode(operationStatus) : "Unknown"}</p>
                <div className="flex flex-wrap gap-2">
                  {unresolved && <Button size="sm" variant="outline" disabled={isMerging} onClick={checkMergeStatus}>Check saved status</Button>}
                  <Button size="sm" variant="outline" disabled={isMerging || operationStatus !== "previewed"} onClick={() => advanceOperation("approve")}>Approve</Button>
                  <Button size="sm" disabled={isMerging || operationStatus !== "approved"} onClick={() => advanceOperation("execute")}>Merge</Button>
                  <Button size="sm" variant="outline" disabled={isMerging || !["completed", "reconciliation_pending"].includes(operationStatus ?? "")} onClick={() => advanceOperation("undo")}>Undo</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
