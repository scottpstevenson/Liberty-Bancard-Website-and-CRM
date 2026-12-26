import type { ReactNode } from "react";
import { TableCell, TableHead } from "@/components/ui/table";
import { formatAge, formatBusinessDateTime, formatPhone, NOT_RECORDED } from "@shared/crm-format";

/** Who asked, for what volume, from where, who owns it and how long it has waited: the same facts in every request list. */
export interface RequestFactsRow {
  contactName: string | null; businessName: string | null; phone: string | null; email: string | null;
  statedVolume: string | null; source: string; owner: string | null; createdAt: string;
}

const COLUMNS = [["Business and contact", "w-[21%]"], ["Phone and email", "w-[17%]"], ["Stated volume", "w-[14%] xl:w-[11%]"], ["Source", "hidden xl:table-cell xl:w-[11%]"], ["Owner", "w-[11%] xl:w-[9%]"], ["Received", "w-[8%]"]] as const;

function Line({ value, empty = NOT_RECORDED, strong = false }: { value: string | null; empty?: string; strong?: boolean }) {
  return <span title={value ?? undefined} className={`block truncate ${strong && value ? "font-medium" : value ? "" : "text-muted-foreground"}`}>{value ?? empty}</span>;
}

/** Two text lines beside a 44 px control: the control sets the row height, so the padding stays small. */
export const REQUEST_TABLE_CLASS = "table-fixed [&_td]:!py-1 [&_th]:!h-10 [&_th]:!min-h-0 [&_th]:!py-0";

export const RequestHeadCells = () => <>{COLUMNS.map(([label, width]) => <TableHead key={label} className={`${width} whitespace-nowrap`}>{label}</TableHead>)}</>;

export function RequestCells({ row, badges, note }: { row: RequestFactsRow; badges?: ReactNode; note?: ReactNode }) {
  return (
    <>
      <TableCell className="text-sm">
        <Line value={row.businessName} empty="Business not recorded" strong />
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1"><div className="min-w-0 max-w-full"><Line value={row.contactName} empty="Contact not recorded" /></div>{badges}</div>
      </TableCell>
      <TableCell className="text-sm"><Line value={row.phone ? formatPhone(row.phone) : null} empty="No phone" /><Line value={row.email} empty="No email" /></TableCell>
      <TableCell className="text-sm"><span className={`block break-words ${row.statedVolume ? "" : "text-muted-foreground"}`} title={row.statedVolume ?? undefined}>{row.statedVolume ?? NOT_RECORDED}</span></TableCell>
      <TableCell className="hidden text-sm xl:table-cell"><span className="line-clamp-2" title={row.source}>{row.source}</span></TableCell>
      <TableCell className="text-sm"><Line value={row.owner} empty="Unassigned" /></TableCell>
      <TableCell className="text-sm"><span className="block" title={formatBusinessDateTime(row.createdAt)}>{formatAge(row.createdAt)} ago</span>{note}</TableCell>
    </>
  );
}

/** The same facts on a phone: identity first, then one labelled line each. */
export function RequestCardFacts({ row, badges }: { row: RequestFactsRow; badges?: ReactNode }) {
  const facts: ReadonlyArray<readonly [string, string | null]> = [
    ["Phone", row.phone ? formatPhone(row.phone) : null], ["Email", row.email], ["Stated volume", row.statedVolume], ["Source", row.source], ["Owner", row.owner ?? "Unassigned"],
  ];
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words font-medium">{row.businessName ?? "Business not recorded"}</p>
          <p className="break-words text-sm text-muted-foreground">{row.contactName ?? "Contact not recorded"}</p>
        </div>
        <span className="shrink-0 text-sm text-muted-foreground" title={`Received ${formatBusinessDateTime(row.createdAt)}`}>{formatAge(row.createdAt)} ago</span>
      </div>
      {badges && <div className="flex flex-wrap gap-1.5">{badges}</div>}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-sm">
        {facts.map(([label, value]) => <div key={label} className="contents"><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value ?? NOT_RECORDED}</dd></div>)}
      </dl>
    </div>
  );
}
