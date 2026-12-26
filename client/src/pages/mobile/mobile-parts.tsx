import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check, ChevronLeft, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { mayDiscard } from "@/lib/discard-changes";
import { apiRequest } from "@/lib/queryClient";
import { formatPhone } from "@shared/crm-format";

/** The top of a phone page. Leaves room on the right for the profile button, which sits over every page. */
export function MobileHeader({ title, back, onBack, action, children }: {
  title: string; back?: string; onBack?: () => void; action?: ReactNode; children?: ReactNode;
}) {
  return (
    <div className="sticky top-0 z-10 border-b bg-background px-4 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
      <div className="flex min-h-11 items-center gap-2 pr-14">
        {onBack && <button type="button" onClick={onBack} aria-label={`Back to ${back}`} title={`Back to ${back}`} className="-ml-3 flex h-11 w-11 shrink-0 items-center justify-center" data-testid="button-mobile-back"><ChevronLeft className="h-5 w-5" aria-hidden="true" /></button>}
        <h1 className="min-w-0 flex-1 text-xl font-bold">{title}</h1>
        {action}
      </div>
      {children}
    </div>
  );
}

/** Forms on the phone: title, scrolling body, and Cancel and Save that stay in view. Asks before typed text is thrown away. */
export function MobileSheet({ open, onClose, title, description, children, dirty = false, busy = false, error, saveLabel, busyLabel, saveDisabled = false, onSave, saveTestId, testId }: {
  open: boolean; onClose: () => void; title: string; description?: string; children: ReactNode; dirty?: boolean; busy?: boolean; error?: string;
  saveLabel?: string; busyLabel?: string; saveDisabled?: boolean; onSave?: () => void; saveTestId?: string; testId?: string;
}) {
  const close = () => { if (!busy && mayDiscard(dirty)) onClose(); };
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="flex max-h-[92dvh] flex-col gap-0 overflow-hidden p-0" data-testid={testId} {...(description ? {} : { "aria-describedby": undefined })}>
        <DialogHeader className="min-h-16 shrink-0 justify-center border-b px-4 py-3 pr-14 text-left">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">{children}</div>
        <div className="shrink-0 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {error && <p className="mb-2 text-sm text-destructive" role="alert">{error}</p>}
          <div className={onSave ? "grid grid-cols-2 gap-2" : ""}>
            <Button type="button" variant="outline" className="min-h-11 w-full" disabled={busy} onClick={close}>{onSave ? "Cancel" : "Close"}</Button>
            {onSave && <Button type="button" className="min-h-11" disabled={saveDisabled || busy} onClick={onSave} data-testid={saveTestId}>{busy ? busyLabel ?? "Saving…" : saveLabel}</Button>}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** One of several answers, each a full-width button. */
export function ChoiceList<T extends string>({ label, value, onChange, options, testId }: {
  label: string; value: T | ""; onChange: (value: T) => void; options: ReadonlyArray<{ value: T; label: string; hint?: string }>; testId: (value: T) => string;
}) {
  const id = useId();
  return (
    <div role="radiogroup" aria-labelledby={id}>
      <p id={id} className="mb-1.5 text-sm font-medium">{label}</p>
      <div className="divide-y rounded-lg border">
        {options.map((option) => (
          <button key={option.value} type="button" role="radio" aria-checked={value === option.value} data-testid={testId(option.value)} onClick={() => onChange(option.value)}
            className={`flex min-h-11 w-full items-center gap-3 px-3 py-2 text-left text-sm first:rounded-t-lg last:rounded-b-lg ${value === option.value ? "bg-muted font-medium" : ""}`}>
            <span aria-hidden="true" className={`h-4 w-4 shrink-0 rounded-full border-2 ${value === option.value ? "border-[5px] border-primary" : "border-muted-foreground"}`} />
            <span className="min-w-0">{option.label}{option.hint && <span className="line-clamp-2 block text-xs font-normal text-muted-foreground">{option.hint}</span>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export const contactName = (contact: any): string =>
  `${contact?.firstName || ""} ${contact?.lastName || ""}`.trim() || contact?.companyName || "Name not recorded";

/** Finds a contact by searching every contact this person can open, not just the ones already on screen. */
export function MobileContactPicker({ label, value, onChange, testId, disabled = false }: {
  label: string; value: any | null; onChange: (contact: any | null) => void; testId: string; disabled?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState("");
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const cleared = useRef(false);
  useEffect(() => { const timer = setTimeout(() => setSearch(text.trim()), 300); return () => clearTimeout(timer); }, [text]);
  useEffect(() => { if (!value && cleared.current) { cleared.current = false; input.current?.focus(); } }, [value]);
  const found = useCrmQuery<{ data: any[] }>({
    queryKey: ["/api/contacts", { search, picker: true }], enabled: !value && search.length > 0, staleTime: 30_000,
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/contacts?search=${encodeURIComponent(search)}&limit=10`, undefined, undefined, signal)).json(),
  });
  const rows = found.data?.data ?? [];

  if (value) {
    const detail = [value.companyName !== contactName(value) && value.companyName, value.phone && formatPhone(value.phone)].filter(Boolean).join(", ");
    return (
      <div>
        <p className="mb-1.5 text-sm font-medium">{label}</p>
        <div className="flex min-h-11 items-center gap-2 rounded-lg border pl-3" data-testid={testId}>
          <span className="min-w-0 flex-1 py-1.5 text-sm"><span className="block truncate font-medium">{contactName(value)}</span>
            {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}</span>
          {!disabled && <button type="button" aria-label={`Choose someone other than ${contactName(value)}`} data-testid={`${testId}-clear`} onClick={() => { cleared.current = true; setText(""); setSearch(""); onChange(null); }}
            className="flex h-11 w-11 shrink-0 items-center justify-center text-muted-foreground"><X className="h-4 w-4" aria-hidden="true" /></button>}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="relative">
        <Input ref={input} id={id} data-testid={testId} value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, company, phone or email" autoComplete="off" disabled={disabled} />
        {found.isFetching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden="true" />}
      </div>
      {found.isError && <p className="text-sm" role="alert">Contacts could not be searched. <button type="button" className="min-h-11 font-medium underline" onClick={() => void found.refetch()}>Try again</button></p>}
      {search && found.data && (rows.length ? (
        <ul className="max-h-56 overflow-y-auto rounded-md border" aria-label="Matching contacts">
          {rows.map((contact) => (
            <li key={contact.id}>
              <button type="button" data-testid={`${testId}-option-${contact.id}`} onClick={() => onChange(contact)} className="flex min-h-11 w-full flex-col justify-center px-3 py-1.5 text-left text-sm active:bg-muted">
                <span className="font-medium">{contactName(contact)}</span>
                {contact.companyName && contact.companyName !== contactName(contact) && <span className="text-xs text-muted-foreground">{contact.companyName}</span>}
              </button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted-foreground" role="status">No contact you can open matches "{search}".</p>)}
    </div>
  );
}

/** The round "mark complete" button beside a task: a 44px target around a smaller circle with a check in it. */
export function CompleteButton({ label, onClick, disabled, done = false, overdue = false, testId }: {
  label: string; onClick: () => void; disabled?: boolean; done?: boolean; overdue?: boolean; testId: string;
}) {
  return (
    <button type="button" data-testid={testId} aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full active:bg-muted disabled:opacity-60">
      <span aria-hidden="true" className={`flex h-6 w-6 items-center justify-center rounded-full border-2 ${done ? "border-primary bg-primary text-primary-foreground" : overdue ? "border-destructive text-destructive" : "border-muted-foreground text-muted-foreground"}`}>
        <Check className="h-3.5 w-3.5" />
      </span>
    </button>
  );
}
