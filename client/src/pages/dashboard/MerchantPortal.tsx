import { useEffect, useRef } from "react";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { PageTabs } from "@/components/crm/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import type { MerchantProfile } from "@shared/schema";
import { AccountTab } from "@/components/merchant-portal/AccountSection";
import { ChargebacksTab } from "@/components/merchant-portal/ChargebacksSection";
import { DocumentsTab } from "@/components/merchant-portal/DocumentsSection";
import { GuideSection } from "@/components/merchant-portal/GuideSection";
import { HomeSection } from "@/components/merchant-portal/HomeSection";
import { OnboardingSection } from "@/components/merchant-portal/OnboardingSection";
import { FinancialTab } from "@/components/merchant-portal/PaymentsSection";
import { MoreSection } from "@/components/merchant-portal/PortalNavigation";
import { ReferralTab } from "@/components/merchant-portal/ReferralSection";
import { SupportTab } from "@/components/merchant-portal/SupportSection";
import { ALL_SECTIONS, usePortalSection, type PortalSection } from "@/components/merchant-portal/portal-nav";

/** Staff have no merchant sidebar here, so they get the same sections as tabs. */
const STAFF_TABS = (["guide", "account", "financial", "onboarding", "documents", "support", "referrals", "chargebacks"] as const)
  .map((key) => ({ value: key as string, label: ALL_SECTIONS.find((item) => item.key === key)!.label, testId: `tab-${key}` }));

export default function MerchantPortal() {
  const [section, setSection] = usePortalSection();
  const { user } = useAuth();
  const isMerchant = user?.role === "merchant";
  const isStaffAdmin = user?.role === "admin" || user?.role === "manager";

  const { data: profile, isLoading, isError, refetch } = useCrmQuery<MerchantProfile | null>({
    queryKey: ["/api/merchant-profile"],
    queryFn: async () => {
      const res = await fetch("/api/merchant-profile", { credentials: "include" });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error("Failed to fetch profile");
      return res.json();
    },
  });

  // Each section starts at its top, like a page of its own.
  const shown = useRef(section);
  useEffect(() => {
    if (shown.current === section) return;
    shown.current = section;
    const main = document.getElementById("liberty-main");
    if (main) main.scrollTop = 0;
  }, [section]);

  const open: PortalSection = isMerchant || STAFF_TABS.some((tab) => tab.value === section) ? section : "guide";
  const content = (
    <div data-testid={`tab-content-${open}`}>
      {open === "home" && <HomeSection profile={profile} isLoading={isLoading} onNavigate={setSection} />}
      {open === "more" && <MoreSection />}
      {open === "guide" && <GuideSection />}
      {open === "account" && <AccountTab profile={profile} isLoading={isLoading} isAdmin={isStaffAdmin} />}
      {open === "financial" && <FinancialTab />}
      {open === "onboarding" && <OnboardingSection dealId={profile?.dealId} onNavigate={setSection} />}
      {open === "documents" && <DocumentsTab contactId={profile?.contactId} dealId={profile?.dealId} />}
      {open === "support" && <SupportTab contactId={profile?.contactId} />}
      {open === "referrals" && <ReferralTab profile={profile} />}
      {open === "chargebacks" && <ChargebacksTab />}
    </div>
  );
  const title = !isMerchant ? "Merchant portal" : open === "home" ? (user?.firstName ? `Welcome, ${user.firstName}` : "Welcome") : ALL_SECTIONS.find((item) => item.key === open)!.label;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4" data-testid="merchant-portal">
      <PageTitle className="break-words text-2xl font-bold" data-testid="text-portal-title">{title}</PageTitle>
      {isError && <p role="alert" className="text-sm">Your account could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void refetch()}>Try again</Button></p>}
      {isMerchant ? content : (
        <PageTabs label="Merchant account sections" value={open} tabs={STAFF_TABS} onChange={(value) => setSection(value as PortalSection)} testId="tab-navigation">{content}</PageTabs>
      )}
    </div>
  );
}
