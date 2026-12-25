import { useState } from "react";
import { z } from "zod";
import { AuthorizedContactPicker, type ContactChoice } from "@/components/crm/AuthorizedContactPicker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { mergeConflictText, mergeRefusedText, mergeStatusText } from "@/lib/merge-words";
import { readSaveProblem } from "@/lib/record-save-error";
import { recordedEmail } from "@/lib/record-text";
import { cn } from "@/lib/utils";
import { formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";

const person = z.object({
  id: z.coerce.number().int().positive(), first_name: z.string().nullish(), last_name: z.string().nullish(), company_name: z.string().nullish(),
  email: z.string().nullish(), phone: z.string().nullish(), status: z.string().nullish(),
});
type Person = z.infer<typeof person>;
const found = z.object({ contact: person, candidates: z.array(person) });
const mergeReceipt = z.object({
  id: z.string().uuid(),
  survivor_contact_id: z.number().int().positive(),
  deprecated_contact_id: z.number().int().positive(),
  status: z.enum(["previewed", "approved", "executing", "committed", "reconciliation_pending", "completed", "blocked", "undone"]),
});
const mergePreview = z.object({
  operationId: z.string().uuid(), survivorContactId: z.number(), deprecatedContactId: z.number(),
  conflicts: z.array(z.string()), relationshipCounts: z.record(z.string(), z.number()).default({}),
});
type Check = z.infer<typeof mergePreview>;
type Status = z.infer<typeof mergeReceipt>["status"] | "unconfirmed";

const nameOf = (c: Person) => [c.first_name, c.last_name].filter(Boolean).join(" ") || c.company_name || "Name not recorded";
/** A result we cannot be sure of. The pair stays put until its saved status has been read. */
const unsure = (status: Status | null) => !!status && ["unconfirmed", "executing", "committed"].includes(status);

/** Finds one contact's possible duplicates and takes a manager through the reviewed merge. The server decides what may merge. */
export function ContactDuplicateFinder({ open, onOpenChange, onCloseAutoFocus }: { open: boolean; onOpenChange: (open: boolean) => void; onCloseAutoFocus?: (event: Event) => void }) {
  const { toast } = useToast();
  const { user } = useAuth();
  const admin = user?.role === "admin";
  const [picked, setPicked] = useState<ContactChoice | null>(null);
  const [pair, setPair] = useState<z.infer<typeof found> | null>(null);
  const [otherId, setOtherId] = useState<number | null>(null);
  const [keepId, setKeepId] = useState<number | null>(null);
  const [check, setCheck] = useState<Check | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  const locked = busy || unsure(status), done = status === "completed" || status === "reconciliation_pending";
  const other = pair?.candidates.find((c) => c.id === otherId);
  const choices = pair && other ? [pair.contact, other] : [];
  const keep = choices.find((c) => c.id === keepId), drop = choices.find((c) => c.id !== keepId);
  const clearCheck = () => { setCheck(null); setStatus(null); setProblem(""); };
  const startOver = () => { if (locked) return; setPicked(null); setPair(null); setOtherId(null); setKeepId(null); clearCheck(); };

  const work = async (failed: string, run: () => Promise<void>, step?: "approve" | "execute" | "undo") => {
    if (busy) return;
    setBusy(true); setProblem("");
    try { await run(); } catch (error) {
      // A plain refusal changed nothing, so it is not a result to doubt.
      if (step && readSaveProblem(error).status === 409) {
        if (step !== "undo") { setCheck(null); setStatus(null); }
        setProblem(mergeRefusedText(step, readSaveProblem(error).code));
      } else { if (step) setStatus("unconfirmed"); setProblem(failed); }
    } finally { setBusy(false); }
  };
  const find = (choice: ContactChoice | null) => {
    setPicked(choice); setPair(null); setOtherId(null); setKeepId(null); clearCheck();
    if (!choice) return;
    void work("The possible duplicates could not be loaded. Choose the contact again.", async () => {
      const result = found.parse(await (await apiRequest("GET", `/api/contacts/${choice.id}/merge-candidates`)).json());
      setPair(result); setOtherId(result.candidates[0]?.id ?? null); setKeepId(result.contact.id);
    });
  };
  const checkMerge = () => keep && drop && void work("This merge could not be checked. Try again.", async () => {
    const result = mergePreview.parse(await (await apiRequest("POST", "/api/contacts/merge-operations/preview", {
      survivorContactId: keep.id, deprecatedContactId: drop.id, idempotencyKey: crypto.randomUUID(), fieldDecisions: { email: "survivor", phone: "survivor" },
    })).json());
    if (result.survivorContactId !== keep.id || result.deprecatedContactId !== drop.id) throw new Error("Merge preview mismatch");
    setCheck(result); setStatus(result.conflicts.length ? "blocked" : "previewed");
  });
  const readStatus = (receipt: unknown) => {
    const operation = mergeReceipt.parse(receipt);
    if (operation.id !== check?.operationId || operation.survivor_contact_id !== check.survivorContactId || operation.deprecated_contact_id !== check.deprecatedContactId) throw new Error("Merge receipt mismatch");
    return operation.status;
  };
  const advance = (action: "approve" | "execute" | "undo") => check && void work("We could not confirm the result. Check the saved status before you do anything else.", async () => {
    const next = readStatus(await (await apiRequest("POST", `/api/contact-merge-operations/${check.operationId}/${action}`)).json());
    const expected = { approve: ["approved"], execute: ["completed", "reconciliation_pending", "committed", "executing"], undo: ["undone"] };
    if (!expected[action].includes(next)) throw new Error("Unexpected merge status");
    setStatus(next);
    if (action === "approve") return;
    void queryClient.invalidateQueries({ predicate: (query) => /^\/api\/(contacts|search|home)/.test(String(query.queryKey[0])) });
    if (next === "completed" || next === "reconciliation_pending") toast({ title: "Contacts merged" });
    if (next === "undone") toast({ title: "Merge undone" });
  }, action);
  const readSaved = () => check && void work("The saved status is still not available. Try again later.", async () => {
    const { operation } = await (await apiRequest("GET", `/api/contact-merge-operations/${check.operationId}/evidence`)).json();
    setStatus(readStatus(operation));
  });

  const moving = Object.values(check?.relationshipCounts ?? {}).reduce((sum, count) => sum + count, 0);
  const radio = (c: Person, group: string, checked: boolean, onChoose: () => void) => (
    <label key={c.id} className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-md border p-3 text-sm", checked && "border-primary bg-accent/40")} data-testid={`${group}-${c.id}`}>
      <input type="radio" name={group} className="mt-1 !min-h-0 h-4 w-4 shrink-0" disabled={locked || done} checked={checked} onChange={onChoose} data-testid={`radio-${group}-${c.id}`} />
      <span className="min-w-0 break-words"><span className="block font-medium">{nameOf(c)}</span>
        <span className="block text-muted-foreground">{c.company_name || "No company"}, {(c.status || "status not recorded").toLowerCase()}</span>
        <span className="block text-muted-foreground">{recordedEmail(c.email) ?? "No email"}, {c.phone ? formatPhone(c.phone) : "no phone"}</span></span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && busy) return; onOpenChange(next); if (!next) startOver(); }}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="flex max-h-[calc(100dvh-24px)] max-w-xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle data-testid="text-duplicates-title">Find duplicates</DialogTitle>
          <DialogDescription>Choose a contact to see other records that look like the same person. Nothing changes until a merge is approved.</DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto pr-1">
          {!locked && !done ? <AuthorizedContactPicker value={picked} onSelect={find} label="Contact" testId="duplicate-contact" /> : picked && <p className="text-sm font-medium">{picked.name}</p>}
          {busy && !pair && <p role="status" className="text-sm">Looking for duplicates…</p>}
          {pair && !pair.candidates.length && <p role="status" className="rounded-md border p-3 text-sm" data-testid="no-duplicates">No duplicates found for {nameOf(pair.contact)}. Two people who share only a main phone number or a group inbox are not counted.</p>}
          {pair && pair.candidates.length > 1 && <fieldset className="space-y-2"><legend className="mb-2 text-sm font-medium">{plural(pair.candidates.length, "possible duplicate")}</legend>
            {pair.candidates.map((c) => radio(c, "merge-candidate", c.id === otherId, () => { setOtherId(c.id); setKeepId(pair.contact.id); clearCheck(); }))}</fieldset>}
          {other && <fieldset className="space-y-2" data-testid="radio-primary-select"><legend className="mb-2 text-sm font-medium">{pair!.candidates.length > 1 ? "Which one do you want to keep?" : "This looks like the same person. Which one do you want to keep?"}</legend>
            {choices.map((c) => radio(c, "merge-keep", c.id === keepId, () => { setKeepId(c.id); clearCheck(); }))}
            <p className="text-sm text-muted-foreground">The one you keep keeps its own email and phone. The other moves to the archive.</p></fieldset>}
          {check && keep && drop && <div className="space-y-2 rounded-md border p-3 text-sm" role="status" data-testid="merge-preview">
            {check.conflicts.length > 0 ? <><p className="font-medium">These contacts cannot be merged yet.</p><ul className="list-disc space-y-1 pl-5">{Array.from(new Set(check.conflicts.map(mergeConflictText))).map((text) => <li key={text}>{text}</li>)}</ul></>
              : <><p className="font-medium" data-testid="reviewed-merge-lifecycle">{mergeStatusText(status, nameOf(keep), admin)}</p>
                {!done && status !== "undone" && <p className="text-muted-foreground">{moving ? `${plural(moving, "linked record")} will move to ${nameOf(keep)}.` : "No linked records need to move."} Do-not-contact choices and message history are kept. If messages were waiting to go to {nameOf(drop)}, they are cancelled and the merge cannot be undone.</p>}</>}
          </div>}
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
        </div>
        <DialogFooter className="gap-2">
          <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => { onOpenChange(false); startOver(); }} data-testid="button-merge-cancel">{done || status === "undone" ? "Done" : "Close"}</Button>
          {unsure(status) ? <Button className="min-h-11" disabled={busy} onClick={readSaved}>Check saved status</Button>
            : done ? admin && <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => advance("undo")}>{busy ? "Undoing…" : "Undo merge"}</Button>
            : check && status === "previewed" ? admin && <Button className="min-h-11" disabled={busy} onClick={() => advance("approve")}>{busy ? "Approving…" : "Approve merge"}</Button>
            : check && status === "approved" ? admin && <Button className="min-h-11" disabled={busy} onClick={() => advance("execute")}>{busy ? "Merging…" : "Merge contacts"}</Button>
            : other && status !== "undone" && <Button className="min-h-11" disabled={busy || !keep} onClick={checkMerge} data-testid="button-confirm-merge">{busy ? "Checking…" : "Check this merge"}</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
