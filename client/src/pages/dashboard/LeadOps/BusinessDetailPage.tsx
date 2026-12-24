/**
 * One business from the inventory, before it is a contact. Route: /dashboard/lead-ops/business/:id
 * The one thing to do next is first, then anything to check before doing it, then what is known. Lookup internals stay closed.
 */
import type { ReactNode } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useParams } from "wouter";
import { AlertTriangle, ArrowLeft, ChevronDown } from "lucide-react";
import { formatBusinessDate, formatBusinessDateTime, formatPhone, NOT_RECORDED, plural } from "@shared/crm-format";
import { CrmPage, RecordHeader } from "@/components/crm/CrmPresentation";
import { SearchRecordSelection } from "@/components/crm/SearchRecordSelection";
import { WebsiteProvenanceNotice } from "@/components/crm/WebsiteProvenanceNotice";
import { Button } from "@/components/ui/button";
import { PageTitle } from "@/components/ui/page-header";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnedToast } from "@/hooks/use-owned-toast";
import { useStaffNames } from "@/hooks/use-staff-names";
import { ApiRequestError, humanErrorMessage } from "@/lib/api-error";
import { readReturnUrl } from "@/lib/crm-return-context";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest } from "@/lib/queryClient";
import { Chip, LoadProblem, Panel, sectionButton, SectionLoading, textLink } from "../contact-detail-tabs/shared";
import { businessEmailStatus } from "./MobileBusinessCard";

interface BusinessDetailResponse {
  business: {
    id: number; canonical_name: string | null; vertical: string | null; street_address: string | null; city: string | null; state: string | null; website_domain: string | null;
    free_enrichment_status: string | null; free_enrichment_attempt_count: number | null; free_enrichment_last_error_code: string | null;
    record_class: string | null; main_email: string | null; main_phone: string | null; email_selected_candidate_hash: string | null; email_outreach_catch_all_approved_at: string | null;
  };
  processorSignals: Array<{ id: number; signal_type: string; vendor_name: string; confidence_score: number; detected_at: string | null }>;
  emailDiscoveryStatus: string | null;
  emailValidationUpdatedAt: string | null;
  isStale: boolean;
  winnerSelection: { masked_value: string | null } | null;
  pendingIntent: { state: string; approval_required: boolean; attempt_count: number } | null;
  emailEvidenceDisplay?: { candidateCount: number } | null;
  sourceLinks: Array<{ id: string; source_system: string; source_type: string; adapter_source_type: string | null; adapter_source_name: string | null; stable_key: string; registry_id: string | null; last_confirmed_at: string | null; last_import_status: string | null }>;
  qualificationDecision: { disposition: string; score: number | null; reason_codes: unknown; missing_field_classes: unknown; created_at: string } | null;
  fieldClaim: { claimedAt: string | null; claimedByEmail: string | null } | null;
  masterLead: { status: string; fit_tier: string | null; quality_score: number | null; suppression_reason: string | null; promoted_at: string | null; created_at: string } | null;
  safeNextAction: string;
  contactMatchAvailable?: boolean;
  existingContactMatch?: { id: number; emailStatus: string | null } | null;
  conflictCount: number;
  conflictEvidenceAvailable: boolean;
  sourceObservations: Array<{ id: string; source_observed_at: string; provenance: unknown; source_system: string }>;
}
interface RoutingPreview { routePlan: { stopReasons: string[]; recipes: Array<{ provider: string; operation: string; requiresPaidEligibility: boolean }> } }

