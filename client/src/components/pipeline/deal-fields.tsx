import { useId, useState } from "react";
import { Building2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCompanySearch } from "@/hooks/use-company-search";
import { monthlyVolumeAmount, parseMonthlyVolume } from "@shared/deal-summary";
import { volumeBandLabel } from "@shared/public-inquiry";

/** Stored volume in the form a person types it. Older free text that is not an amount is shown as it was saved. */
export function volumeInputValue(stored: string | number | null | undefined): string {
  if (stored === null || stored === undefined || stored === "") return "";
  const amount = monthlyVolumeAmount(stored);
  return amount === null ? String(stored) : amount.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** The one monthly volume input: New Deal, Edit lead, the deal record, the contact's deal form and the phone screens. */
export function MonthlyVolumeField({ value, onChange, disabled, statedVolumeBand, testId = "input-deal-monthly-volume", className }: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  /** The visitor's answer on the website request, shown so the rep can confirm or replace it. */
  statedVolumeBand?: string | null;
  testId?: string;
  className?: string;
}) {
  const id = useId();
  const [touched, setTouched] = useState(false);
  const parsed = parseMonthlyVolume(value);
  const stated = volumeBandLabel(statedVolumeBand ?? undefined);
  const error = touched && !parsed.ok ? parsed.message : null;
  return (
    <div className={className}>
      <Label htmlFor={id}>Monthly volume</Label>
      <div className="relative mt-1.5">
        <span aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
        <Input id={id} type="text" inputMode="decimal" autoComplete="off" className="pl-7" value={value} disabled={disabled} placeholder="e.g. 42,000"
          aria-invalid={error ? true : undefined} aria-describedby={`${id}-help`} data-testid={testId}
          onChange={(event) => onChange(event.target.value)} onBlur={() => setTouched(true)} />
      </div>
      <p id={`${id}-help`} className={`mt-1 text-xs ${error ? "text-destructive" : "text-muted-foreground"}`} role={error ? "alert" : undefined}>
        {error ?? (stated ? `Stated volume on the website request: ${stated}. Enter a number once you have confirmed it.` : "Card sales in a typical month. Leave blank if you do not know it.")}
      </p>
    </div>
  );
}

export type LinkedCompany = { id: number; name: string };

/** For a dialog that holds a picker: Escape closes the open picker first, and the dialog only when none is open. */
export const keepDialogForPicker = (event: KeyboardEvent) => {
  if ((event.target as Element | null)?.closest?.("[data-inline-picker]")) event.preventDefault();
};

/** Searchable company picker. The results open in place, so it also works inside a dialog without opening a second one. */
export function DealCompanyPicker({ value, onChange, disabled, testId = "deal-company", showName = true }: {
  value: LinkedCompany | null;
  onChange: (value: LinkedCompany | null) => void;
  disabled?: boolean;
  testId?: string;
  /** Off where the page already shows the company's name next to the picker. */
  showName?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const search = useCompanySearch({ enabled: open, query });
  if (!open) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {showName && value && <span className="min-w-0 truncate text-sm" title={value.name}>{value.name}</span>}
        <Button type="button" size="sm" variant="outline" disabled={disabled} data-testid={`${testId}-open`} onClick={() => { setQuery(""); setOpen(true); }}>
          <Building2 className="h-4 w-4" aria-hidden="true" />{value ? "Change company" : "Link a company"}
        </Button>
        {value && <Button type="button" size="sm" variant="ghost" disabled={disabled} data-testid={`${testId}-clear`} onClick={() => onChange(null)}>Remove link</Button>}
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-md border p-2" data-testid={`${testId}-picker`} data-inline-picker
      onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}>
      <div className="flex gap-2">
        <Input id={id} autoFocus aria-label="Search companies" placeholder="Search by company name" value={query} disabled={disabled}
          data-testid={`${testId}-search`} onChange={(event) => setQuery(event.target.value)} />
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {search.status === "error" ? (
        <p role="alert" className="text-sm">Companies could not be loaded. <Button type="button" size="sm" variant="outline" onClick={search.retry}>Try again</Button></p>
      ) : search.status !== "ready" ? (
        <p role="status" className="flex items-center gap-2 p-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />Searching companies</p>
      ) : search.items.length === 0 ? (
        <p role="status" className="p-2 text-sm text-muted-foreground">
          {search.settledQuery ? `No company you can open matches "${search.settledQuery}". Check the spelling, or add it on the Companies page first.` : "There are no companies you can link yet. Add one on the Companies page first."}
        </p>
      ) : (
        <ul className="max-h-52 overflow-y-auto" aria-label="Matching companies">
          {search.items.map((company) => (
            <li key={company.id}>
              <button type="button" className="flex min-h-11 w-full flex-col justify-center rounded px-2 py-1 text-left text-sm hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"
                data-testid={`${testId}-option-${company.id}`}
                onClick={() => { onChange({ id: company.id, name: company.legalName }); setOpen(false); }}>
                <span className="break-words">{company.legalName}</span>
                {company.dba && company.dba !== company.legalName && <span className="text-xs text-muted-foreground">Trades as {company.dba}</span>}
              </button>
            </li>
          ))}
          {search.hasMore && (
            <li><Button type="button" variant="ghost" size="sm" disabled={search.loadingMore} onClick={search.loadMore}>
              {search.loadingMore ? "Loading" : search.moreError ? "Could not load more. Try again" : "Show more"}
            </Button></li>
          )}
        </ul>
      )}
    </div>
  );
}
