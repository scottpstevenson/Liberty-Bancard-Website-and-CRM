import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { formatBusinessDateTime, plural } from "@shared/crm-format";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

// ── Types ────────────────────────────────────────────────────────────────────

type LiveStatus = "pass" | "fail" | "unverified" | "skipped";
type Importance = "required_launch" | "required_feature" | "optional";
type Category = "CORE" | "GHL" | "EMAIL" | "ENRICHMENT" | "ALERTS" | "COVERAGE";

interface CheckResult {
  key: string;
  category: Category;
  label: string;
  present: boolean;
  formatValid: boolean | null;
  liveStatus: LiveStatus;
  identity: string | null;
  diagnosisHint: string | null;
  ownerAction: string | null;
  lastTestedAt: string;
  importance: Importance;
  featureName?: string;
}

interface ValidationReport {
  runAt: string;
  checks: CheckResult[];
  summary: {
    total: number;
    pass: number;
    fail: number;
    unverified: number;
    skipped: number;
    requiredLaunchFailing: number;
  };
  goNoGo: "GO" | "NO-GO";
}

const STATUS_WORD: Record<LiveStatus, string> = { pass: "Working", fail: "Missing or failing", unverified: "Set, not tested", skipped: "Not set, optional" };
const CATEGORY_LABEL: Record<Category, string> = { CORE: "Server", GHL: "GoHighLevel", EMAIL: "Email", ENRICHMENT: "Business lookups", ALERTS: "Alerts and backups", COVERAGE: "Other settings" };
const CATEGORY_ORDER: Category[] = ["CORE", "GHL", "EMAIL", "ENRICHMENT", "ALERTS", "COVERAGE"];

function CategoryGroup({ category, checks }: { category: Category; checks: CheckResult[] }) {
  const failing = checks.filter(check => check.liveStatus === "fail").length;
  return <details className="border-t">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium" data-testid={`category-toggle-${category}`}>{CATEGORY_LABEL[category]} <span className="font-normal text-muted-foreground">{failing ? `${failing} of ${checks.length} missing or failing` : `${plural(checks.length, "setting")}, none failing`}</span></summary>
    <ul className="space-y-3 pb-3 text-sm">{checks.map(check => <li key={check.key} data-testid={`toggle-diag-${check.key}`}>
      <p><span className="font-medium">{check.label}</span>: {STATUS_WORD[check.liveStatus]}{check.importance === "required_launch" ? " (needed before launch)" : ""}</p>
      {(check.ownerAction ?? check.diagnosisHint ?? check.identity) && <p className="break-words text-muted-foreground">{check.ownerAction ?? check.diagnosisHint ?? check.identity}</p>}
    </li>)}</ul>
  </details>;
}

// ── Test email dialog ─────────────────────────────────────────────────────────

function TestEmailDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [to, setTo] = useState("");
  const { toast } = useToast();

  const send = useMutation({
    mutationFn: async (): Promise<{ success?: boolean }> => (await apiRequest("POST", "/api/admin/integration-readiness/test-email", { to, channel: "smtp" })).json(),
    onSuccess: (result) => {
      if (!result.success) return void toast({ title: "Test email not sent", description: "The email account refused it. Ask your developer to check its settings.", variant: "destructive" });
      toast({ title: "Test email sent", description: `Check the inbox of ${to}.` });
      setTo("");
      onClose();
    },
    onError: (error) => toast({ title: "Test email not sent", description: requestProblem(error, "Try again."), variant: "destructive" }),
  });

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Send a test email</DialogTitle>
          <DialogDescription>
            Sends one short message from the CRM's own email account to a staff address. It is written to the audit log.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <label htmlFor="test-email-to" className="text-sm font-medium block mb-1">Send to</label>
            <Input
              id="test-email-to"
              type="email"
              placeholder="you@libertybancard.com"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              data-testid="input-test-email-to"
            />
            <p className="text-xs text-muted-foreground mt-1">
              Must end in @libertybancard.com
            </p>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button
            disabled={!to.endsWith("@libertybancard.com") || send.isPending}
            onClick={() => send.mutate()}
            data-testid="button-send-test-email"
          >
            {send.isPending ? "Sending" : "Send test email"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function IntegrationReadiness() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [emailDialogOpen, setEmailDialogOpen] = useState(false);

  const { data, isError, refetch } = useQuery<ValidationReport>({
    queryKey: ["/api/admin/integration-readiness"],
    refetchInterval: 3 * 60 * 1000,
    staleTime: 2 * 60 * 1000,
  });

  const retest = useMutation({
    mutationFn: () => apiRequest("POST", "/api/admin/integration-readiness/retest", {}),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/integration-readiness"] });
      toast({ title: "Settings tested again" });
    },
    onError: (e: any) => {
      toast({ title: "Settings not tested", description: requestProblem(e, "Try again."), variant: "destructive" });
    },
  });

  if (!data) return <CrmDataState state={isError ? "unavailable" : "loading"} message={isError ? "The server settings could not be read." : "Reading the server settings"} onRetry={isError ? () => { void refetch(); } : undefined} />;
  const { summary, runAt, checks } = data;
  const canTestEmail = checks.some((c) => c.key === "SMTP" && c.liveStatus === "pass");
  return <section aria-label="Server settings">
    <h3 className="text-sm font-medium">Server settings</h3>
    <p className="text-sm text-muted-foreground">{summary.requiredLaunchFailing ? `${plural(summary.requiredLaunchFailing, "setting")} needed before launch ${summary.requiredLaunchFailing === 1 ? "is" : "are"} missing.` : "Every setting needed before launch is in place."} Checked {formatBusinessDateTime(runAt)}. Secret values are never shown.</p>
    <div className="my-3 flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onClick={() => retest.mutate()} disabled={retest.isPending} data-testid="button-integration-retest">{retest.isPending ? "Testing" : "Test settings again"}</Button>
      {canTestEmail && <Button variant="outline" size="sm" onClick={() => setEmailDialogOpen(true)} data-testid="button-open-test-email">Send a test email</Button>}
    </div>
    {CATEGORY_ORDER.map((category) => {
      const group = checks.filter((check) => check.category === category);
      return group.length ? <CategoryGroup key={category} category={category} checks={group} /> : null;
    })}
    <TestEmailDialog open={emailDialogOpen} onClose={() => setEmailDialogOpen(false)} />
  </section>;
}
