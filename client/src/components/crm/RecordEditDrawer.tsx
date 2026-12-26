import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import type { SaveProblem } from "@/lib/record-save-error";
import { rememberOpener } from "@/lib/return-focus";

/** The area iPhone leaves above its keyboard. Safari does not shrink dvh for the keyboard, only the visual viewport. */
function useVisibleArea(enabled: boolean) {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const view = window.visualViewport;
    if (!enabled || !view) return setArea(null);
    const read = () => { if (view.scale === 1) setArea({ top: view.offsetTop, height: view.height }); };
    read();
    view.addEventListener("resize", read);
    view.addEventListener("scroll", read);
    return () => { view.removeEventListener("resize", read); view.removeEventListener("scroll", read); };
  }, [enabled]);
  return area;
}

/**
 * The one way to create or change a record: title, scrolling fields, and Save and Cancel that stay on screen.
 * Full screen on a phone, a side drawer on a desk.
 */
export function RecordEditDrawer({ open, onOpenChange, title, description, dirty = false, saving = false, savingLabel = "Saving…", onSubmit, submitLabel, submitDisabled = false, submitTestId, cancelLabel = "Cancel", cancelTestId, extraActions, wide = false, children, testId, onCloseAutoFocus }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  dirty?: boolean;
  saving?: boolean;
  /** What the button says while it works, when that is not a save. */
  savingLabel?: string;
  /** Omit for a step that has nothing to save, such as a finished result. */
  onSubmit?: () => void;
  submitLabel?: string;
  submitDisabled?: boolean;
  submitTestId?: string;
  cancelLabel?: string;
  cancelTestId?: string;
  extraActions?: ReactNode;
  wide?: boolean;
  children: ReactNode;
  testId?: string;
  /** Where focus goes afterwards, when the opener is gone, such as a menu item. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const mobile = useIsMobile(), area = useVisibleArea(open && mobile), opener = useRef<((event: Event) => void) | null>(null), saver = useRef<HTMLElement | null>(null), wasOpen = useRef(false);
  if (open && !wasOpen.current) opener.current = rememberOpener();
  wasOpen.current = open;
  useEffect(() => {
    if (!open || !dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [open, dirty]);
  // Fields and buttons are disabled while saving, which drops focus. After a refused save it goes back where it was.
  useEffect(() => {
    if (!saving && open && document.activeElement === document.body && saver.current?.isConnected) saver.current.focus();
  }, [saving, open]);
  const close = () => { if (!saving && (!dirty || window.confirm("Discard your unsaved changes?"))) onOpenChange(false); };
  const submit = (event: FormEvent) => { event.preventDefault(); event.stopPropagation(); if (!saving && !submitDisabled) { saver.current = document.activeElement as HTMLElement | null; onSubmit?.(); } };
  return <Sheet open={open} onOpenChange={(next) => { if (!next) close(); }}>
    <SheetContent data-testid={testId} data-record-drawer="" aria-busy={saving} className="flex flex-col gap-0 overflow-hidden p-0"
      style={mobile
        ? { width: "100vw", maxWidth: "none", maxHeight: "none", bottom: "auto", top: area?.top ?? 0, height: area ? `${area.height}px` : "100dvh", overflow: "hidden" }
        : { width: `min(${wide ? 720 : 520}px, 100vw)`, maxWidth: "none", overflow: "hidden" }}
      onCloseAutoFocus={(event) => (onCloseAutoFocus ?? opener.current)?.(event)}>
      <form noValidate onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <SheetHeader className="shrink-0 space-y-1 border-b py-4 pl-4 pr-16 text-left sm:pl-6">
          <SheetTitle className="break-words">{title}</SheetTitle>
          <SheetDescription className={description ? undefined : "sr-only"}>{description ?? title}</SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-4 sm:px-6">{children}</div>
        <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t bg-card p-4 pb-[max(16px,env(safe-area-inset-bottom))] sm:px-6">
          {extraActions}
          <Button type="button" variant="outline" className="min-h-11 max-sm:flex-1" disabled={saving} onClick={close} data-testid={cancelTestId}>{cancelLabel}</Button>
          {onSubmit && <Button type="submit" className="min-h-11 max-sm:flex-1" disabled={saving || submitDisabled} data-testid={submitTestId}>{saving ? savingLabel : submitLabel ?? "Save"}</Button>}
        </div>
      </form>
    </SheetContent>
  </Sheet>;
}

/** A refused save, in plain words, with the other record when this account may open it. */
export function SaveProblemNotice({ problem, children }: { problem: SaveProblem | null; children?: ReactNode }) {
  if (!problem) return null;
  return <div role="alert" className="space-y-2 rounded-md border border-destructive/50 p-3 text-sm" data-testid="save-problem">
    <p>{problem.message}</p>
    {problem.existingContactId && <Link href={`/dashboard/contacts/${problem.existingContactId}`} className="inline-flex min-h-11 items-center font-medium underline underline-offset-2">Open the existing contact</Link>}
    {children}
  </div>;
}

export type FieldConflict = { key: string; label: string; mine: string; saved: string };
/** Someone else changed a field that is being edited: pick a value for each one, then save. */
export function FieldConflictChoice({ conflicts, choices, onChoose }: { conflicts: FieldConflict[]; choices: Record<string, "mine" | "saved">; onChoose: (key: string, choice: "mine" | "saved") => void }) {
  if (!conflicts.length) return null;
  return <section role="alert" aria-label="Choose which values to keep" className="space-y-3 rounded-md border border-amber-500 p-3 text-sm" data-testid="field-conflicts">
    <p className="font-medium">Someone else changed {conflicts.length === 1 ? "a field" : "fields"} you are editing. Choose what to keep, then save.</p>
    {conflicts.map((conflict) => <fieldset key={conflict.key} className="space-y-1">
      <legend className="font-medium">{conflict.label}</legend>
      {([["mine", "Yours", conflict.mine], ["saved", "Saved now", conflict.saved]] as const).map(([choice, label, value]) => <label key={choice} className="flex min-h-11 items-center gap-2 rounded-md border px-3 py-2">
        <input type="radio" name={`conflict-${conflict.key}`} className="!min-h-0 h-4 w-4 shrink-0" checked={choices[conflict.key] === choice} onChange={() => onChoose(conflict.key, choice)} />
        <span className="min-w-0 break-words"><span className="text-muted-foreground">{label}: </span>{value || "Empty"}</span>
      </label>)}
    </fieldset>)}
  </section>;
}
