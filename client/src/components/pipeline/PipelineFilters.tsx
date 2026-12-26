import { industryName } from "@shared/industries";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DealRow } from "@/lib/save-deal";
import { monthlyVolumeAmount, wonDealGaps } from "@shared/deal-summary";
import { useId, type ReactNode } from "react";

/** The filters a person can combine with "match all" or "match any". Owner, search and the archive scope always apply on top. */
export type DealFilterState = {
  match: "all" | "any";
  vertical: string;
  offerPath: string;
  unassigned: boolean;
  noFollowUp: boolean;
  missingRecord: boolean;
  volume: "all" | "recorded" | "missing";
};
export const NO_DEAL_FILTERS: DealFilterState = { match: "all", vertical: "", offerPath: "", unassigned: false, noFollowUp: false, missingRecord: false, volume: "all" };

/** The chosen filters as tests on one deal. Vertical matches the deal or its contact, the same as the server filter. */
export function dealFilterCriteria(filters: DealFilterState): Array<(deal: DealRow) => boolean> {
  return [
    ...(filters.vertical ? [(deal: DealRow) => [deal.vertical, deal.contactVertical].some(saved => !!saved && industryName(saved) === industryName(filters.vertical))] : []),
    ...(filters.offerPath ? [(deal: DealRow) => deal.offerPath === filters.offerPath] : []),
    ...(filters.unassigned ? [(deal: DealRow) => !deal.owner?.trim()] : []),
    ...(filters.noFollowUp ? [(deal: DealRow) => !deal.nextFollowUp] : []),
    ...(filters.missingRecord ? [(deal: DealRow) => wonDealGaps(deal).length > 0] : []),
    ...(filters.volume !== "all" ? [(deal: DealRow) => (monthlyVolumeAmount(deal.totalVolume) !== null) === (filters.volume === "recorded")] : []),
  ];
}

/** One labelled choice list. An empty value means "nothing chosen" and shows `empty`. */
export function SelectField({ label, value, onChange, options, empty, testId, disabled, ariaLabel, hideLabel }: {
  label: string; value: string; onChange: (value: string) => void; options: ReadonlyArray<{ value: string; label: string }>;
  /** Shown for "nothing chosen". Leave out when the field cannot be cleared. */
  empty?: string; testId?: string; disabled?: boolean; ariaLabel?: string; hideLabel?: boolean;
}) {
  const id = useId();
  // A saved value that is no longer offered still shows, so the record never looks blank.
  const choices = value && !options.some((option) => option.value === value) ? [{ value, label: value }, ...options] : options;
  return (
    <div className="min-w-0 space-y-1.5">
      {!hideLabel && <Label htmlFor={id}>{label}</Label>}
      <Select value={value || (empty === undefined ? undefined : NOTHING)} onValueChange={(next) => onChange(next === NOTHING ? "" : next)} disabled={disabled}>
        <SelectTrigger id={id} aria-label={ariaLabel ?? label} data-testid={testId}><SelectValue placeholder="Not assigned" /></SelectTrigger>
        <SelectContent>
          {empty !== undefined && <SelectItem value={NOTHING}>{empty}</SelectItem>}
          {choices.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}
const NOTHING = "__none__";
export const asOptions = (values: readonly string[]) => values.map((value) => ({ value, label: value }));

export function FiltersButton({ activeCount, onClear, children, compact }: { activeCount: number; onClear: () => void; children: ReactNode; compact?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={compact ? "shrink-0 px-3" : "shrink-0"} data-testid="button-pipeline-filters" aria-label={activeCount ? `Filters, ${activeCount} active` : "Filters"}>
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />Filters
          {activeCount > 0 && <span className="rounded-full bg-primary px-1.5 text-xs tabular-nums text-primary-foreground" data-testid="text-active-filter-count">{activeCount}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex max-h-[min(600px,70dvh)] w-[min(420px,calc(100vw-2rem))] flex-col p-0" data-testid="pipeline-filters">
        <div className="space-y-4 overflow-y-auto p-4">{children}</div>
        <div className="border-t p-3">
          <Button variant="outline" className="w-full" disabled={!activeCount} onClick={onClear} data-testid="button-clear-pipeline-filters">Clear filters</Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
