import type { ReactNode } from "react";
import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp } from "lucide-react";
import { plural } from "@shared/crm-format";
import { cn } from "@/lib/utils";

/** attention = someone has to act. off = not set up or switched off on purpose, which is not a fault. unknown = could not be read. */
export type StatusTone = "attention" | "unknown" | "off" | "ok";
export type StatusItem = { id: string; label: string; tone: StatusTone; status: string; text?: ReactNode; href?: string; linkLabel?: string; action?: ReactNode; testId?: string };

const TONES: Record<StatusTone, { icon: typeof CheckCircle2; className: string }> = {
  attention: { icon: AlertTriangle, className: "text-amber-700 dark:text-amber-400" },
  unknown: { icon: CircleHelp, className: "text-muted-foreground" },
  off: { icon: CircleDashed, className: "text-muted-foreground" },
  ok: { icon: CheckCircle2, className: "text-green-700 dark:text-green-400" },
};
const ORDER: StatusTone[] = ["attention", "unknown", "off", "ok"];

/** "What needs me" in one sentence, counted from the rows below it, so the two can never disagree. */
export function statusHeadline(items: readonly Pick<StatusItem, "tone">[]): string {
  const attention = items.filter(item => item.tone === "attention").length, unknown = items.filter(item => item.tone === "unknown").length;
  if (attention) return `${plural(attention, "thing")} ${attention === 1 ? "needs" : "need"} your attention`;
  if (unknown) return `${plural(unknown, "check")} could not be read`;
  return "Nothing needs your attention";
}

export function StatusSummary({ items, headline, note, testId, label = "Status" }: { items: readonly StatusItem[]; headline?: string; note?: ReactNode; testId?: string; label?: string }) {
  const rows = [...items].sort((a, b) => ORDER.indexOf(a.tone) - ORDER.indexOf(b.tone));
  return <section aria-label={label} className="rounded-lg border bg-card" data-testid={testId}>
    <div className="px-4 py-3"><p className="text-base font-semibold" role="status">{headline ?? statusHeadline(items)}</p>{note && <div className="mt-0.5 text-sm text-muted-foreground">{note}</div>}</div>
    <ul className="divide-y border-t">{rows.map(item => {
      const { icon: Icon, className } = TONES[item.tone];
      return <li key={item.id} className="flex flex-wrap items-start gap-x-4 gap-y-1 px-4 py-2.5 text-sm" data-testid={item.testId} data-tone={item.tone}>
        <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", className)} aria-hidden="true" />
        <div className="min-w-0 flex-1 basis-48"><p><span className="font-medium">{item.label}</span>: <span className={item.tone === "attention" ? className : undefined}>{item.status}</span></p>{item.text && <div className="text-muted-foreground">{item.text}</div>}</div>
        {item.action ? <div className="max-md:pl-8">{item.action}</div> : (item.href && <Link href={item.href} className="inline-flex min-h-6 items-center font-medium text-primary underline underline-offset-4 max-md:min-h-11 max-md:pl-8">{item.linkLabel ?? `Open ${item.label}`}</Link>)}
      </li>;
    })}</ul>
  </section>;
}

/** Closed by default. The contents mount on first open, so a technical panel costs nothing until someone asks for it; keepMounted is for contents that must exist before that. */
export function TechnicalSection({ title = "Technical details", hint, children, testId, defaultOpen = false, keepMounted = false, className }: { className?: string; keepMounted?: boolean; title?: string; hint?: string; children: ReactNode; testId?: string; defaultOpen?: boolean }) {
  const [opened, setOpened] = useState(defaultOpen);
  return <details className={cn("rounded-lg border bg-card", className)} open={defaultOpen || undefined} data-testid={testId} onToggle={event => { if (event.currentTarget.open) setOpened(true); }}>
    <summary className="min-h-11 cursor-pointer px-4 py-3 text-sm font-medium">{title}{hint && <span className="font-normal text-muted-foreground"> {hint}</span>}</summary>
    {(opened || keepMounted) && <div className="space-y-4 border-t px-4 py-4">{children}</div>}
  </details>;
}
