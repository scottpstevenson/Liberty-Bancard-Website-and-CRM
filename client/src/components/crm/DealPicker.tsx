import { useId, useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export type DealChoice = { id: number; name: string; stage: string };

/** Names of the deals this person may see, for showing a deal by name and for choosing one. */
export function useDealNames(enabled = true) {
  return useCrmQuery<DealChoice[]>({
    queryKey: ["/api/deals", { limit: 2000, use: "names" }],
    enabled,
    staleTime: 60_000,
    queryFn: async ({ signal }) => {
      const body = await (await apiRequest("GET", "/api/deals?limit=2000", undefined, undefined, signal)).json() as { data?: Array<{ id: number; name: string | null; stage: string; title?: string | null; companyName?: string | null; contactName?: string | null }> };
      if (!Array.isArray(body.data)) throw new Error("Deals could not be read.");
      return body.data.map(d => ({ id: d.id, name: d.name?.trim() || d.title?.trim() || d.companyName?.trim() || d.contactName?.trim() || "Deal without a name", stage: d.stage }));
    },
  });
}

export function DealPicker({ value, onChange, label = "Deal", testId = "deal-picker" }: { value: number | null; onChange: (id: number | null) => void; label?: string; testId?: string }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const deals = useDealNames();
  const chosen = deals.data?.find(d => d.id === value);
  if (value) return (
    <div className="space-y-2"><Label>{label}</Label>
      <div className="flex min-h-11 items-center justify-between gap-2 rounded-md border px-3">
        <span className="min-w-0 break-words py-1" title={chosen?.name}>{chosen?.name ?? "Selected deal"}</span>
        <Button type="button" variant="ghost" className="min-h-11" onClick={() => onChange(null)} data-testid={`${testId}-clear`}>Change</Button>
      </div>
    </div>);
  const term = search.trim().toLowerCase();
  const matches = (deals.data ?? []).filter(d => !term || d.name.toLowerCase().includes(term));
  return (
    <div className="space-y-2"><Label htmlFor={id}>{label}</Label>
      <Input id={id} className="min-h-11 text-base" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search by deal name" autoComplete="off" data-testid={`${testId}-search`} />
      {deals.isError ? <p className="text-sm" role="alert">Deals could not be loaded. <button type="button" className="min-h-11 underline" onClick={() => void deals.refetch()}>Try again</button></p>
        : deals.isPending ? <p className="text-sm text-muted-foreground" role="status">Loading deals…</p>
        : <div className="max-h-48 overflow-y-auto rounded-md border">
          {matches.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No deal has that name.</p> : matches.slice(0, 30).map(d => (
            <button key={d.id} type="button" className="flex min-h-11 w-full items-center justify-between gap-3 px-3 text-left text-sm hover:bg-muted" onClick={() => onChange(d.id)} data-testid={`${testId}-option-${d.id}`}>
              <span className="min-w-0 break-words py-1">{d.name}</span><span className="shrink-0 text-xs text-muted-foreground">{d.stage}</span>
            </button>))}
          {matches.length > 30 && <p className="border-t p-3 text-xs text-muted-foreground">Showing 30 of {matches.length.toLocaleString("en-US")}. Type more of the name.</p>}
        </div>}
    </div>);
}
