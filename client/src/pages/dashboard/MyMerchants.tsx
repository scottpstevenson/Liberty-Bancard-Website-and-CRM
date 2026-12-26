import { CrmPage, PageHeader } from "@/components/crm/CrmPresentation";
import { MyMerchantsList } from "@/components/crm/MyMerchantsList";

export default function MyMerchants() {
  return (
    <CrmPage>
      <PageHeader title="My merchants" subtitle="Where each merchant you signed is now, and what is still missing." />
      <MyMerchantsList contactHref={(id) => `/dashboard/contacts/${id}`} />
    </CrmPage>
  );
}
