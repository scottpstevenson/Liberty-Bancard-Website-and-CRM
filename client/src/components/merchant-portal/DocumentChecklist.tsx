import { AlertTriangle, CheckCircle, Circle, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCrmQuery } from "@/hooks/use-crm-query";

type PortalChecklistItem = {
  id: number;
  dealId: number;
  itemKey: string;
  status: string | null;
  documentId: number | null;
  notes: string | null;
  updatedAt: string | null;
  createdAt: string | null;
};

const CHECKLIST_ITEM_LABELS: Record<string, string> = {
  voided_check: "Voided check",
  government_id: "Government-issued ID",
  signed_agreement: "Signed merchant agreement",
  bank_letter: "Bank letter",
  business_license: "Business license",
};

const PORTAL_STATUS_MAP: Record<string, { label: string; color: string; description: string }> = {
  not_requested: { label: "Not requested yet", color: "text-muted-foreground", description: "Your rep will request this when needed." },
  requested: { label: "Please upload", color: "text-amber-600 dark:text-amber-400", description: "Upload it below." },
  received: { label: "Received, being reviewed", color: "text-blue-600 dark:text-blue-400", description: "We received your document and are reviewing it." },
  approved: { label: "Approved", color: "text-emerald-600 dark:text-emerald-400", description: "This document has been approved." },
  rejected: { label: "Needs correction", color: "text-red-600 dark:text-red-400", description: "This document needs to be re-uploaded. Check the notes or contact your rep." },
};

/** Each document Liberty needs and what happened to it, right where the merchant uploads. */
export function DocumentChecklist({ dealId }: { dealId: number | null | undefined }) {
  const { data: items, isError } = useCrmQuery<PortalChecklistItem[]>({ queryKey: [`/api/deals/${dealId}/onboarding-checklist`], enabled: !!dealId });
  if (isError) return <p role="alert" className="rounded-md border p-4 text-sm">The list of documents we need could not be loaded. Reload the page to try again.</p>;
  if (!items?.length) return null;
  return (
    <Card data-testid="card-document-checklist">
      <CardHeader className="pb-2"><CardTitle className="text-base">Documents we need</CardTitle></CardHeader>
      <CardContent className="space-y-2">
        {items.map((item) => {
          const statusInfo = PORTAL_STATUS_MAP[item.status || "not_requested"] ?? PORTAL_STATUS_MAP.not_requested;
          const label = CHECKLIST_ITEM_LABELS[item.itemKey] ?? "Document";
          const needsAction = item.status === "requested" || item.status === "rejected";
          return (
            <div
              key={item.id}
              className={`flex items-start gap-3 rounded-lg border p-3 ${needsAction ? "border-amber-300 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-700" : "border-border bg-muted/30"}`}
              data-testid={`checklist-item-${item.itemKey}`}
            >
              <div className="mt-0.5">
                {item.status === "approved" ? (
                  <CheckCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : item.status === "rejected" ? (
                  <AlertTriangle className="w-4 h-4 text-red-500" />
                ) : item.status === "received" ? (
                  <FileText className="w-4 h-4 text-blue-500" />
                ) : item.status === "requested" ? (
                  <AlertTriangle className="w-4 h-4 text-amber-500" />
                ) : (
                  <Circle className="w-4 h-4 text-muted-foreground/40" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium" data-testid={`text-checklist-label-${item.itemKey}`}>{label}</p>
                <p className={`text-xs mt-0.5 ${statusInfo.color}`} data-testid={`text-checklist-status-${item.itemKey}`}>{statusInfo.label}</p>
                <p className="text-xs text-muted-foreground mt-0.5">{statusInfo.description}</p>
                {item.notes && (
                  <p className="text-xs mt-1 italic text-muted-foreground border-l-2 border-border pl-2" data-testid={`text-checklist-notes-${item.itemKey}`}>{item.notes}</p>
                )}
              </div>
              {needsAction && (
                <Badge variant="outline" className="text-xs text-amber-600 border-amber-400 shrink-0" data-testid={`badge-action-needed-${item.itemKey}`}>
                  Action needed
                </Badge>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
