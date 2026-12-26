import { useState } from "react";
import { plural } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { useQuery } from "@tanstack/react-query";
import { getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, Upload, FileSearch2 } from "lucide-react";
import type { MerchantProfile } from "@shared/schema";
import { formatDate } from "./portal-format";
import { READER_NOT_STARTED, SAVED_BUT_NOT_READ_TEXT } from "./statement-reader";

type RateReviewStatus = {
  reviews: Array<{
    id: number;
    status: string | null;
    requestNotes: string | null;
    createdAt: string | null;
    resolvedAt: string | null;
    resolution: string | null;
    document?: { id: number; fileName: string } | null;
  }>;
  eligible: boolean;
};

const RATE_REVIEW_STATUS_LABELS: Record<string, string> = {
  requested: "Submitted", analysis_pending: "Statement being read", analysis_complete: "With your representative",
  rep_viewed: "With your representative", proposal_sent: "Proposal prepared", resolved: "Finished",
};

export function RateReviewCard({ profile }: { profile: MerchantProfile }) {
  const { toast } = useToast();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [notes, setNotes] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  // Idempotency key: generated once per logical submission, reused on retry, rotated on success.
  const [rateReviewIdempotencyKey, setRateReviewIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  const { data, isLoading, refetch } = useQuery<RateReviewStatus>({
    queryKey: ["/api/merchant-portal/rate-review"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/rate-review", { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch");
      return res.json();
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isUploading) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", selectedFile);
      if (notes) formData.append("notes", notes);
      const rateReviewHeaders: Record<string, string> = {};
      const csrfRateReview = getCsrfToken();
      if (csrfRateReview) rateReviewHeaders["X-CSRF-Token"] = csrfRateReview;
      rateReviewHeaders["Idempotency-Key"] = rateReviewIdempotencyKey;
      const res = await fetch("/api/merchant-portal/rate-review", {
        method: "POST",
        body: formData,
        credentials: "include",
        headers: rateReviewHeaders,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ message: "Upload failed" }));
        // The server keeps the file and the request before this step, so it is not a failed upload.
        if (err.error !== READER_NOT_STARTED) throw new Error(err.message || "Upload failed");
      }
      toast({ title: "Rate review requested", description: res.ok ? "Your representative will review the statement and contact you." : SAVED_BUT_NOT_READ_TEXT });
      setSelectedFile(null);
      setNotes("");
      // Rotate key after success so next submission is a new logical operation
      setRateReviewIdempotencyKey(crypto.randomUUID());
      refetch();
    } catch (err: any) {
      toast({ title: "The request was not sent", description: plainError(err), variant: "destructive" });
      // Keep same key on error so a retry is deduplicated
    } finally {
      setIsUploading(false);
    }
  };

  if (isLoading) return <Skeleton className="h-32 w-full" data-testid="rate-review-loading" />;

  const openReview = data?.reviews?.find(r => r.status !== "resolved");

  if (!data?.eligible && !openReview) {
    const goLive = profile.goLiveDate ? new Date(profile.goLiveDate) : null;
    const daysRemaining = goLive ? Math.max(0, 30 - Math.floor((Date.now() - goLive.getTime()) / 86400000)) : null;
    return (
      <Card data-testid="card-rate-review-ineligible" className="border-dashed">
        <CardContent className="flex items-start gap-3 py-4">
          <FileSearch2 className="w-5 h-5 text-muted-foreground mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium">Rate review</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {profile.accountStatus !== "active"
                ? "Available once your account is active."
                : daysRemaining !== null && daysRemaining > 0
                  ? `Available in ${plural(daysRemaining, "day")}, after 30 days of processing.`
                  : "Request a review of your processing rates."}
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (openReview) {
    const statusLabel = RATE_REVIEW_STATUS_LABELS[openReview.status ?? "requested"] ?? "In progress";
    return (
      <Card data-testid="card-rate-review-open">
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <FileSearch2 className="w-4 h-4 text-primary" />
            Rate review in progress
          </CardTitle>
          <Badge variant="secondary" data-testid="badge-rate-review-status">{statusLabel}</Badge>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Submitted</p>
              <p className="font-medium" data-testid="text-rate-review-submitted">{openReview.createdAt ? formatDate(openReview.createdAt) : "—"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Statement</p>
              <p className="font-medium truncate" data-testid="text-rate-review-doc">{openReview.document?.fileName || "Uploaded"}</p>
            </div>
          </div>
          {openReview.resolution && (
            <div className="rounded-md bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-3">
              <p className="text-xs text-emerald-700 dark:text-emerald-300 font-medium">Resolution</p>
              <p className="text-sm mt-0.5" data-testid="text-rate-review-resolution">{openReview.resolution}</p>
            </div>
          )}
          {openReview.requestNotes && (
            <p className="text-xs text-muted-foreground">Notes: {openReview.requestNotes}</p>
          )}
          <p className="text-sm text-muted-foreground">Your representative will contact you with the result.</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card data-testid="card-rate-review-form">
      <CardHeader className="pb-2">
        <CardTitle className="text-base flex items-center gap-2">
          <FileSearch2 className="w-4 h-4 text-primary" />
          Request a rate review
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">Send a recent statement. Your representative reviews your rates and contacts you. Savings are not guaranteed.</p>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="rate-review-file">Your current statement <span className="text-red-500">*</span></label>
            <div className="relative">
              <Input
                id="rate-review-file"
                type="file"
                accept=".pdf,.csv,.xls,.xlsx,.png,.jpg,.jpeg"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  if (file && file.size > 10 * 1024 * 1024) {
                    e.target.value = "";
                    setSelectedFile(null);
                    toast({ title: "This file is too large", description: "Choose a file of 10 MB or less.", variant: "destructive" });
                    return;
                  }
                  setSelectedFile(file);
                }}
                className="cursor-pointer"
                required
                data-testid="input-rate-review-file"
              />
            </div>
            <p className="text-xs text-muted-foreground mt-1">PDF, CSV, Excel or picture, 10 MB or less.</p>
          </div>
          <div>
            <label className="block text-sm font-medium mb-1.5" htmlFor="rate-review-notes">Notes (optional)</label>
            <Textarea
              id="rate-review-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Any specific concerns about your current rates, fees, or pricing?"
              rows={3}
              data-testid="textarea-rate-review-notes"
            />
          </div>
          <Button type="submit" disabled={!selectedFile || isUploading} className="w-full" data-testid="button-submit-rate-review">
            {isUploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Submitting…</> : <><Upload className="w-4 h-4 mr-2" /> Request a review</>}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
