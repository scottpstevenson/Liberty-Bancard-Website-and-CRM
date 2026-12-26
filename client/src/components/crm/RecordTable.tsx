import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { ArrowDown, ArrowUp, ChevronsUpDown } from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";
import type { ColumnSort } from "@shared/crm-list-filters";

export type RecordColumn<T> = {
  key: string;
  label: ReactNode;
  /** Used beside the value on a phone card and for screen readers. */
  name: string;
  /** Share of the table width; the table never becomes wider than its page. */
  width: string;
  cell: (row: T) => ReactNode;
  align?: "right";
  /** Left out of the table between a phone and 1200 px, where every column would be cut short. */
  wideOnly?: boolean;
  /** Leave an empty fact off the phone card instead of printing a blank line. */
  cardHidden?: (row: T) => boolean;
  /** Makes the heading a sort button. The page orders the whole list by this name; the table only shows the choice. */
  sortKey?: string;
};
type Selection<T> = {
  selected: (row: T) => boolean;
  onToggle: (row: T, event: MouseEvent) => void;
  allSelected: boolean;
  onToggleAll: () => void;
  label: (row: T) => string;
  testId?: (row: T) => string;
  allTestId?: string;
};

/** Enough room beside the side menu for a full set of columns. */
function useWide() {
  const query = "(min-width: 1200px)", [wide, setWide] = useState(() => typeof window === "undefined" || !window.matchMedia || window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia?.(query);
    if (!media) return;
    const read = () => setWide(media.matches);
    read();
    media.addEventListener("change", read);
    return () => media.removeEventListener("change", read);
  }, []);
  return wide;
}

/** One line, cut with an ellipsis; the full value is the tooltip. */
export function Line({ children, title, muted, className }: { children: ReactNode; title?: string; muted?: boolean; className?: string }) {
  return <span title={title ?? (typeof children === "string" ? children : undefined)} className={cn("block truncate", muted && "text-xs text-muted-foreground", className)}>{children}</span>;
}

/** A heading that sorts. The arrow of the sorted column always shows; the others show on hover and focus. */
/** The heading just used. The table is replaced while the new order loads, so the keyboard returns to it when the rows arrive. */
let usedHeading: string | null = null;
function SortHeading({ label, active, onClick, testId }: { label: ReactNode; active: "asc" | "desc" | null; onClick: () => void; testId: string }) {
  const Arrow = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ChevronsUpDown;
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (usedHeading !== testId) return;
    usedHeading = null;
    if (document.activeElement === document.body) button.current?.focus({ preventScroll: true });
  }, [testId]);
  return <button ref={button} type="button" onClick={() => { usedHeading = testId; onClick(); }} data-testid={testId} className={cn("group -mx-1 inline-flex h-10 max-lg:h-11 max-w-full items-center gap-1 rounded-sm px-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", active && "text-foreground")}>
    <span className="truncate">{label}</span><Arrow aria-hidden="true" className={cn("h-3.5 w-3.5 shrink-0", !active && "hidden group-hover:block group-focus-visible:block")} /></button>;
}

