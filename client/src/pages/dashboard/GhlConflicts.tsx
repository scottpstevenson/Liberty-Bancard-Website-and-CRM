import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { ReadAge, ReadProblem } from "@/components/crm/ReadAge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { humanErrorMessage } from "@/lib/api-error";
import { apiRequest, queryClient } from "@/lib/queryClient";

type EnrichedConflict = {
  id: number;
  contactId: number | null;
  fieldName: string;
  internalValue: string | null;
  ghlValue: string | null;
  resolution: string;
  resolvedAt: string | null;
  createdAt: string | null;
  contactName: string;
  contactEmail: string;
  ownerContactName: string;
  ownerContactEmail: string;
  ghlId: string;
};

const RESOLUTION_LABELS: Record<string, string> = {
  pending: "Needs review",
  "kept-internal": "Current holder keeps it",
  "kept-ghl": "Belongs to the other contact",
  manual: "Handled another way",
};

/** GoHighLevel contacts claimed by two CRM contacts. A decision here is a record only; the server does not move the link. */
export default function GhlConflicts() {
  const { toast } = useToast();
  const [filter, setFilter] = useState<string>("pending");
  const list = useQuery<EnrichedConflict[]>({
    queryKey: ["/api/admin/ghl/identity-conflicts", filter],
    queryFn: async () => {
      const url = filter === "all" ? "/api/admin/ghl/identity-conflicts" : `/api/admin/ghl/identity-conflicts?resolution=${filter}`;
      return (await apiRequest("GET", url)).json();
    },
  });
  const resolve = useMutation({
    mutationFn: async ({ id, resolution }: { id: number; resolution: string }) => (await apiRequest("POST", `/api/admin/ghl/identity-conflicts/${id}/resolve`, { resolution })).json(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["/api/admin/ghl/identity-conflicts"] });
      toast({ title: "Decision recorded", description: "No GoHighLevel link was moved." });
    },
    onError: (error) => toast({ title: "Decision not recorded", description: humanErrorMessage(error), variant: "destructive" }),
  });
  const conflicts = list.data ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 md:p-6">
      <div>
        <PageTitle className="text-2xl font-semibold">GoHighLevel contact conflicts</PageTitle>
        <p className="mt-1 text-sm text-muted-foreground">Two CRM contacts claim the same GoHighLevel contact. Compare them and record who it belongs to.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Select value={filter} onValueChange={setFilter}>
          <SelectTrigger className="min-h-11 w-60 md:min-h-9" aria-label="Show conflicts" data-testid="select-conflict-filter"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(RESOLUTION_LABELS).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
        {list.data && <span className="text-sm text-muted-foreground">{plural(conflicts.length, "conflict")}</span>}
        {list.data && <ReadAge asOf={list.dataUpdatedAt} refreshing={list.isFetching} failed={list.isError} onRefresh={() => void list.refetch()} className="ml-auto" testId="conflicts-age" />}
      </div>

      {list.isLoading && <div className="space-y-3" role="status" aria-label="Loading conflicts">{[0, 1].map((n) => <Skeleton key={n} className="h-36 w-full" />)}</div>}
      {list.isError && !list.data && <ReadProblem error={list.error} subject="The conflict list" onRetry={() => void list.refetch()} retrying={list.isFetching} testId="conflicts-problem" />}
      {list.data && conflicts.length === 0 && (
        <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground" data-testid="conflicts-empty">
          {filter === "pending" ? "No conflicts need review. One appears here when two contacts claim the same GoHighLevel contact." : "No conflicts have this decision."}
        </p>
      )}

      <ul className="space-y-3">
        {conflicts.map((c) => (
          <li key={c.id} className="space-y-3 rounded-lg border p-4" data-testid={`card-conflict-${c.id}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-medium" data-testid={`text-conflict-contact-${c.id}`}>{c.contactName}</h2>
              <Badge variant={c.resolution === "pending" ? "destructive" : "outline"}>{RESOLUTION_LABELS[c.resolution] ?? "Decided"}</Badge>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-muted-foreground">Asking for the link</dt>
                <dd className="break-words">{c.contactName}{c.contactEmail ? `, ${c.contactEmail}` : ""}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-muted-foreground">Holds the link now</dt>
                <dd className="break-words">{c.ownerContactName}{c.ownerContactEmail ? `, ${c.ownerContactEmail}` : ""}</dd>
              </div>
            </dl>
            <p className="text-xs text-muted-foreground">
              Found {formatBusinessDateTime(c.createdAt)}{c.resolution !== "pending" && c.resolvedAt ? `. Decided ${formatBusinessDateTime(c.resolvedAt)}` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {c.resolution === "pending" && ([["kept-internal", "Current holder keeps it", "keep-internal"], ["kept-ghl", `It belongs to ${c.contactName}`, "keep-ghl"], ["manual", "Handled another way", "mark-manual"]] as const).map(([value, label, id]) => (
                <Button key={value} size="sm" variant="outline" className="h-auto min-h-11 whitespace-normal md:min-h-9" disabled={resolve.isPending} onClick={() => resolve.mutate({ id: c.id, resolution: value })} data-testid={`button-${id}-${c.id}`}>{label}</Button>
              ))}
              {c.ghlId && (
                <a href={`https://app.gohighlevel.com/contacts/${encodeURIComponent(c.ghlId)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm underline underline-offset-2 md:min-h-9" data-testid={`link-ghl-contact-${c.id}`}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />Open in GoHighLevel
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
      {conflicts.some((c) => c.resolution === "pending") && <p className="text-xs text-muted-foreground">A decision is kept as a record. To move the link itself, change it on the contact.</p>}
    </div>
  );
}
