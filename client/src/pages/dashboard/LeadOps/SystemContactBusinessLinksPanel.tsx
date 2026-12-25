import { humanErrorMessage } from "@/lib/api-error";
import { useState, type ReactNode } from "react";
import { plainLabel } from "@/lib/plain-label";
import { formatPhone, plural } from "@shared/crm-format";
import { Link } from "wouter";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const PATH = "/api/admin/contact-business-matches";

type LinkPreviewRow = {
  contactId: number;
  businessId: number | null;
  companyName: string | null;
  sourceLinkId: string | null;
  sourceEntityId: number | null;
  snapshotHash: string | null;
  reasons: string[];
  eligible: boolean;
  contactName?: string;
  contactEmail?: string;
  businessName?: string;
  businessWebsite?: string;
  businessLocation?: string;
  signals?: string[];
  contactPhone?: string;
  businessPhone?: string;
  matchBasis?: "corroborated" | "unique_company_name" | null;
};

type LinkPreview = {
  rows: LinkPreviewRow[];
  nextCursor: number | null;
  schemaReady: boolean;
  writes: 0;
  paidProviderCalls: 0;
};

export function SystemContactBusinessLinksPanel({ renderReview }: { renderReview: (contactId: number) => ReactNode }) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(0);
  const [history, setHistory] = useState<number[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [reviewRow, setReviewRow] = useState<LinkPreviewRow | null>(null);
  const preview = useQuery<LinkPreview>({
    queryKey: [PATH, "preview", cursor],
    queryFn: async () => (await apiRequest("GET", `${PATH}/preview?afterContactId=${cursor}&limit=25`)).json(),
    enabled: open,
    retry: false,
  });
  const chosen = (preview.data?.schemaReady ? preview.data.rows : []).filter((row) => selected.includes(row.contactId) && row.eligible
    && row.businessId != null && row.snapshotHash != null);
  const apply = useMutation({
    mutationFn: async () => (await apiRequest("POST", `${PATH}/confirm`, {
      items: chosen.map((row) => ({
        contactId: row.contactId,
        businessId: row.businessId,
        snapshotHash: row.snapshotHash,
      })),
    })).json() as Promise<{ outcomes: Array<{ status: string; code?: string }> }>,
    onSuccess: (result) => {
      const applied = result.outcomes.filter((item) => item.status === "applied").length;
      const replayed = result.outcomes.filter((item) => item.status === "replayed").length;
      const rejected = result.outcomes.filter((item) => item.status === "rejected");
      toast({
        title: `${applied} link${applied === 1 ? "" : "s"} recorded${replayed ? ` · ${replayed} already recorded` : ""}`,
        description: rejected.length
          ? `${rejected.length} could not be saved: ${[...new Set(rejected.map(item => plainLabel(item.code).toLowerCase()))].join(", ")}. Refresh and look at those again.`
          : "Nothing was sent.",
        variant: rejected.length && applied === 0 && replayed === 0 ? "destructive" : "default",
      });
      setSelected([]);
      queryClient.invalidateQueries({ queryKey: [PATH] });
      queryClient.invalidateQueries({ queryKey: ["/api/admin/contact-business-suggestions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/pilot/status-overview"] });
      queryClient.invalidateQueries({
        predicate: query => String(query.queryKey[0]).startsWith("/api/lead-ops/businesses"),
      });
    },
    onError: (error: Error) => toast({ title: "Matches not saved", description: humanErrorMessage(error), variant: "destructive" }),
  });

  return (
    <Card data-testid="system-contact-business-links">
      <CardHeader>
        <CardTitle className="text-sm">Match contacts to companies</CardTitle>
        <CardDescription>
          Finds the company each contact works for by name, phone and website. You confirm each match. This is free, does not check emails and sends nothing.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!open ? (
          <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Find company matches</Button>
        ) : (
          <>
            {preview.isPending && <p role="status">Checking up to 25 contacts…</p>}
            {preview.isError && <p role="alert" className="text-destructive">Matches could not be loaded. {humanErrorMessage(preview.error)}</p>}
            {preview.data && (
              <>
                <p className="text-muted-foreground">{plural(preview.data.rows.length, "contact")} checked. Nothing is saved until you confirm.</p>
                {!preview.data.schemaReady && (
                  <p role="alert" className="rounded border p-2">
                    You can look at matches here, but they cannot be saved on this system yet.
                  </p>
                )}
                <div className="max-h-96 overflow-y-auto space-y-2">
                  {preview.data.rows.map((row) => (
                    <div key={row.contactId} className="flex items-start gap-3 rounded border p-2">
                      <Checkbox
                        checked={selected.includes(row.contactId)}
                        disabled={!row.eligible || !preview.data.schemaReady || apply.isPending}
                        onCheckedChange={(checked) => setSelected((current) =>
                          checked === true ? [...current, row.contactId] : current.filter((id) => id !== row.contactId))}
                        aria-label={`Choose ${row.contactName || `contact ${row.contactId}`}`}
                      />
                      <span className="min-w-0 flex-1">
                        <Link href={`/dashboard/contacts/${row.contactId}`} className="font-medium underline">
                          {row.contactName || `Contact ${row.contactId}`}
                        </Link>
                        {row.companyName ? `, ${row.companyName}` : ""}
                        {row.businessId ? <> matches <Link href={`/dashboard/lead-ops/business/${row.businessId}`} className="underline">
                          {row.businessName || `Business ${row.businessId}`}
                        </Link></> : ""}
                        <span className="block text-xs">{row.contactEmail}</span>
                        {row.contactPhone && <span className="block text-xs">Contact phone {formatPhone(row.contactPhone)}{row.businessId ? `, company phone ${row.businessPhone ? formatPhone(row.businessPhone) : "not recorded"}` : ""}</span>}
                        {row.businessId && <span className="block text-xs">{row.businessLocation || "Location not recorded"}, {row.businessWebsite || "website not recorded"}</span>}
                        <span className="block text-xs text-muted-foreground">
                          {row.eligible ? row.signals?.map(signal => plainLabel(signal)).join(", ")
                            : row.reasons.includes("multiple_corroborated_businesses") ? "More than one company matches"
                            : row.reasons.includes("conflicting_company_identifiers") ? "The website or email does not agree with the company"
                            : "No company-name match found"}
                        </span>
                      </span>
                      {row.eligible ? <Badge variant="secondary">{row.matchBasis === "unique_company_name" ? "Matched by name" : "Match found"}</Badge> : (
                        <Button size="sm" variant="outline" onClick={() => setReviewRow(row)}
                          aria-label={`Review ${row.contactName || `contact ${row.contactId}`}`} data-testid={`review-system-link-${row.contactId}`}>
                          Review
                        </Button>
                      )}
                    </div>
                  ))}
                  {preview.data.rows.length === 0 && <p>No contacts on this page.</p>}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" disabled={history.length === 0 || apply.isPending}
                    onClick={() => { setCursor(history[history.length - 1]); setHistory((items) => items.slice(0, -1)); setSelected([]); }}>
                    Previous page
                  </Button>
                  <Button size="sm" variant="outline" disabled={preview.data.nextCursor == null || apply.isPending}
                    onClick={() => { setHistory((items) => [...items, cursor]); setCursor(preview.data!.nextCursor!); setSelected([]); }}>
                    Next page
                  </Button>
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" disabled={chosen.length === 0 || apply.isPending}>
                        Confirm {chosen.length} company {chosen.length === 1 ? "match" : "matches"}
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Confirm these company matches?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Each contact is linked to its company under your name. Matches are checked again first, and any that changed are left alone. Nothing is sent.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={() => apply.mutate()}>Confirm {chosen.length} {chosen.length === 1 ? "match" : "matches"}</AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </>
            )}
          </>
        )}
      </CardContent>
      <Dialog open={reviewRow !== null} onOpenChange={(value) => { if (!value) setReviewRow(null); }}>
        <DialogContent className="max-w-5xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Which company is {reviewRow?.contactName || `contact ${reviewRow?.contactId}`} with?</DialogTitle>
            <DialogDescription>
              No single company matched. Open the contact to check its details, or look at any suggestions below.
            </DialogDescription>
          </DialogHeader>
          {reviewRow && <>
            <p className="text-sm" role="status">{reviewRow.reasons.map((reason) => plainLabel(reason)).join(", ") || "Needs a person to decide"}</p>
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" asChild><Link href={`/dashboard/contacts/${reviewRow.contactId}`}>Open contact record</Link></Button>
              {reviewRow.businessId != null && <span className="text-sm">Possible match: business {reviewRow.businessId}</span>}
            </div>
            {renderReview(reviewRow.contactId)}
          </>}
        </DialogContent>
      </Dialog>
    </Card>
  );
}