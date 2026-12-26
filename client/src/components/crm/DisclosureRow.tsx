import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";

/**
 * A two-line list row that opens in place for the rest of the record. Use it inside a <ul> wherever a wide table does not
 * fit, so a phone shows many rows at once and nothing is left out.
 */
export function DisclosureRow({ title, meta, value, valueNote, children, testId, open, onToggle }: {
  title: ReactNode; meta?: ReactNode; value?: ReactNode; valueNote?: ReactNode; children: ReactNode; testId?: string; open?: boolean;
  /** Called when the row opens or closes, for a row that loads its detail only when asked. */
  onToggle?: (open: boolean) => void;
}) {
  return (
    <li data-testid={testId}>
      <details className="group/row" open={open || undefined} onToggle={onToggle && (event => onToggle(event.currentTarget.open))}>
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-sm [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{title}</span>
            {meta && <span className="block truncate text-xs text-muted-foreground">{meta}</span>}
          </span>
          {(value !== undefined || valueNote) && <span className="shrink-0 text-right">
            {value !== undefined && <span className="block font-medium tabular-nums">{value}</span>}
            {valueNote && <span className="block text-xs text-muted-foreground">{valueNote}</span>}
          </span>}
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open/row:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        </summary>
        <div className="space-y-3 pb-4 text-sm">{children}</div>
      </details>
    </li>
  );
}

/** Label and value pairs inside an open row. Pairs with nothing to show are left out. */
export function DetailList({ items }: { items: ReadonlyArray<readonly [label: string, value: ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-2">
      {items.filter(([, value]) => value !== null && value !== undefined && value !== "").map(([label, value]) => (
        <div key={label} className="min-w-0"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></div>
      ))}
    </dl>
  );
}
