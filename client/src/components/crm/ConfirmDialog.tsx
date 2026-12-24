import type { ReactNode } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

/** One question, what will happen, and two buttons. Stays open with the reason when the server refuses. */
export function ConfirmDialog({ open, title, description, children, confirmLabel, cancelLabel = "Cancel", destructive = false, busy = false, disabled = false, problem, onConfirm, onClose, testId }: {
  open: boolean; title: string; description: string; children?: ReactNode; confirmLabel: string; cancelLabel?: string; destructive?: boolean;
  busy?: boolean; disabled?: boolean; problem?: string; onConfirm: () => void; onClose: () => void; testId?: string;
}) {
  return <AlertDialog open={open} onOpenChange={next => { if (!next && !busy) onClose(); }}>
    <AlertDialogContent data-testid={testId} aria-busy={busy}>
      <AlertDialogHeader className="text-left">
        <AlertDialogTitle className="break-words">{title}</AlertDialogTitle>
        <AlertDialogDescription>{description}</AlertDialogDescription>
      </AlertDialogHeader>
      {children}
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <AlertDialogFooter className="crm-dialog-footer gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={onClose}>{cancelLabel}</Button>
        <Button type="button" variant={destructive ? "destructive" : "default"} disabled={busy || disabled} onClick={onConfirm} data-testid={testId ? `${testId}-confirm` : undefined}>{busy ? "Working…" : confirmLabel}</Button>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
