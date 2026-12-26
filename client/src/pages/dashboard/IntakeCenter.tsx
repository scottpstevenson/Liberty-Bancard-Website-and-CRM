import { lazy, Suspense, useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { ArrowLeft, Inbox } from "lucide-react";
import { IntakeRecordDrawerProvider } from "@/components/intake/IntakeRecordActions";
import { CoordinationReview } from "@/components/intake/CoordinationReview";
import { IntakeAutomationStatus } from "@/components/intake/IntakeAutomationStatus";
import { SubmissionList } from "@/components/intake/SubmissionList";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { RowMenu } from "@/components/crm/RowMenu";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PageHeadingLevel } from "@/components/ui/page-header";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";

const WebsiteRequests = lazy(() => import("@/components/lead-ops/InboundOperationsPanel").then((m) => ({ default: m.InboundOperationsPanel })));

/** Links that name one website request, a counted group or a request filter open the detailed request list, not the shared one. */
const DETAIL_KEYS = ["ref", "formView", "intake", "formType", "formStatus", "formPage"];
/** Older links open an application or introduction by its own parameter. They now open its review window. */
const RECORD_KEYS = [["application", "applications"], ["introduction", "introductions"]] as const;

type Tool = "linked" | "email";
const TOOLS: Record<Tool, [string, string]> = {
  linked: ["Submissions that may be linked", "Submissions that share a website, network or web host."],
  email: ["Confirmation emails and follow-up", "What is sent automatically when a form comes in."],
};

export default function IntakeCenter() {
  const { user } = useAuth();
  const search = useSearch();
  const [, navigate] = useLocation();
  const [tool, setTool] = useState<Tool | null>(null);
  const params = new URLSearchParams(search);
  const detailed = DETAIL_KEYS.some((key) => params.has(key));

  useEffect(() => {
    const next = new URLSearchParams(search);
    // "Unassigned" used to be a queue of its own. It is an owner now.
    if (next.get("intakeQueue") === "unassigned") {
      next.delete("intakeQueue"); next.set("owner", "unassigned");
      navigate(`/dashboard/intake?${next}`, { replace: true });
      return;
    }
    for (const [key, kind] of RECORD_KEYS) {
      const id = next.get(key);
      if (!id) continue;
      next.delete(key);
      if (!next.has("reviewKind")) { next.set("reviewKind", kind); next.set("reviewId", id); }
      navigate(`/dashboard/intake?${next}`, { replace: true });
      return;
    }
  }, [search]);

  if (user?.role !== "admin" && user?.role !== "manager") return <CrmDataState state="denied" message="Submissions are available to administrators and managers." />;
  return (
    <IntakeRecordDrawerProvider><CrmPage className="min-w-0 space-y-3" data-testid="intake-center">
      <CrmPageHeader title="Submissions" icon={<Inbox className="h-6 w-6" />} secondaryActions={
        <RowMenu label="More submission tools" text="More" testId="button-submission-tools">
          <DropdownMenuItem onSelect={() => navigate("/dashboard/intake?tab=forms&formView=new")}>Approve or reject leads in bulk</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => navigate("/dashboard/intake?tab=forms&formView=operational")}>Website request details</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTool("linked")}>{TOOLS.linked[0]}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTool("email")}>{TOOLS.email[0]}</DropdownMenuItem>
        </RowMenu>
      } />
      {detailed ? <PageHeadingLevel level={2}>
        <Link href="/dashboard/intake" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary underline-offset-4 hover:underline" data-testid="link-all-submissions"><ArrowLeft className="h-4 w-4" aria-hidden="true" />All submissions</Link>
        <Suspense fallback={<Skeleton className="h-40 w-full" />}><WebsiteRequests basePath="/dashboard/intake" /></Suspense>
      </PageHeadingLevel> : <SubmissionList />}
      <Sheet open={!!tool} onOpenChange={(open) => { if (!open) setTool(null); }}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-2xl">
          <SheetHeader><SheetTitle>{tool && TOOLS[tool][0]}</SheetTitle><SheetDescription>{tool && TOOLS[tool][1]}</SheetDescription></SheetHeader>
          <div className="mt-4">{tool === "linked" ? <CoordinationReview defaultOpen /> : tool === "email" ? <IntakeAutomationStatus defaultOpen /> : null}</div>
        </SheetContent>
      </Sheet>
    </CrmPage></IntakeRecordDrawerProvider>
  );
}
