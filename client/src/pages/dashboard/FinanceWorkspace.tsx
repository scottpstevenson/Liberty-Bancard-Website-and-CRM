import {PageHeadingLevel} from "@/components/ui/page-header";
import {Link,useSearch} from 'wouter';
import {Upload} from "lucide-react";
import {Button} from "@/components/ui/button";
import {CrmPage,CrmPageHeader} from '@/components/crm/CrmPresentation';
import {financeWorkspaceUrl} from '@/lib/crm-destination-state';
import FinancialHub from './FinancialHub';
export default function FinanceWorkspace(){
 const revenueView=new URLSearchParams(useSearch()).get("revenueView"),importing=revenueView==="reconcile"||revenueView==="history";
 return <CrmPage className="space-y-4"><CrmPageHeader title="Finance"
  secondaryActions={<Link className="inline-flex min-h-11 items-center px-2 text-sm underline" href="/dashboard/reporting?tab=overview">Back to Reports</Link>}
  primaryAction={importing?undefined:<Button asChild variant={revenueView==="payouts"?"outline":"default"} className="min-h-11"><Link data-testid="button-finance-import" href={financeWorkspaceUrl("financialTab=revenue&revenueView=reconcile")}><Upload className="mr-2 h-4 w-4" aria-hidden="true"/>Import statement</Link></Button>}/>
  <PageHeadingLevel level={2}><FinancialHub buildUrl={financeWorkspaceUrl}/></PageHeadingLevel></CrmPage>;
}
