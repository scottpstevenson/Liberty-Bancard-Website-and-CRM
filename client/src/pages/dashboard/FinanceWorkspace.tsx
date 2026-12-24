import {PageHeadingLevel} from "@/components/ui/page-header";
import {Link} from 'wouter';
import {CrmPage,CrmPageHeader} from '@/components/crm/CrmPresentation';
import {financeWorkspaceUrl} from '@/lib/crm-destination-state';
import FinancialHub from './FinancialHub';
export default function FinanceWorkspace(){return <CrmPage className="space-y-5"><CrmPageHeader title="Finance" secondaryActions={<Link className="inline-flex min-h-11 items-center underline" href="/dashboard/reporting?tab=overview">Back to Reports</Link>}/><PageHeadingLevel level={2}><FinancialHub buildUrl={financeWorkspaceUrl}/></PageHeadingLevel></CrmPage>}
