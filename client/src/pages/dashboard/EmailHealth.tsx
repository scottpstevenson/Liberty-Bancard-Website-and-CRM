import { workflowDisplayName } from "@/lib/automation-labels";
import { PageTitle } from "@/components/ui/page-header";
import { TechnicalDetails } from "@/components/crm/TechnicalDetails";
import { ReadProblem } from "@/components/crm/ReadAge";
import { plainLabel } from "@/lib/plain-label";
import { humanErrorMessage } from "@/lib/api-error";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Link } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  CheckCircle2,
  XCircle,
  Workflow,
  Send,
  Loader2,
  ExternalLink,
  AlertTriangle,
  Server,
} from "lucide-react";
import { apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";

interface SmtpStatus {
  configured: boolean;
  hasHost: boolean;
  hasUser: boolean;
  hasPass: boolean;
  host: string | null;
  port: number;
  user: string | null;
  from: string | null;
}

interface GhlWorkflowEntry {
  id: string;
  name: string;
  category: string;
  envKey: string;
  description: string;
  value: string | null;
  isSet: boolean;
}

interface GhlStatusResponse {
  workflows: GhlWorkflowEntry[];
  total: number;
  configuredCount: number;
}

function StatusDot({ ok }: { ok: boolean }) {
  return ok ? (
    <CheckCircle2 className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden />
  ) : (
    <XCircle className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
  );
}

export default function EmailHealth() {
  const { toast } = useToast();
  const [testResult, setTestResult] = useState<{ success: boolean; messageId?: string; error?: string } | null>(null);

  const { data: smtpStatus, isLoading: smtpLoading, error: smtpError, refetch: refetchSmtp } = useQuery<SmtpStatus>({
    queryKey: ["/api/admin/email-health/smtp-status"],
    refetchInterval: 60_000,
  });

  const { data: ghlStatus, isLoading: ghlLoading, error: ghlError, refetch: refetchGhl } = useQuery<GhlStatusResponse>({
    queryKey: ["/api/admin/email-health/ghl-status"],
    refetchInterval: 60_000,
  });

  const testSmtpMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/admin/email-health/test-smtp");
      return res.json() as Promise<{ success: boolean; messageId?: string; error?: string }>;
    },
    onSuccess: (data) => {
      setTestResult(data);
      if (data.success) {
        toast({ title: "Test email sent", description: "Check your own inbox." });
      } else {
        toast({ title: "Test email not sent", description: "See the reason on this page.", variant: "destructive" });
      }
    },
    onError: (err: any) => {
      toast({ title: "Test email not sent", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  return (
    <div className="space-y-4" data-testid="email-health-page">
      <div>
        <PageTitle className="text-lg font-semibold" data-testid="text-email-health-title">Connections</PageTitle>
        <p className="text-sm text-muted-foreground">What the CRM sends through, and whether each one is set up.</p>
      </div>

      {/* SMTP Card */}
      <Card data-testid="card-smtp-status">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Server className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Mail server</CardTitle>
            {smtpStatus && (
              smtpStatus.configured
                ? <Badge className="ml-2 bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-100 border-0 text-xs">Set up</Badge>
                : <Badge variant="outline" className="ml-2 text-xs">Not set up</Badge>
            )}
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-2"
            onClick={() => testSmtpMutation.mutate()}
            disabled={testSmtpMutation.isPending || !smtpStatus?.configured}
            aria-describedby="smtp-reason"
            data-testid="button-test-smtp"
          >
            {testSmtpMutation.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Send className="w-3 h-3" />}
            Send me a test email
          </Button>
        </CardHeader>
        <CardContent>
          {smtpLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4" data-testid="smtp-loading">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : smtpStatus ? (
            <div className="space-y-2 text-sm">
              <p className="text-muted-foreground" id="smtp-reason">
                {smtpStatus.configured
                  ? "The mail server is set up. A test goes only to your own address."
                  : "The mail server is not set up, so nothing can be sent through it. An administrator adds its address, user name and password in the server settings."}
              </p>
              {smtpStatus.from && <p>Emails come from <strong>{smtpStatus.from}</strong></p>}
              <TechnicalDetails testId="details-smtp" label="Technical details" text={[
                `SMTP_HOST: ${smtpStatus.hasHost ? smtpStatus.host ?? "set" : "missing"}`,
                `SMTP_USER: ${smtpStatus.hasUser ? smtpStatus.user ?? "set" : "missing"}`,
                `SMTP_PASS: ${smtpStatus.hasPass ? "set" : "missing"}`,
                `Port: ${smtpStatus.port}`,
              ].join("\n")} />
            </div>
          ) : (
            <ReadProblem error={smtpError} subject="The mail server status" onRetry={() => void refetchSmtp()} testId="smtp-problem" />
          )}

          {testResult && (
            <Alert
              variant={testResult.success ? "default" : "destructive"}
              className="mt-4"
              data-testid="alert-smtp-test-result"
            >
              {testResult.success
                ? <CheckCircle2 className="h-4 w-4" />
                : <AlertTriangle className="h-4 w-4" />}
              <AlertDescription>
                {testResult.success
                  ? "Test email sent. Check your own inbox."
                  : "Test email not sent. Check the mail server address, user name and password."}
              </AlertDescription>
              <TechnicalDetails testId="details-smtp-test" label="Technical details" text={testResult.success ? testResult.messageId : testResult.error} />
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* GHL Workflows Card */}
      <Card data-testid="card-ghl-workflow-status">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <Workflow className="w-4 h-4 text-muted-foreground" />
            <CardTitle className="text-base">Messages sent by GoHighLevel</CardTitle>
            {ghlStatus && (
              <Badge variant="outline" className="ml-2 text-xs" data-testid="badge-ghl-configured-count">
                {ghlStatus.configuredCount} of {ghlStatus.total} connected
              </Badge>
            )}
          </div>
          <Link href="/dashboard/ghl-workflows">
            <Button size="sm" variant="outline" className="gap-2" data-testid="button-ghl-workflows-link">
              <ExternalLink className="w-3 h-3" />
              Connect messages
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {ghlLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground py-4" data-testid="ghl-loading">
              <Loader2 className="w-4 h-4 animate-spin" /> Loading…
            </div>
          ) : ghlStatus ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                {ghlStatus.configuredCount === 0
                  ? "None are connected, so GoHighLevel sends none of these messages."
                  : `${ghlStatus.configuredCount} of ${ghlStatus.total} are connected. The rest send nothing.`}
              </p>
              <details>
                <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium" data-testid="summary-ghl-workflows">Show all {ghlStatus.total}</summary>
                <ul className="divide-y" data-testid="table-ghl-workflows">
                  {ghlStatus.workflows.map((wf) => (
                    <li key={wf.id} className="flex items-center justify-between gap-3 py-2 text-sm" data-testid={`row-ghl-workflow-${wf.id}`}>
                      <span className="min-w-0">
                        <span className="block font-medium">{workflowDisplayName(wf.name)}</span>
                        <span className="block text-xs text-muted-foreground">{plainLabel(wf.category)}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1 text-xs"><StatusDot ok={wf.isSet} />{wf.isSet ? "Connected" : "Not connected"}</span>
                    </li>
                  ))}
                </ul>
              </details>
              <TechnicalDetails testId="details-ghl-workflows" label="Technical details" text={ghlStatus.workflows.map((wf) => `${wf.envKey}: ${wf.isSet ? "set" : "missing"}`).join("\n")} />
            </div>
          ) : (
            <ReadProblem error={ghlError} subject="The GoHighLevel messages" onRetry={() => void refetchGhl()} testId="ghl-problem" />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
