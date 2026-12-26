import { OriginalRequestCard } from "@/components/crm/OriginalRequestCard";
import {CompanyPartnerReferrals} from '@/components/crm/CompanyPartnerReferrals';
import {RecordChangeDrawer,type MasterAction} from '@/components/crm/RecordChangeActions';
import {companyReturn} from "@/lib/company-return";
import {CompanyWorkspaceFacets} from "@/components/crm/CompanyWorkspaceFacets";
import {CompanyRecordEditor} from "@/components/crm/CompanyRecordEditor";
import "@/styles/crm-domain-design.css";
import {ShareRecord} from "@/components/crm/Collaboration";
import { Link, useParams, useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { apiRequest, protectedContextToken } from "@/lib/queryClient";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useHeadingLevel, PageTitle } from "@/components/ui/page-header";
import { Label } from "@/components/ui/label";
import { ArrowLeft } from "lucide-react";
import { useState, type ReactNode } from "react";
import { CrmPage, RecordHeader } from "@/components/crm/CrmPresentation";
import { CompanyOwnerDrawer } from "@/components/crm/CompanyOwnerDrawer";
import { RowMenu } from "@/components/crm/RowMenu";
import { readSaveProblem } from "@/lib/record-save-error";
import { OwnershipHistory } from "@/components/crm/OwnershipHistory";
import { CompanyWorkPanels, WhoToContact, type CompanyMainContact, type CompanyPerson, type CompanyWork } from "@/components/crm/CompanyOverview";
import { Panel, textLink } from "@/pages/dashboard/contact-detail-tabs/shared";
import { plainLabel } from "@/lib/plain-label";
import { volumeText } from "@/lib/record-text";
import { NOT_RECORDED } from "@shared/crm-format";

interface Company {
  editVersion:number;
  recordClass?: string;
  id: number;
  legalName: string;
  dba: string | null;
  vertical: string | null;
  address: string | null;
  website: string | null;
  volumeRange: string | null;
  currentProvider: string | null;
  notes: string | null;
  managementType: string;
  localState?: "active" | "archived" | "trashed";
  stewardUserId?: string | null;
  stewardName?: string | null;
  mainContact?: CompanyMainContact | null;
  monthlyVolume?: { value: string; source: keyof typeof VOLUME_SOURCE } | null;
}

const PURCHASING: Record<string, string> = { unified: "One buyer for every location", per_location: "Each location decides", unknown: "Not recorded" };
const VOLUME_SOURCE = { opportunity: "from the latest deal", company: "from company details", contact: "from the main contact" } as const;

export default function CompanyDetail() {
  useAuth();
  const params=useParams<{id:string}>();
  return <CompanyWorkspace key={`${params.id}:${protectedContextToken()}`} />;
}

function CompanyNotOpen({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="container mx-auto max-w-4xl space-y-3 py-6" data-testid="company-not-open">
      <PageTitle className="text-xl font-semibold">Company could not be opened</PageTitle>
      <p className="text-muted-foreground" role="alert">{message}</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild className="min-h-11"><Link href={companyReturn(window.history.state)}>Back to companies</Link></Button>
        {onRetry && <Button className="min-h-11" variant="outline" onClick={onRetry}>Try again</Button>}
      </div>
    </div>
  );
}