/** Contacts, Leads and Companies: two-line rows of 56 px on a desk, cards on a phone. A click on a row opens its record; links, boxes and menus keep their own click. */
export function RecordTable<T extends { id: number | string }>({ caption, columns: allColumns, rows, onOpen, actions, selection, rowTestId, testId, rowClassName, sort, onSort, compact }: {
  caption: string;
  /** The first column names the record and becomes the card title. */
  columns: RecordColumn<T>[];
  rows: T[];
  onOpen: (row: T) => void;
  actions?: (row: T) => ReactNode;
  selection?: Selection<T>;
  rowTestId?: (row: T) => string;
  testId?: string;
  rowClassName?: (row: T) => string | undefined;
  sort?: ColumnSort | null;
  onSort?: (sort: ColumnSort) => void;
  /** One short line for each record on a phone, in place of a card with every column. */
  compact?: (row: T) => ReactNode;
}) {
  const mobile = useIsMobile(), wide = useWide(), columns = mobile || wide ? allColumns : allColumns.filter((column) => !column.wideOnly);
  const open = (row: T) => (event: MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    // A menu or dialog drawn elsewhere on the page still bubbles here through React.
    if (!event.currentTarget.contains(target) || target.closest("a,button,input,select,textarea,label,summary,[role=checkbox],[role=menuitem]")) return;
    if (window.getSelection()?.toString()) return;
    onOpen(row);
  };
  const box = (row: T) => selection && <label className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center">
    <Checkbox checked={selection.selected(row)} onClick={(event) => selection.onToggle(row, event)} aria-label={`Select ${selection.label(row)}`} data-testid={selection.testId?.(row)} />
  </label>;
  if (mobile && compact) return <ul className="divide-y rounded-lg border bg-card" aria-label={caption} data-testid={testId}>{rows.map((row) => <li key={row.id} onClick={open(row)} data-testid={rowTestId?.(row)} className={cn("flex items-center gap-1 py-1.5 pl-3 pr-1", rowClassName?.(row))}>
    {box(row)}<div className="min-w-0 flex-1">{compact(row)}</div>{actions?.(row)}
  </li>)}</ul>;
  if (mobile) {
    const [title, ...facts] = columns;
    return <ul className="space-y-2" aria-label={caption} data-testid={testId}>{rows.map((row) => <li key={row.id} onClick={open(row)} data-testid={rowTestId?.(row)} className={cn("rounded-lg border bg-card p-3", rowClassName?.(row))}>
      <div className="flex items-start gap-2">
        {box(row)}
        <div className="min-w-0 flex-1 self-center text-base font-medium">{title.cell(row)}</div>
        {actions?.(row)}
      </div>
      <dl className="mt-2 grid items-baseline grid-cols-[minmax(84px,auto)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {facts.filter((column) => !column.cardHidden?.(row)).map((column) => <div key={column.key} className="contents"><dt className="text-muted-foreground">{column.name}</dt><dd className="min-w-0">{column.cell(row)}</dd></div>)}
      </dl>
    </li>)}</ul>;
  }
  // Whatever is on show shares the space beside the tick box and the menu, so nothing is lost to a hidden column.
  const total = columns.reduce((sum, column) => sum + parseFloat(column.width), 0), room = 100 * (1 - ((selection ? 48 : 0) + (actions ? 60 : 0)) / (wide ? 1090 : 720));
  const pad = wide ? "px-3" : "px-2";
  return <div className="rounded-lg border bg-card" data-testid={testId}>
    <table className="w-full table-fixed text-sm">
      <caption className="sr-only">{caption}</caption>
      <colgroup>{selection && <col style={{ width: 48 }} />}{columns.map((column) => <col key={column.key} style={{ width: `${((parseFloat(column.width) / total) * room).toFixed(2)}%` }} />)}{actions && <col style={{ width: 60 }} />}</colgroup>
      <thead className="bg-muted/50 text-left text-xs text-muted-foreground"><tr className="h-10">
        {selection && <th scope="col" className="!p-0"><label className="flex min-h-10 cursor-pointer items-center justify-center"><Checkbox checked={selection.allSelected} onClick={selection.onToggleAll} aria-label="Select every row on this page" data-testid={selection.allTestId} /></label></th>}
        {columns.map((column) => <th key={column.key} scope="col" data-column={column.key} aria-sort={onSort && column.sortKey ? (sort && sort.field === column.sortKey ? (sort.direction === "asc" ? "ascending" : "descending") : "none") : undefined} className={cn("truncate !py-0 font-medium", pad, column.align === "right" && "text-right")}>
          {onSort && column.sortKey ? <SortHeading label={column.label} active={sort && sort.field === column.sortKey ? sort.direction : null} onClick={() => onSort({ field: column.sortKey!, direction: sort && sort.field === column.sortKey && sort.direction === "asc" ? "desc" : "asc" })} testId={`sort-${column.key}`} /> : column.label}</th>)}
        {actions && <th scope="col" className="px-2 !py-0 font-medium"><span className="sr-only">Actions</span></th>}
      </tr></thead>
      <tbody>{rows.map((row) => <tr key={row.id} onClick={open(row)} data-testid={rowTestId?.(row)} className={cn("h-14 cursor-pointer border-t hover:bg-muted/50", rowClassName?.(row))}>
        {selection && <td className="!p-0">{box(row)}</td>}
        {columns.map((column) => <td key={column.key} data-column={column.key} className={cn("overflow-hidden !py-0", pad, column.align === "right" && "text-right tabular-nums")}>{column.cell(row)}</td>)}
        {actions && <td className="px-2 !py-0 text-right">{actions(row)}</td>}
      </tr>)}</tbody>
    </table>
  </div>;
}
