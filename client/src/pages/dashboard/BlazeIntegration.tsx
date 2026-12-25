import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CrmPageHeader } from "@/components/crm/CrmPresentation";
import { ReaderStatus } from "@/components/dashboard/ReaderStatus";
import { BUTTON, Field } from "@/components/operator/GoLiveControls";
import { Heading, LINK } from "@/components/operator/MonitorPanels";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { readerState } from "@/lib/reader-state";
import { requestProblem } from "@/lib/request-problem";

const URL_KEY = ["/api/integrations/blaze"];
interface BlazeSettings { enabled: boolean; webhookUrl: string; workspaceId?: string }
const RESULTS: Record<string, string> = {
  connected: "Blaze answered. The connection works.",
  not_configured: "Nothing to test yet. Save a workspace ID or a Blaze address first.",
  configured_unverified: "Saved, but there is nothing the CRM can safely test. Nothing was sent.",
  auth_failed: "Blaze refused the connection. Check the address in your Blaze account.",
  workspace_not_found: "Blaze does not know that workspace ID. Check it in your Blaze account.",
  webhook_unreachable: "The CRM could not reach the Blaze address. Check it and try again.",
  request_failed: "The Blaze address did not work. Check it and try again.",
};
const STEPS = ["In Zapier, search for Blaze and start a new Zap with it.", "Choose what starts it, for example when content is published.", "Sign in to Blaze when Zapier asks.", "Add a step that sends the content to the CRM address below.", "Test the Zap, then turn it on."];
const isWebAddress = (value: string) => { try { return new URL(value).protocol === "https:"; } catch { return false; } };

export default function BlazeIntegration() {
  const { user } = useAuth();
  const query = useCrmQuery<BlazeSettings>({ queryKey: URL_KEY });
  const state = readerState(query), settings = query.data, set = !!settings?.enabled;
  const status = state === "loading" ? "Checking…" : state === "unavailable" ? "Status unavailable" : set ? (state === "stale" ? "Set up when last checked" : "Set up") : "Not connected";
  return <div className="space-y-8" data-testid="page-blaze-integration">
    <CrmPageHeader title="Blaze" titleTestId="text-blaze-title" description="Blaze writes marketing content. Connect it to bring that content into the CRM." />
    {(state === "unavailable" || state === "stale") && <ReaderStatus state={state} subject="Blaze settings" onRetry={() => void query.refetch()} />}
    <section aria-label="Connection" className="space-y-4" data-testid="card-blaze-settings">
      <Heading title="Connection"><span data-testid="badge-blaze-status">{status}</span>{state !== "loading" && state !== "unavailable" && !set && ". The rest of the CRM works without it."}</Heading>
      {settings && (user?.role === "admin" || user?.role === "manager" ? <Connection key={`${settings.webhookUrl}|${settings.workspaceId ?? ""}`} settings={settings} /> : <p className="text-sm text-muted-foreground">Ask an admin or a manager to set this up.</p>)}
    </section>
    <section aria-label="Set it up with Zapier" className="space-y-3" data-testid="card-zapier-setup"><Heading title="Set it up with Zapier">The simplest way. You need a Blaze account and a Zapier account.</Heading>
      <ol className="list-decimal space-y-1.5 pl-5 text-sm">{STEPS.map(step => <li key={step}>{step}</li>)}</ol>
      <p className="flex flex-wrap gap-x-6"><a className={LINK} href="https://zapier.com/apps/blaze/integrations" target="_blank" rel="noopener noreferrer" data-testid="button-open-zapier">Open Zapier</a><a className={LINK} href="https://www.blaze.ai" target="_blank" rel="noopener noreferrer" data-testid="button-open-blaze">Open Blaze</a></p>
    </section>
    <CrmAddress />
  </div>;
}

function Connection({ settings }: { settings: BlazeSettings }) {
  const { toast } = useToast();
  const [webhookUrl, setWebhookUrl] = useState(settings.webhookUrl ?? "");
  const [workspaceId, setWorkspaceId] = useState(settings.workspaceId ?? "");
  const [result, setResult] = useState<string | null>(null);
  const dirty = webhookUrl.trim() !== (settings.webhookUrl ?? "") || workspaceId.trim() !== (settings.workspaceId ?? "");
  const problem = webhookUrl.trim() && !isWebAddress(webhookUrl.trim()) ? "Enter the full address, starting with https://." : "";
  const save = useMutation({
    mutationFn: () => apiRequest("POST", "/api/integrations/blaze", { webhookUrl: webhookUrl.trim(), workspaceId: workspaceId.trim() }),
    onSuccess: async () => { toast({ title: "Blaze settings saved" }); await queryClient.invalidateQueries({ queryKey: URL_KEY }); },
    onError: error => toast({ title: requestProblem(error, "The Blaze settings were not saved. Try again."), variant: "destructive" }),
  });
  const test = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/integrations/blaze/test")).json() as Promise<{ status: string }>,
    onSuccess: data => setResult(RESULTS[data.status] ?? "The test did not give a clear answer. Try again."),
    onError: error => setResult(requestProblem(error, "The test did not run. Try again.")),
  });
  return <form className="max-w-xl space-y-4" onSubmit={e => { e.preventDefault(); if (dirty && !problem) save.mutate(); }}>
    <Field id="blaze-workspace" label="Blaze workspace ID (optional)" value={workspaceId} onChange={e => setWorkspaceId(e.target.value)} hint="Find it in your Blaze account settings." autoComplete="off" data-testid="input-blaze-workspace" />
    <Field id="blaze-address" label="Blaze address (optional)" type="url" inputMode="url" value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)} hint="Blaze calls this a webhook URL. Not every plan has one." problem={problem} autoComplete="off" data-testid="input-blaze-webhook" />
    <div className="flex flex-wrap gap-2"><Button type="submit" className={BUTTON} disabled={!dirty || !!problem || save.isPending} data-testid="button-save-blaze">{save.isPending ? "Saving…" : "Save"}</Button>
      <Button type="button" variant="outline" className={BUTTON} disabled={test.isPending || dirty} onClick={() => test.mutate()} data-testid="button-test-blaze">{test.isPending ? "Testing…" : "Test connection"}</Button></div>
    {result && !dirty && <p role="status" className="text-sm" data-testid="result-blaze-test">{result}</p>}
  </form>;
}

function CrmAddress() {
  const { toast } = useToast();
  const address = `${window.location.origin}/api/webhooks/blaze`;
  const copy = async () => { try { await navigator.clipboard.writeText(address); toast({ title: "CRM address copied" }); } catch { toast({ title: "It could not be copied. Select the address and copy it yourself.", variant: "destructive" }); } };
  return <TechnicalSection title="CRM address for Zapier" testId="blaze-crm-address"><p className="text-sm">Zapier sends content to this address. It only accepts messages that carry the CRM's private key, so ask your developer to add it.</p>
    <div className="flex flex-wrap items-end gap-2"><div className="min-w-0 flex-1 basis-60"><Field id="blaze-crm-url" label="CRM address" readOnly value={address} onFocus={e => e.currentTarget.select()} data-testid="input-inbound-webhook" /></div><Button variant="outline" className={BUTTON} onClick={() => void copy()} data-testid="button-copy-webhook">Copy address</Button></div></TechnicalSection>;
}
