import { humanErrorMessage } from "@/lib/api-error";
import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useUrlParam } from "@/hooks/use-url-param";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useIsMobile } from "@/hooks/use-mobile";
import { NewRequestsLane } from "@/components/crm/NewRequestsLane";
import { IntakeTriage } from "@/components/intake/IntakeTriage";
import { queryClient } from "@/lib/queryClient";
import { intakeCohortLabels, intakeCohortState, typedTabUrl, workReturnFromSearch } from "@/lib/crm-destination-state";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { RefreshCw, ChevronLeft, ChevronRight } from "lucide-react";
import { InboundRequestList, type InboundRequestRow } from "./InboundRequestList";
import { GoogleVoiceCaptureCard } from "./GoogleVoiceCaptureCard";
import { GhlCallCaptureCard } from "./GhlCallCaptureCard";
const SOURCE_CLASSES = ["all", "sales_request", "support_request", "fulfillment_request", "partner_application_request", "privacy_request", "content_reputation", "marketing_opt_in", "imported_provider_event"];
const LIFECYCLES = ["all", "claimed", "processing", "accepted", "completed", "failed", "cancelled", "review_required"];
const RECORD_VIEWS = ["new", "operational", "follow_up", "possible_tests", "staff_tests", "all"];
/** Submissions opens on the leads that need a decision; the older entrance keeps the plain list. */
const SUBMISSION_VIEWS = [["new", "New leads"], ["operational", "All requests"], ["follow_up", "Follow-up"], ["staff_tests", "Staff tests"]] as const;
const LIST_VIEWS = [["operational", "All requests"], ["staff_tests", "Staff tests"]] as const;
const FILTER_CLASS = "min-h-11 min-w-0 flex-1 rounded-md border bg-background px-3 text-base sm:min-h-9 sm:flex-none sm:text-sm";
/** Shared worklist: both intake entrances read the same retained requests and review actions. */
export function InboundOperationsPanel({basePath="/dashboard/lead-ops", enabled=true}: {basePath?: string; enabled?: boolean}) {
  const { user } = useAuth();
  const urlSearch = useSearch();
  const [,navigate] = useLocation();
  const crmFetch = async (url: string, signal?: AbortSignal) => {
    const response = await fetch(url, {credentials:"include", signal});
    if (!response.ok) throw new Error(response.status === 403 ? "You do not have permission to view these requests." : "Requests could not be loaded.");
    return response.json();
  };
  const [inboundPage, setInboundPage] = useUrlParam("formPage", 0, raw => /^\d{1,6}$/.test(raw) ? Number(raw) : undefined);
  const [inboundSourceClass, setInboundSourceClass] = useUrlParam("formType", "all", raw => SOURCE_CLASSES.includes(raw) ? raw : undefined);
  const [inboundLifecycle, setInboundLifecycle] = useUrlParam("formStatus", "all", raw => LIFECYCLES.includes(raw) ? raw : undefined);
  const submissions = basePath === "/dashboard/intake";
  const management = user?.role === "admin" || user?.role === "manager";
  const isMobile = useIsMobile();
  const [phoneOpen, setPhoneOpen] = useState(false);
  const INBOUND_LIMIT = isMobile ? 10 : 25;
  // Short-reference lookup. The reference is the one a requester sees in their confirmation; it is also carried in the
  // URL (?ref=) so a notification or a shared link opens the exact request.
  const refFromUrl = (new URLSearchParams(urlSearch).get("ref") ?? "").trim().toUpperCase().slice(0, 8);
  const [inboundRef, setInboundRef] = useState(refFromUrl);
  const [inboundRefInput, setInboundRefInput] = useState(refFromUrl);
  const [inboundRefError, setInboundRefError] = useState<string | null>(null);
  useEffect(() => {
    setInboundRef(refFromUrl);
    setInboundRefInput(refFromUrl);
    setInboundRefError(null);
  }, [refFromUrl]);
  // Registered group selector (?intake=received|needs_review|statement_attention) opened from a Today/Overview count. The server
  // filters with the predicate that produced the count; an invalid selector is reported, never widened to the full list.
  const intakeSelection = intakeCohortState(urlSearch);
  const intakeCohortKey = intakeSelection.cohort ? `${intakeSelection.cohort}:${intakeSelection.days ?? ""}` : "";
  // A link that names a request, a group or a filter opens the list it describes.
  const specific = !!refFromUrl || !!intakeSelection.cohort || intakeSelection.issues.length > 0 || inboundSourceClass !== "all" || inboundLifecycle !== "all";
  const [storedView, setRecordView] = useUrlParam("formView", !submissions || specific ? "operational" : new URLSearchParams(urlSearch).has("intakeQueue") ? "follow_up" : "new", raw => RECORD_VIEWS.includes(raw) ? raw : undefined);
  const recordView = !submissions && (storedView === "new" || storedView === "follow_up") ? "operational" : storedView;
  const listed = recordView !== "new" && recordView !== "follow_up";
  // Leaving a lookup or a linked group lands on the full list, not on another queue.
  const showAll = () => {
    const context = new URLSearchParams(urlSearch);
    context.delete("ref");
    navigate(typedTabUrl(basePath, context.toString(), window.location.hash, submissions ? { tab: "forms", formView: "operational" } : { tab: "pipeline" }));
  };
  const clearIntakeCohort = showAll;
  const applyInboundRef = (raw: string) => {
    const value = raw.trim().toUpperCase();
    if (value === "") {
      setInboundRef("");
      setInboundRefError(null);
      showAll();
      return;
    }
    if (!/^[0-9A-F]{4,8}$/.test(value)) {
      setInboundRefError("A reference is 4 to 8 characters using the digits 0-9 and the letters A-F.");
      return;
    }
    setInboundRefError(null);
    setInboundRef(value);
    setInboundPage(0);
    navigate(typedTabUrl(basePath, urlSearch, window.location.hash, { tab: basePath === "/dashboard/intake" ? "forms" : "pipeline", ref: value }));
  };

  const inboundParams = new URLSearchParams({
    limit: String(INBOUND_LIMIT),
    offset: String(inboundPage * INBOUND_LIMIT),
    ...(inboundSourceClass !== "all" ? { sourceClass: inboundSourceClass } : {}),
    ...(inboundLifecycle !== "all" ? { lifecycleState: inboundLifecycle } : {}),
    ...(inboundRef ? { ref: inboundRef } : {}),
    ...(!inboundRef && !intakeSelection.cohort && listed ? { recordView } : {}),
    ...(intakeSelection.cohort ? { cohort: intakeSelection.cohort, ...(intakeSelection.days ? { days: String(intakeSelection.days) } : {}) } : {}),
  });
  const inboundRequestsQuery = useCrmQuery<InboundRequestRow[]>({
    queryKey: ["/api/lead-ops/inbound-requests", inboundPage, inboundSourceClass, inboundLifecycle, inboundRef, intakeCohortKey, recordView],
    queryFn: ({ signal }) => crmFetch(`/api/lead-ops/inbound-requests?${inboundParams}`, signal),
    enabled: enabled && listed,
  });
  const inboundRequests = inboundRequestsQuery.data || [];
  const possibleTests = useCrmQuery<InboundRequestRow[]>({
    queryKey: ["/api/lead-ops/inbound-requests", "possible_tests"],
    queryFn: ({ signal }) => crmFetch("/api/lead-ops/inbound-requests?recordView=possible_tests&limit=25", signal),
    enabled: enabled && (recordView === "operational" || recordView === "staff_tests") && !specific,
  });
  const suspects = specific ? [] : possibleTests.data ?? [];
  const suspectCount = suspects.length === 25 ? "25 or more" : String(suspects.length);
  const chooseView = (value: string) => { setInboundPage(0); setRecordView(value); };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Request view">
        {(submissions ? SUBMISSION_VIEWS : LIST_VIEWS).map(([value, text]) => {
          const active = !specific && (recordView === value || (value === "staff_tests" && recordView === "possible_tests"));
          return <Button key={value} type="button" size="sm" variant={active ? "secondary" : "ghost"} aria-pressed={active} className="min-h-11 md:min-h-9"
            onClick={() => { if (specific) navigate(`${basePath}?${new URLSearchParams({ tab: submissions ? "forms" : "pipeline", formView: value })}`); else chooseView(value); }} data-testid={`form-view-${value}`}>{text}</Button>;
        })}
      </div>
      {recordView === "new" && <NewRequestsLane variant="page" />}
      {recordView === "follow_up" && <IntakeTriage kind="forms" />}
      {listed && recordView === "staff_tests" && suspects.length > 0 && (
        <section className="overflow-hidden rounded-lg border bg-card" aria-label="Possible staff tests" data-testid="possible-staff-tests">
          <div className="border-b px-4 py-3"><h3 className="text-base font-semibold">Possible staff tests ({suspectCount})</h3>
            <p className="text-sm text-muted-foreground">Their names look like tests, but nobody has confirmed it. They stay in the customer lists until you mark them.</p></div>
          <InboundRequestList requests={suspects} isLoading={false} isAdmin={user?.role === "admin"} confirmTests />
        </section>
      )}
      {listed && <Card className="shadow-sm" data-testid="card-inbound-operations">
        <CardHeader className="space-y-2 px-4 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle className="mr-auto w-full text-base sm:w-auto">{recordView === "staff_tests" ? "Confirmed staff tests" : recordView === "possible_tests" ? "Possible staff tests" : "Intake: website requests"}</CardTitle>
          <form
            className="flex w-full flex-wrap items-start gap-2 sm:w-auto"
            onSubmit={(event) => { event.preventDefault(); applyInboundRef(inboundRefInput); }}
            data-testid="form-inbound-ref-lookup"
          >
            <div className="min-w-0 flex-1 sm:w-48 sm:flex-none">
              <label htmlFor="inbound-ref-input" className="sr-only">Request reference</label>
              <Input
                id="inbound-ref-input"
                value={inboundRefInput}
                onChange={(event) => setInboundRefInput(event.target.value)}
                placeholder="Reference, e.g. 269B66AF"
                title="The reference from the requester's confirmation"
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={8}
                className="min-h-11 sm:min-h-9"
                aria-invalid={inboundRefError ? true : undefined}
                aria-describedby={inboundRefError ? "inbound-ref-error" : undefined}
                data-testid="input-inbound-ref"
              />
              {inboundRefError && <p id="inbound-ref-error" role="alert" className="mt-1 text-xs text-destructive" data-testid="text-inbound-ref-error">{inboundRefError}</p>}
            </div>
              <Button type="submit" variant="outline" className="min-h-11 sm:min-h-9" data-testid="button-inbound-ref-lookup">Find request</Button>
              {(inboundRef || inboundRefInput) && (
                <Button type="button" variant="ghost" className="min-h-11 sm:min-h-9" onClick={() => { setInboundRefInput(""); applyInboundRef(""); }} data-testid="button-inbound-ref-clear">
                  Show all
                </Button>
              )}
          </form>
            <select aria-label="Form request type" className={FILTER_CLASS} value={inboundSourceClass} onChange={(event) => { setInboundSourceClass(event.target.value); setInboundPage(0); }}>
              <option value="all">All request types</option>
              <option value="sales_request">Sales request</option>
              <option value="support_request">Support request</option>
              <option value="fulfillment_request">Equipment order</option>
              <option value="partner_application_request">Partner application</option>
              <option value="privacy_request">Privacy request</option>
              <option value="content_reputation">Content and reputation</option>
              <option value="marketing_opt_in">Marketing opt-in</option>
              <option value="imported_provider_event">Imported provider event</option>
            </select>
            <select aria-label="Form request status" className={FILTER_CLASS} value={inboundLifecycle} onChange={(event) => { setInboundLifecycle(event.target.value); setInboundPage(0); }}>
              <option value="all">All statuses</option>
              <option value="claimed">Received</option>
              <option value="processing">Processing</option>
              <option value="accepted">Accepted</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
              <option value="cancelled">Cancelled</option>
              <option value="review_required">Needs review</option>
            </select>
            <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 sm:h-9 sm:w-9" aria-label="Refresh requests" title="Refresh"
              onClick={() => queryClient.invalidateQueries({ queryKey: ["/api/lead-ops/inbound-requests"] })} disabled={inboundRequestsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${inboundRequestsQuery.isFetching ? "animate-spin" : ""}`} aria-hidden />
            </Button>
          </div>
          {recordView === "operational" && suspects.length > 0 && (
            <p className="text-sm text-muted-foreground" data-testid="notice-possible-tests">
              {suspects.length === 1 ? "1 request looks" : `${suspectCount} requests look`} like a staff test and {suspects.length === 1 ? "is" : "are"} listed last.{" "}
              <button type="button" className="min-h-11 font-medium text-foreground underline underline-offset-4 sm:min-h-0" onClick={() => chooseView("staff_tests")}>Check {suspects.length === 1 ? "it" : "them"}</button>
            </p>
          )}
          {workReturnFromSearch(urlSearch) && (
            <p className="pt-1 text-xs" data-testid="inbound-work-return">
              <a className="text-blue-600 hover:underline inline-flex items-center min-h-11 lg:min-h-0" href={workReturnFromSearch(urlSearch)!}>Back to Work</a>
            </p>
          )}
          {(intakeSelection.cohort || intakeSelection.issues.length > 0) && (
            <div className="flex flex-wrap items-center gap-2 pt-2 text-xs" data-testid="inbound-intake-cohort">
              {intakeSelection.cohort && (
                <>
                  <Badge variant="secondary" data-testid="inbound-intake-cohort-label">
                    {intakeCohortLabels[intakeSelection.cohort]}{intakeSelection.days ? ` (last ${intakeSelection.days} days)` : ""}
                  </Badge>
                  <span className="text-muted-foreground">The requests counted under this name on Today and Overview.</span>
                  <Button type="button" variant="ghost" size="sm" className="min-h-11 sm:min-h-8" onClick={clearIntakeCohort} data-testid="button-inbound-intake-cohort-clear">Show all requests</Button>
                </>
              )}
              {intakeSelection.issues.length > 0 && <span role="alert" className="text-destructive" data-testid="inbound-intake-cohort-issue">{intakeSelection.issues[0].reason}</span>}
            </div>
          )}
          {inboundRef && !inboundRequestsQuery.isError && !inboundRequestsQuery.isLoading && (
            <p className="text-xs text-muted-foreground pt-1" role="status" data-testid="text-inbound-ref-result">
              {inboundRequests.length === 0
                ? `No request starts with ${inboundRef}. Check the reference exactly as shown in the confirmation.`
                : inboundRequests.length === 1
                  ? `Showing the request that starts with ${inboundRef}.`
                  : `${inboundRequests.length} requests start with ${inboundRef}. Enter more characters of the reference to narrow it to one.`}
            </p>
          )}
        </CardHeader>
        <CardContent className="p-0">
          {inboundRequestsQuery.isError ? (
            <div className="px-4 sm:px-6 py-8 space-y-3" role="alert" data-testid="inbound-unavailable">
              <p className="text-sm text-destructive">
                Requests are unavailable right now, so this is not an all-clear. {humanErrorMessage(inboundRequestsQuery.error, "")}
              </p>
              <Button variant="outline" className="min-h-11 sm:min-h-9" onClick={() => inboundRequestsQuery.refetch()} data-testid="button-inbound-retry">Retry</Button>
            </div>
          ) : (
            <InboundRequestList requests={inboundRequests} isLoading={inboundRequestsQuery.isLoading} isAdmin={user?.role === "admin"} expanded={!!inboundRef && inboundRequests.length === 1}
              emptyText={recordView === "staff_tests" ? "No confirmed staff tests." : undefined} />
          )}
        </CardContent>
        <div className="flex flex-col gap-2 border-t px-4 py-2 sm:flex-row sm:items-center sm:justify-between">
          <span className="text-xs text-muted-foreground">
            {inboundRequestsQuery.isLoading ? "Loading requests…" : `Page ${inboundPage + 1} · up to ${INBOUND_LIMIT} requests`}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled={inboundPage === 0 || inboundRequestsQuery.isFetching} onClick={() => setInboundPage(inboundPage - 1)}>
              <ChevronLeft className="h-4 w-4 mr-1" /> Previous
            </Button>
            <Button variant="outline" size="sm" className="min-h-11 sm:min-h-8" disabled={inboundRequests.length < INBOUND_LIMIT || inboundRequestsQuery.isFetching} onClick={() => setInboundPage(inboundPage + 1)}>
              Next <ChevronRight className="h-4 w-4 ml-1" />
            </Button>
          </div>
        </div>
      </Card>}
      {management && (
        <details className="rounded-lg border bg-card" open={phoneOpen} onToggle={(event) => setPhoneOpen(event.currentTarget.open)} data-testid="phone-capture">
          <summary className="flex min-h-11 cursor-pointer items-center px-4 text-sm font-medium">Phone call capture</summary>
          {phoneOpen && <div className="space-y-4 border-t p-4"><GhlCallCaptureCard /><GoogleVoiceCaptureCard /></div>}
        </details>
      )}
    </div>
  );
}