type NextStep = { title: string; help: string; run?: "lookup" | "approve"; button?: string; review?: boolean };
/** What the server says is safe to do next, in words. A step added later still reads as words and offers no button. */
const NEXT: Record<string, NextStep> = {
  ready_to_promote: { title: "Ready to add as a contact", help: "The email works and nothing is in the way. Add it from the review list.", review: true },
  resolve_conflicts_before_promotion: { title: "Clear the open problems first", help: "This business cannot become a contact until the problems below are settled." },
  resolve_duplicate_contact_before_promotion: { title: "Check the matching contact first", help: "A contact may already exist for this business. Open it below before adding another." },
  staged_awaiting_review: { title: "Waiting for review", help: "Somebody needs to look at it in the review list before it becomes a contact.", review: true },
  run_email_discovery: { title: "Find an email address", help: "There is no working email address yet. The free lookup checks the business website and public listings.", run: "lookup", button: "Start free lookup" },
  approve_catch_all_for_outreach: { title: "Decide whether to use this email", help: "The mail server accepts every address, so nobody can confirm this one reaches a person. Approving records your decision and sends nothing.", run: "approve", button: "Approve this email" },
  run_free_enrichment: { title: "Look up more details", help: "The free lookup checks the business website and public listings.", run: "lookup", button: "Start free lookup" },
  already_promoted: { title: "Already a contact", help: "This business was added to contacts. Work on it there." },
  suppressed_no_action: { title: "Do not contact", help: "This business is on the do-not-contact list. Leave it as it is." },
  monitor: { title: "Nothing to do right now", help: "The details are up to date. Come back when something changes." },
};
const DISPOSITION: Record<string, string> = { selected: "Good fit", review: "Needs a person to decide", terminal: "Ruled out" };
const PLACES: Record<string, string> = { sunbiz: "Florida business registry", sunbiz_entities: "Florida business registry", dbpr_hr: "Florida license records", crm: "This CRM", google_places: "Google Maps", serper: "Web search", dbpr: "Florida license records", outscraper: "Google Maps", csv: "Imported list", first_party_web: "Their website" };
const placeName = (system: string, name?: string | null) => name?.trim() || (PLACES[system.toLowerCase()] ?? plainLabel(system));
const list = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map(item => plainLabel(item)) : []);
/** A registry's own word for the business, such as "Active". */
function recordedStatus(provenance: unknown): string | null {
  const own = provenance && typeof provenance === "object" ? provenance as Record<string, unknown> : {}, meta = own.metadata && typeof own.metadata === "object" ? own.metadata as Record<string, unknown> : {};
  const value = [own.entityStatus, own.entity_status, own.status, meta.entityStatus, meta.entity_status, meta.status].find(item => item !== undefined && item !== null);
  return value === undefined ? null : plainLabel(String(value));
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex items-baseline justify-between gap-4 py-2.5"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium">{children}</dd></div>;
}
function Warning({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <li className="flex items-start gap-2 py-3 first:pt-0 last:pb-0"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" /><div className="min-w-0 space-y-1">{children}{action}</div></li>;
}

/** The record itself, used by the page and by the side panel. */
export function BusinessRecord({ businessId, header }: { businessId: number; header: (business: BusinessDetailResponse["business"] | undefined) => ReactNode }) {
  const { user } = useAuth(), { toast } = useOwnedToast(), queryClient = useQueryClient(), staffName = useStaffNames();
  const key = `/api/lead-ops/businesses/${businessId}`, valid = Number.isSafeInteger(businessId) && businessId > 0;
  const read = <T,>(url: string) => async ({ signal }: { signal: AbortSignal }): Promise<T> => {
    const response = await fetch(url, { credentials: "include", signal });
    if (!response.ok) throw new ApiRequestError(response.status, await response.text());
    return response.json();
  };
  const detail = useQuery<BusinessDetailResponse>({ queryKey: [key], queryFn: read<BusinessDetailResponse>(key), enabled: valid });
  const plan = useQuery<RoutingPreview>({ queryKey: [`${key}/routing-preview`], queryFn: read<RoutingPreview>(`${key}/routing-preview`), enabled: valid });
  const lookup = useMutation({
    mutationFn: () => apiRequest("POST", `${key}/enrich-free`),
    onSuccess: () => { toast({ title: "Free lookup requested", description: "It is waiting its turn. Nothing has been found yet, and no paid service was used." }); void queryClient.invalidateQueries({ queryKey: [key] }); },
    onError: (error) => toast({ variant: "destructive", title: "Lookup not started", description: humanErrorMessage(error) }),
  });
  const approve = useMutation({
    mutationFn: () => apiRequest("POST", `${key}/approve-catch-all`),
    onSuccess: () => { toast({ title: "Email approved", description: "Nothing was sent. Every sending check still applies, and so does the pause on outgoing messages." }); void queryClient.invalidateQueries({ queryKey: [key] }); },
    onError: (error) => toast({ variant: "destructive", title: "Email not approved", description: humanErrorMessage(error) }),
  });

  if (!valid) return <p role="alert" className="text-sm">This link does not point to a business.</p>;
  if (detail.isLoading) return <div className="space-y-4">{header(undefined)}<SectionLoading label="Loading this business" /><SectionLoading label="Loading details" /></div>;
  const data = detail.data;
  if (detail.isError || !data) return <div className="space-y-4">{header(undefined)}<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-card p-4 text-sm"><p>This business could not be loaded. {humanErrorMessage(detail.error)}</p><Button size="sm" variant="outline" className={sectionButton} onClick={() => void detail.refetch()}>Try again</Button></div></div>;

  const { business, masterLead, qualificationDecision: decision } = data;
  const next = NEXT[data.safeNextAction] ?? { title: plainLabel(data.safeNextAction), help: "Read the details below before you do anything else." };
  const busy = lookup.isPending || approve.isPending;
  // The server refuses these; saying why beats a button that fails.
  const lookupBlock = business.record_class === "canonical" ? null : "Lookups only run for businesses that have been checked and added to the inventory.";
  const approveBlock = user?.role !== "admin" ? "An administrator has to approve it." : !business.email_selected_candidate_hash ? "It cannot be approved yet, because the lookup has not settled on one address." : null;
  const block = next.run === "lookup" ? lookupBlock : next.run === "approve" ? approveBlock : null;
  const conflicts = data.conflictCount ?? 0, suppressed = masterLead?.suppression_reason, unchecked = business.record_class !== "canonical" && business.record_class !== "production";
  const planned = plan.data?.routePlan.recipes ?? [];
  const warnings = [
    suppressed || masterLead?.status === "suppressed" ? <Warning key="stop"><p className="font-medium">Do not contact this business.</p>{suppressed && <p className="text-muted-foreground">{plainLabel(suppressed)}</p>}</Warning> : null,
    data.existingContactMatch ? <Warning key="match" action={<Link href={`/dashboard/contacts/${data.existingContactMatch.id}`} className={`${textLink} inline-flex min-h-11 items-center lg:min-h-8`} data-testid="link-possible-contact">Open the contact</Link>}>
      <p className="font-medium">A contact may already exist for this business.</p><p className="text-muted-foreground">Nobody has confirmed that they are the same. Compare the names and details before you treat them as linked.</p>{data.existingContactMatch.emailStatus && <p className="text-muted-foreground">That contact's email: {data.existingContactMatch.emailStatus === "unvalidated" ? "not checked" : plainLabel(data.existingContactMatch.emailStatus).toLowerCase()}.</p>}</Warning>
      : data.contactMatchAvailable !== true ? <Warning key="match-unknown"><p className="font-medium">We could not check for a matching contact.</p><p className="text-muted-foreground">Search contacts yourself before adding this business.</p></Warning> : null,
    data.conflictEvidenceAvailable === false ? <Warning key="conflict-unknown"><p className="font-medium">We could not check for open problems.</p><p className="text-muted-foreground">There may be some. Reload the page before you go on.</p></Warning>
      : conflicts > 0 ? <Warning key="conflicts"><p className="font-medium">{plural(conflicts, "open problem")} with this record.</p><p className="text-muted-foreground">Its details disagree with another business. Settle this before it becomes a contact.</p></Warning> : null,
    data.isStale ? <Warning key="stale"><p className="font-medium">The email was checked more than 180 days ago.</p><p className="text-muted-foreground">Check it again before anyone uses it.</p></Warning> : null,
    data.fieldClaim ? <Warning key="field"><p className="font-medium">{data.fieldClaim.claimedByEmail ? staffName(data.fieldClaim.claimedByEmail) : "Somebody"} is visiting this business.</p><p className="text-muted-foreground">{data.fieldClaim.claimedAt ? `Since ${formatBusinessDateTime(data.fieldClaim.claimedAt)}. ` : ""}Every other check still applies.</p></Warning> : null,
    unchecked ? <Warning key="class"><p className="font-medium">{!business.record_class || business.record_class === "unknown" ? "Nobody has checked that this is a real business yet." : "This is a test record, not a real business."}</p></Warning> : null,
  ].filter(Boolean);
  // Only the partly hidden address goes on screen, never the full one.
  const email = data.winnerSelection?.masked_value, onFile = !!business.main_email;

  return (
    <div className="space-y-4">
      {header(business)}
      <SearchRecordSelection type="location" businessId={businessId} />
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]" data-testid="business-detail-layout">
        <div className="min-w-0 space-y-4" data-testid="business-detail-main">
          <section className="rounded-lg border border-l-4 border-l-primary bg-card p-4 text-sm" aria-label="What to do next" data-testid="business-next-step">
            <p className="text-muted-foreground">What to do next</p>
            <h2 className="text-lg font-semibold">{next.title}</h2>
            <p className="mt-1 max-w-[70ch]">{next.help}</p>
            {block && <p className="mt-2 font-medium" data-testid="business-next-blocked">{block}</p>}
            {next.run && !block && <Button className="mt-3 min-h-11" disabled={busy} onClick={() => (next.run === "approve" ? approve : lookup).mutate()} data-testid={next.run === "approve" ? "button-approve-business-email" : "button-business-lookup"}>{busy ? "Working…" : next.button}</Button>}
            {next.review && <Button asChild variant="outline" className="mt-3 min-h-11"><Link href="/dashboard/lead-ops?tab=staging">Open the review list</Link></Button>}
          </section>

          {warnings.length > 0 ? <Panel title="Check first" testId="business-check-first"><ul className="divide-y text-sm">{warnings}</ul></Panel>
            : <p className="rounded-lg border bg-card p-4 text-sm" data-testid="business-check-first">No matching contact and no open problems were found.</p>}
          <WebsiteProvenanceNotice website={business.website_domain} sourceTypes={data.sourceLinks.map(link => link.source_type)} />

          <Panel title="Email" testId="business-email">
            <dl className="divide-y text-sm">
              <Fact label={email ? "Address, partly hidden" : "Address"}><span className="break-all">{email || (onFile ? "On file, not chosen yet" : NOT_RECORDED)}</span></Fact>
              <Fact label="Result">{businessEmailStatus({ email_discovery_status: data.emailDiscoveryStatus })}</Fact>
              {data.emailValidationUpdatedAt && <Fact label="Last checked">{formatBusinessDate(data.emailValidationUpdatedAt)}</Fact>}
              {business.email_outreach_catch_all_approved_at && <Fact label="Approved for outreach">{formatBusinessDate(business.email_outreach_catch_all_approved_at)}</Fact>}
              {(data.emailEvidenceDisplay?.candidateCount ?? 0) > 0 && <Fact label="Other addresses found">{plural(data.emailEvidenceDisplay!.candidateCount, "address", "addresses")}, not checked, so none can be used</Fact>}
              {data.pendingIntent && <Fact label="Email check">{plainLabel(data.pendingIntent.state)}{data.pendingIntent.approval_required ? ", waiting for approval" : ""}</Fact>}
            </dl>
          </Panel>

          <Panel title="Card processors seen" note={data.processorSignals.length ? "Clues from their website. Ask before you rely on them." : undefined} testId="business-processors">
            {data.processorSignals.length ? <ul className="divide-y text-sm">{data.processorSignals.map(signal => <li key={signal.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
              <span className="font-medium">{signal.vendor_name}</span><span className="text-muted-foreground">{Math.round(signal.confidence_score * 100)}% sure{signal.detected_at ? `, seen ${formatBusinessDate(signal.detected_at)}` : ""}</span></li>)}</ul>
              : <p className="text-sm text-muted-foreground">None found yet.</p>}
          </Panel>
        </div>

        <aside className="grid min-w-0 content-start items-start gap-4 md:grid-cols-2 xl:grid-cols-1" aria-label="Fit and where this came from" data-testid="business-detail-rail">
          <Panel title="Fit" testId="business-fit">
            {decision || masterLead ? <dl className="divide-y text-sm">
              {decision && <Fact label="Decision"><Chip tone={decision.disposition === "selected" ? "good" : decision.disposition === "terminal" ? "bad" : "warn"}>{DISPOSITION[decision.disposition] ?? plainLabel(decision.disposition)}</Chip></Fact>}
              {masterLead?.fit_tier && <Fact label="Grade">{masterLead.fit_tier}</Fact>}
              <Fact label="Score">{decision?.score ?? masterLead?.quality_score ?? NOT_RECORDED}</Fact>
              {list(decision?.reason_codes).length > 0 && <Fact label="Why">{list(decision?.reason_codes).join(", ")}</Fact>}
              {list(decision?.missing_field_classes).length > 0 && <Fact label="Still missing">{list(decision?.missing_field_classes).join(", ")}</Fact>}
              {decision && <Fact label="Decided">{formatBusinessDate(decision.created_at)}</Fact>}
              {masterLead?.promoted_at && <Fact label="Became a contact">{formatBusinessDate(masterLead.promoted_at)}</Fact>}
            </dl> : <p className="text-sm text-muted-foreground">Nobody has graded this business yet.</p>}
          </Panel>
          <Panel title="Where this came from" testId="business-sources">
            {data.sourceLinks.length || data.sourceObservations.length ? <ul className="divide-y text-sm">
              {data.sourceLinks.map(link => <li key={link.id} className="py-2.5 first:pt-0"><p className="font-medium">{placeName(link.source_system, link.adapter_source_name)}</p><p className="text-muted-foreground">{link.last_confirmed_at ? `Last seen ${formatBusinessDate(link.last_confirmed_at)}` : "Date not recorded"}</p></li>)}
              {data.sourceObservations.filter(seen => recordedStatus(seen.provenance)).map(seen => <li key={seen.id} className="py-2.5 first:pt-0"><p className="font-medium">Listed as {recordedStatus(seen.provenance)}</p><p className="text-muted-foreground">{placeName(seen.source_system)}, {formatBusinessDate(seen.source_observed_at)}</p></li>)}
            </ul> : <p className="text-sm text-muted-foreground">Not recorded.</p>}
          </Panel>
        </aside>
      </div>

      <details className="group rounded-lg border bg-card text-sm" data-testid="business-lookup-details">
        <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 px-4 font-medium [&::-webkit-details-marker]:hidden">Lookup history and references<ChevronDown className="h-4 w-4 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" /></summary>
        <div className="space-y-4 border-t p-4">
          <dl className="grid gap-x-8 md:grid-cols-2 [&>div]:border-b">
            <Fact label="Free lookup">{plainLabel(business.free_enrichment_status, "Not started")}</Fact>
            <Fact label="Tries">{business.free_enrichment_attempt_count ?? NOT_RECORDED}</Fact>
            {business.free_enrichment_last_error_code && <Fact label="Last problem">{plainLabel(business.free_enrichment_last_error_code)}</Fact>}
            <Fact label="On the review list">{masterLead ? `${plainLabel(masterLead.status)}, since ${formatBusinessDate(masterLead.created_at)}` : "No"}</Fact>
            {data.sourceLinks.map(link => <Fact key={link.id} label={`${placeName(link.source_system, link.adapter_source_name)} reference`}><span className="break-all font-normal">{link.registry_id || link.stable_key}</span></Fact>)}
          </dl>
          <div>
            <h3 className="font-semibold">What a full lookup would use</h3>
            {plan.isLoading ? <p role="status" className="text-muted-foreground">Loading…</p>
              : plan.isError ? <LoadProblem what="The lookup plan" onRetry={() => void plan.refetch()} />
              : planned.length === 0 ? <p className="text-muted-foreground">{plan.data?.routePlan.stopReasons.includes("existing_evidence_sufficient") ? "Nothing. What is already recorded is enough." : "No lookup is planned."}</p>
              : <ul className="mt-1 divide-y">{planned.map((step, index) => <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2"><span>{plainLabel(step.provider)}: {plainLabel(step.operation).toLowerCase()}</span>{step.requiresPaidEligibility && <span className="text-muted-foreground">Paid</span>}</li>)}</ul>}
            <p className="mt-1 text-muted-foreground">This is a plan only. Nothing here runs a paid service.</p>
          </div>
          {next.run !== "lookup" && (lookupBlock ? <p className="text-muted-foreground">{lookupBlock}</p> : <Button variant="outline" className="min-h-11" disabled={busy} onClick={() => lookup.mutate()} data-testid="button-generic-free-enrichment">Start free lookup</Button>)}
        </div>
      </details>
    </div>
  );
}

/** Name, place and how to reach them: what somebody needs to know they are on the right record. */
export function BusinessFacts({ business }: { business: BusinessDetailResponse["business"] }) {
  const site = business.website_domain?.trim(), href = site ? (/^https?:\/\//i.test(site) ? site : `https://${site}`) : null;
  const address = [business.street_address, business.city, business.state].filter(Boolean).join(", ");
  return <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3 text-sm">
    {([["Industry", business.vertical && plainLabel(business.vertical)], ["Phone", business.main_phone && formatPhone(business.main_phone)], ["Website", href && <a href={href} target="_blank" rel="noopener noreferrer" className={`${textLink} -my-3 inline-block break-all py-3`}>{site!.replace(/^https?:\/\//i, "")}</a>], ["Address", address]] as Array<[string, ReactNode]>)
      .map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value || <span className="font-normal text-muted-foreground">{NOT_RECORDED}</span>}</dd></div>)}
  </dl>;
}

export function BusinessDetailPage() {
  const params = useParams<{ id: string }>(), [, navigate] = useLocation(), { user } = useAuth();
  // Return to the inventory list with its remembered search, filters and page. A direct entrance has no
  // remembered list and opens the default inventory; Back never depends on browser history.
  const back = () => navigate(readReturnUrl("inventory", user?.id) ?? "/dashboard/lead-ops?tab=businesses");
  return (
    <CrmPage>
      <BusinessRecord businessId={Number(params.id)} header={business => (
        <RecordHeader>
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="h-11 w-11 shrink-0 p-0 md:w-auto md:px-3" aria-label="Back to the business list" onClick={back}><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-md:sr-only">Back</span></Button>
            <PageTitle className="min-w-0 break-words text-xl font-semibold leading-tight">{business ? business.canonical_name || "Unnamed business" : "Business"}</PageTitle>
          </div>
          {business && <BusinessFacts business={business} />}
        </RecordHeader>
      )} />
    </CrmPage>
  );
}
