import { useLocation } from "wouter";
import { MyMerchantsList } from "@/components/crm/MyMerchantsList";
import { MobileHeader } from "./mobile-parts";

export default function MobileMerchants() {
  const [, setLocation] = useLocation();
  return (
    <div>
      <MobileHeader title="My merchants" back="More" onBack={() => setLocation("/mobile/more")} />
      <div className="p-4"><MyMerchantsList contactHref={(id) => `/mobile/contacts/${id}?from=merchants`} /></div>
    </div>
  );
}
