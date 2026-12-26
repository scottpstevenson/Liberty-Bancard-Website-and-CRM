import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { CheckCircle, Calendar, Hash, AlertCircle, CheckCircle2 } from "lucide-react";
import { formatDate } from "./portal-format";

// ─── Boarding-status types & helpers ───────────────────────────────────────
type BoardingStatusData = {
  boardingStatus: string | null;
  processorApplicationId: string | null;
  boardingLog: { timestamp: string; event: string; message?: string; moreInfoRequest?: string }[];
  mid: string | null;
  /** REV-05A: masked MID for display; full MID never returned to client */
  midMasked: string | null;
  hasMid: boolean;
  boardingSubmittedAt: string | null;
  boardingApprovedAt: string | null;
};

const BOARDING_STATUS_META: Record<string, { label: string; color: string; textColor: string; description: string }> = {
  not_submitted: {
    label: "Not submitted",
    color: "bg-muted border-muted",
    textColor: "text-muted-foreground",
    description: "Your application has not yet been submitted to the processor.",
  },
  submitted: {
    label: "Submitted",
    color: "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800",
    textColor: "text-blue-700 dark:text-blue-300",
    description: "Your application has been submitted and is queued for review.",
  },
  under_review: {
    label: "Under review",
    color: "bg-amber-50 border-amber-200 dark:bg-amber-950/30 dark:border-amber-800",
    textColor: "text-amber-700 dark:text-amber-300",
    description: "The processor is reviewing your application.",
  },
  more_info_needed: {
    label: "More information needed",
    color: "bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:border-orange-800",
    textColor: "text-orange-700 dark:text-orange-300",
    description: "The processor needs more information before it can decide.",
  },
  approved: {
    label: "Approved",
    color: "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/30 dark:border-emerald-800",
    textColor: "text-emerald-700 dark:text-emerald-300",
    description: "Your application has been approved.",
  },
  declined: {
    label: "Declined",
    color: "bg-red-50 border-red-200 dark:bg-red-950/30 dark:border-red-800",
    textColor: "text-red-700 dark:text-red-300",
    description: "Your application was declined. Please contact your representative for next steps.",
  },
};

/** What the processor said about the application. The four steps above it already show how far it is. */
export function ApplicationStatusCard() {
  const { data, isLoading, isError } = useQuery<BoardingStatusData>({
    queryKey: ["/api/merchant-portal/boarding-status"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/boarding-status", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch boarding status");
      return res.json();
    },
  });

  if (isLoading) return null;

  if (isError) return <Card data-testid="card-boarding-status"><CardContent className="p-4 text-sm" role="alert">Your application status could not be loaded. Reload the page to try again.</CardContent></Card>;
  const status = data?.boardingStatus ?? "not_submitted";
  if (status === "not_submitted") return null;
  const meta = BOARDING_STATUS_META[status] ?? BOARDING_STATUS_META["not_submitted"];
  // Find the most recent more_info_needed log entry
  const moreInfoEntry = status === "more_info_needed"
    ? [...(data?.boardingLog ?? [])].reverse().find(e => e.event === "more_info_needed" || e.moreInfoRequest)
    : null;

  return (
    <Card data-testid="card-boarding-status">
      <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
        <CardTitle className="text-base">Application status</CardTitle>
        <Badge
          className={`border ${meta.color} ${meta.textColor} font-medium`}
          variant="outline"
          data-testid="badge-boarding-status"
        >
          {meta.label}
        </Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Human-readable explanation */}
        <p className="text-sm text-muted-foreground" data-testid="text-boarding-description">{meta.description}</p>

        {/* Reference number */}
        {data?.processorApplicationId && (
          <div className="flex items-center gap-2 text-sm" data-testid="text-processor-app-id">
            <Hash className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Reference:</span>
            <span className="font-mono font-medium">{data.processorApplicationId}</span>
          </div>
        )}

        {/* Date submitted */}
        {data?.boardingSubmittedAt && (
          <div className="flex items-center gap-2 text-sm" data-testid="text-boarding-submitted-at">
            <Calendar className="w-4 h-4 text-muted-foreground shrink-0" />
            <span className="text-muted-foreground">Submitted:</span>
            <span>{formatDate(data.boardingSubmittedAt)}</span>
          </div>
        )}

        {/* MID (approved) */}
        {status === "approved" && (data?.midMasked || data?.hasMid) && (
          <div className={`rounded-lg p-3 border ${meta.color}`}>
            <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Your merchant ID has been assigned
            </p>
            <p className="text-sm font-mono font-bold mt-1" data-testid="text-approved-mid">{data.midMasked || data.mid}</p>
            <p className="text-xs text-muted-foreground mt-1">Keep this number for your records.</p>
          </div>
        )}

        {/* More info needed */}
        {status === "more_info_needed" && (
          <div className="rounded-lg p-3 border bg-orange-50 border-orange-200 dark:bg-orange-950/30 dark:border-orange-800">
            <p className="text-sm font-semibold text-orange-700 dark:text-orange-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4" />
              Your action is needed
            </p>
            {moreInfoEntry?.moreInfoRequest && (
              <p className="text-sm mt-1 text-orange-800 dark:text-orange-200" data-testid="text-more-info-request">
                {moreInfoEntry.moreInfoRequest}
              </p>
            )}
            <p className="text-xs text-muted-foreground mt-2">Please contact your representative or upload the documents under Documents.</p>
          </div>
        )}

        <p className="text-xs text-muted-foreground">Questions? Call 786-375-9726.</p>
      </CardContent>
    </Card>
  );
}
