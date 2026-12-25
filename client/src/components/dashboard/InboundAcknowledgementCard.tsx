import { useState } from "react";
import { Link } from "wouter";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Loader2, MailCheck } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { humanErrorMessage } from "@/lib/api-error";
import { formatBusinessDateTime } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";

interface AckStatus {
  capability: { enabled: boolean; eligibleFrom: string | null; classEligibleFrom?: Record<string, string>; expiresAt: string | null; sourceClasses: string[]; activatedBy: string | null; activatedAt: string | null };
  counts: Record<string, number>;
  worker?: { state: "reporting" | "stale" | "never_reported"; lastTickAt: string | null; ageSeconds: number | null; lastOutcome: "ok" | "error" | null; lastErrorName: string | null };
  meaning: Record<string, string>;
}

const REQUEST_TYPES: Array<{ value: string; label: string }> = [
  { value: "sales_request", label: "Sales requests (estimates, callbacks, statement uploads)" },
  { value: "support_request", label: "Support requests" },
  { value: "fulfillment_request", label: "Equipment orders" },
  { value: "partner_application_request", label: "Partner applications" },
  { value: "intake_submission_request", label: "Merchant applications and referrals" },
  { value: "privacy_request", label: "Privacy requests (receipt goes only to the submitted email)" },
];

const STATE_LABELS: Record<string, string> = {
  accepted: "Sent",
  attempting: "Being sent",
  prepared: "Ready to send",
  blocked: "Waiting, not allowed to send yet",
  failed: "Failed after several tries",
  uncertain: "Not known if it was sent. It is not sent again",
  suppressed: "Not sent because the person opted out",
};

const QUERY_KEY = ["/api/admin/inbound-acknowledgements/status"];

export function InboundAcknowledgementCard({ canControl }: { canControl: boolean }) {
  const { toast } = useToast();
  // null = show exactly what is saved. The boxes are derived from the saved capability, never from a local default,
  // so what is checked is what the server will actually send receipts for.
  const [edited, setEdited] = useState<string[] | null>(null);
  const { data, isLoading, isError } = useQuery<AckStatus>({ queryKey: QUERY_KEY });
  const saved = data?.capability.enabled ? data.capability.sourceClasses : [];
  const selected = edited ?? saved;
  const dirty = edited !== null && (edited.length !== saved.length || edited.some((x) => !saved.includes(x)));
  const setSelected = (update: (current: string[]) => string[]) => setEdited(update(selected));

  const change = useMutation({
    mutationFn: async (body: { enabled: boolean; sourceClasses?: string[] }) => {
      const res = await apiRequest("POST", "/api/admin/inbound-acknowledgements/capability", body);
      return res.json();
    },
    onSuccess: async (_result, body) => {
      toast({ title: !body.enabled ? "Receipts turned off" : data?.capability.enabled ? "Receipt types saved" : "Receipts turned on" });
      await queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      setEdited(null);
    },
    onError: (e: Error) => toast({ title: "Receipts were not changed", description: humanErrorMessage(e, "Try again."), variant: "destructive" }),
  });

  const open = data?.capability.enabled === true;
  return (
    <Card data-testid="card-inbound-acknowledgements">
      <CardHeader>
        <div className="flex items-center gap-2">
          <MailCheck className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
          <CardTitle className="text-base">Request receipts</CardTitle>
          {data && (
            <Badge variant={open ? "default" : "secondary"} className="text-xs" data-testid="badge-ack-capability">
              {open ? "On" : "Off"}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          A short email that confirms you received someone's request. It goes only to the address on that request, and only for requests that arrive after you turn it on. Turning it on does not start outreach or any campaign.
        </p>
        <p className="text-sm text-muted-foreground" data-testid="text-ack-not-marketing">
          Receipts are not marketing. Follow-up email to website leads is set up on{" "}
          <Link href="/dashboard/outbound-readiness" className="underline">Outbound readiness</Link>.
        </p>
        {isLoading ? (
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
        ) : isError || !data ? (
          <p className="text-sm text-destructive" data-testid="text-ack-error">Receipt settings could not be loaded. Refresh the page to try again.</p>
        ) : (
          <>
            {data.worker && (
              <p className="text-sm" data-testid="text-ack-worker-status">
                {data.worker.state === "reporting"
                  ? data.worker.lastOutcome === "error" ? "The last attempt to send receipts failed. It tries again by itself." : "The program that sends receipts is running."
                  : data.worker.state === "stale"
                    ? `The program that sends receipts stopped. It last ran ${formatBusinessDateTime(data.worker.lastTickAt)}.`
                    : "The program that sends receipts has not run here."}
              </p>
            )}
            <dl className="grid gap-1 text-sm" data-testid="list-ack-counts">
              {Object.keys(STATE_LABELS).map((k) => (
                <div key={k} className="flex justify-between gap-4 border-b py-1">
                  <dt className="text-muted-foreground">{STATE_LABELS[k]}</dt>
                  <dd className="font-mono tabular-nums" data-testid={`text-ack-count-${k}`}>{data.counts[k] ?? "—"}</dd>
                </div>
              ))}
            </dl>
            {open && (
              <div className="text-sm space-y-1" data-testid="text-ack-window">
                <p>
                  On for requests that arrive from these times:
                </p>
                <ul className="list-disc pl-5">
                  {data.capability.sourceClasses.map((cls) => {
                    const from = data.capability.classEligibleFrom?.[cls] ?? data.capability.eligibleFrom;
                    return (
                      <li key={cls} data-testid={`text-ack-class-window-${cls}`}>
                        {REQUEST_TYPES.find((t) => t.value === cls)?.label.split(" (")[0] ?? cls}
                        {", from "}{from ? formatBusinessDateTime(from) : "a time that was not recorded"}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            {canControl ? (
              <div className="space-y-3">
                <fieldset className="space-y-2">
                  <legend className="text-sm font-medium">Send a receipt for</legend>
                  <p className="text-xs text-muted-foreground" data-testid="text-ack-save-semantics">
                    {open
                      ? "A kind you add starts when you save. Older requests are never sent a receipt."
                      : "Receipts are off. Choose at least one kind of request, then turn them on."}
                  </p>
                  {REQUEST_TYPES.map((t) => (
                    <div key={t.value} className="flex items-center gap-2 min-h-11">
                      <Checkbox
                        id={`ack-type-${t.value}`}
                        checked={selected.includes(t.value)}
                        onCheckedChange={(c) => setSelected((s) => (c ? [...new Set([...s, t.value])] : s.filter((x) => x !== t.value)))}
                      />
                      <Label htmlFor={`ack-type-${t.value}`} className="text-sm">{t.label}</Label>
                    </div>
                  ))}
                </fieldset>
                <div className="flex flex-wrap gap-2">
                  <Button
                    className="min-h-11"
                    disabled={change.isPending || selected.length === 0 || (open && !dirty)}
                    onClick={() => change.mutate({ enabled: true, sourceClasses: selected })}
                    data-testid="button-ack-enable"
                  >
                    {open ? "Save receipt types" : "Turn on receipts"}
                  </Button>
                  {open && (
                    <Button
                      variant="outline"
                      className="min-h-11"
                      disabled={change.isPending}
                      onClick={() => change.mutate({ enabled: false })}
                      data-testid="button-ack-close"
                    >
                      Turn off receipts
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Only an administrator can change receipts.</p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