function CompanyWorkspace() {
  const {user}=useAuth(), Title=useHeadingLevel()===2?"h2" as const:"h1" as const;
  const canManageMa=user?.role==="admin" || user?.role==="manager";
  const { id } = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const qc = useQueryClient();
  const companyId = Number(id);
  const validCompanyId = Number.isSafeInteger(companyId) && companyId > 0;

  const [ownerOpen, setOwnerOpen] = useState(false);
  const [change, setChange] = useState<MasterAction | null>(null);

  const { data: company, isLoading, isError: companyError, refetch: retryCompany } = useQuery<Company>({
    queryKey: [`/api/companies/${companyId}`],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/companies/${companyId}`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Company record is unavailable");
      return response.json();
    },
    enabled: validCompanyId,
  });

  const work = useQuery<CompanyWork>({
    queryKey: [`/api/companies/${companyId}/work`], enabled: validCompanyId && !!company && !companyError, staleTime: 0, refetchOnWindowFocus: true,
  });
  const { data: linkedContacts, isLoading: contactsLoading, isError: contactsError, refetch: retryContacts } = useQuery<CompanyPerson[]>({
    queryKey: [`/api/companies/${companyId}/contacts`],
    queryFn: async ({ signal }) => {
      const response = await fetch(`/api/companies/${companyId}/contacts`, { credentials: "include", signal });
      if (!response.ok) throw new Error("Company contacts are unavailable");
      return response.json();
    },
    enabled: validCompanyId && !!company && !companyError,
  });

  const setMgmtType = useMutation({
    mutationFn: (managementType: string) =>
      apiRequest("PATCH", `/api/companies/${companyId}/management-type`, { managementType,expectedVersion:company?.editVersion }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`/api/companies/${companyId}`] });
      qc.invalidateQueries({ queryKey: ["/api/companies"] });
      toast({ title: "Purchasing saved" });
    },
    onError: (error) => toast({ title: "Purchasing not saved", description: readSaveProblem(error, "company").message, variant: "destructive" }),
  });

  if (!validCompanyId) {
    return <CompanyNotOpen message="This link does not point to a company." />;
  }
  if (isLoading) {
    return (
      <div className="container max-w-4xl mx-auto py-6 space-y-4" role="status">
        <span className="sr-only">Loading company</span>
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (companyError || !company) {
    return <CompanyNotOpen message="It may not exist, or your account may not have access." onRetry={() => void retryCompany()} />;
  }

  const state = company.localState ?? "active", site = company.website?.trim().replace(/^https?:\/\//i, "");
  const muted = (text: string) => <span className="text-muted-foreground">{text}</span>;
  // Only what somebody has recorded. "Edit details" adds the rest.
  const details = ([["Industry", company.vertical && plainLabel(company.vertical)], ["Address", company.address], ["Website", site && <a href={`https://${site}`} target="_blank" rel="noopener noreferrer" className={`${textLink} inline-block break-all py-3 -my-3`}>{site}</a>], ["Current processor", company.currentProvider]] as Array<[string, ReactNode]>).filter(([, value]) => value);

  return (
    <CrmPage className="space-y-4 crm-domain-design crm-company-record">
      <RecordHeader>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="flex min-w-0 flex-1 basis-72 items-center gap-2">
            <Button variant="ghost" className="h-11 w-11 shrink-0 p-0 md:w-auto md:px-3" aria-label="Back to companies" onClick={() => setLocation(companyReturn(window.history.state),{replace:true})} data-testid="btn-back-company"><ArrowLeft className="h-4 w-4" aria-hidden="true" /><span className="max-md:sr-only">Back</span></Button>
            <div className="min-w-0"><Title className="break-words text-xl font-semibold leading-tight">{company.legalName}</Title>{company.dba && <p className="break-words text-sm text-muted-foreground">DBA {company.dba}</p>}</div>
          </div>
          <div className="flex items-center gap-2">
            <CompanyRecordEditor company={company}/>
            <ShareRecord kind="company" recordId={companyId}/>
            {canManageMa && <RowMenu label={`More actions for ${company.legalName}`} testId="company-more-actions">
              {state === "active" && <DropdownMenuItem onSelect={() => setOwnerOpen(true)}>{company.stewardName ? "Change owner" : "Set owner"}</DropdownMenuItem>}
              {state === "trashed" ? <DropdownMenuItem onSelect={() => setChange("restore")}>Restore from Trash</DropdownMenuItem> : <>
                <DropdownMenuItem onSelect={() => setChange(state === "archived" ? "activate" : "archive")}>{state === "archived" ? "Restore" : "Archive"}</DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onSelect={() => setChange("trash")}>Delete to Trash</DropdownMenuItem></>}
            </RowMenu>}
          </div>
        </div>
        {state !== "active" && <p role="status" className="mt-3 rounded-md border border-amber-500 p-3 text-sm">{state === "archived" ? "This company is archived. Restore it to make changes." : "This company is in Trash. It stays there until an administrator removes it, and it can be restored."}</p>}
        {company.recordClass === "unknown" && <p role="status" className="mt-3 rounded-md border p-3 text-sm">This company has not been checked yet. Confirm it is a real business before onboarding.</p>}
        <dl className="mt-3 flex flex-wrap gap-x-10 gap-y-3 text-sm">
          <div className="min-w-0"><dt className="text-muted-foreground">Owner</dt><dd className="break-words font-medium">{company.stewardName ?? muted("No owner")}{canManageMa && state === "active" && <button type="button" className={`${textLink} -my-3 ml-1 px-2 py-3 font-normal`} aria-label={company.stewardName ? "Change owner" : "Set owner"} onClick={() => setOwnerOpen(true)} data-testid="change-company-owner">{company.stewardUserId || company.stewardName ? "Change" : "Set owner"}</button>}</dd></div>
          <div className="min-w-0"><dt className="text-muted-foreground">Monthly volume</dt><dd className="break-words font-medium">{company.monthlyVolume ? <>{volumeText(company.monthlyVolume.value)}<span className="font-normal text-muted-foreground"> {VOLUME_SOURCE[company.monthlyVolume.source]}</span></> : muted(NOT_RECORDED)}</dd></div>
        </dl>
      </RecordHeader>
      <CompanyWorkspaceFacets companyId={companyId}>{(relatedCompanies) => (
        <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 space-y-4">
            <WhoToContact companyId={companyId} main={company.mainContact} people={linkedContacts} loading={contactsLoading} failed={contactsError} onRetry={() => void retryContacts()} />
            <CompanyWorkPanels companyId={companyId} main={company.mainContact} read={work}><OriginalRequestCard companyId={companyId} /></CompanyWorkPanels>
          </div>
          <aside className="min-w-0 space-y-4">
            <Panel title="Company details">
              <dl className="divide-y text-sm">
                {details.map(([label, value]) => <div key={label} className="flex items-baseline justify-between gap-4 py-2.5"><dt className="shrink-0 text-muted-foreground">{label}</dt><dd className="min-w-0 break-words text-right font-medium">{value}</dd></div>)}
                <div className="space-y-1.5 py-2.5" data-testid="card-company-management-type">
                  <dt className="text-muted-foreground"><Label htmlFor="company-purchasing" className="font-normal">Who buys</Label></dt>
                  <dd><Select value={company.managementType && company.managementType in PURCHASING ? company.managementType : "unknown"} onValueChange={(v) => setMgmtType.mutate(v)} disabled={setMgmtType.isPending || state !== "active"}>
                    <SelectTrigger id="company-purchasing" className="h-11 w-full" data-testid="select-company-mgmt-type"><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(PURCHASING).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectContent>
                  </Select></dd>
                </div>
              </dl>
              {company.notes?.trim() && <div className="border-t pt-3 text-sm"><h4 className="text-muted-foreground">Notes</h4><p className="mt-1 whitespace-pre-wrap break-words">{company.notes}</p></div>}
              <div className="mt-3">{relatedCompanies}</div>
            </Panel>
            <OwnershipHistory entity="company" entityId={companyId} />
            {canManageMa && <CompanyPartnerReferrals companyId={companyId}/>}
          </aside>
        </div>
      )}
      </CompanyWorkspaceFacets>
      {ownerOpen && <CompanyOwnerDrawer open onOpenChange={setOwnerOpen} company={{ id: company.id, legalName: company.legalName, ownerId: company.stewardUserId ?? null, ownerName: company.stewardName ?? null, editVersion: company.editVersion }} />}
      {change && <RecordChangeDrawer kind="company" ids={[company.id]} masterAction={change} open onOpenChange={(open) => { if (!open) setChange(null); }} />}
    </CrmPage>
  );
}
