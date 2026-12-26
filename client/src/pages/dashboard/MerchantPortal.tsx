import { useEffect, useRef, useState } from "react";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { PageTabs } from "@/components/crm/PageTabs";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import type { MerchantProfile } from "@shared/schema";
import { AccountTab } from "@/components/merchant-portal/AccountSection";
import { ChargebackBanner, MerchantChargebacks } from "@/components/portal/MerchantChargebacks";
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
  const [supportSubject, setSupportSubject] = useState<string | null>(null);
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
      {open === "onboarding" && <OnboardingSection dealId={profile?.dealId} accountStatus={profile?.accountStatus} onNavigate={setSection} />}
      {open === "documents" && <DocumentsTab contactId={profile?.contactId} dealId={profile?.dealId} />}
      {open === "support" && <SupportTab contactId={profile?.contactId} subject={supportSubject} onSubjectUsed={() => setSupportSubject(null)} />}
      {open === "referrals" && <ReferralTab profile={profile} />}
      {open === "chargebacks" && <MerchantChargebacks titled={!isMerchant} onMessageSupport={(subject) => { setSupportSubject(subject); setSection("support"); }} />}
    </div>
  );
  const title = !isMerchant ? "Merchant portal" : open === "home" ? (user?.firstName ? `Welcome, ${user.firstName}` : "Welcome") : ALL_SECTIONS.find((item) => item.key === open)!.label;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4" data-testid="merchant-portal">
      <PageTitle className="break-words text-2xl font-bold" data-testid="text-portal-title">{title}</PageTitle>
      {/* Without the account, every section would be guessing, so none of them is shown. */}
      {isError && !profile ? (
        <div role="alert" className="space-y-3 rounded-lg border bg-card p-6" data-testid="portal-load-error">
          <h2 className="text-lg font-semibold">We could not load your account</h2>
          <p className="text-sm">This is a problem on our side. Nothing about your account has changed. Try again, or call <a className="underline" href="tel:7863759726">786-375-9726</a>.</p>
          <Button className="min-h-11" onClick={() => void refetch()} data-testid="button-portal-retry">Try again</Button>
        </div>
      ) : isLoading ? (
        <div role="status" aria-label="Loading your account" className="space-y-3" data-testid="portal-loading"><Skeleton className="h-12 w-full" /><Skeleton className="h-10 w-full" /><Skeleton className="h-40 w-full" /></div>
      ) : isMerchant ? (
        <>
          {open !== "chargebacks" && <ChargebackBanner onOpen={() => setSection("chargebacks")} />}
          {content}
        </>
      ) : (
        <PageTabs label="Merchant account sections" value={open} tabs={STAFF_TABS} onChange={(value) => setSection(value as PortalSection)} testId="tab-navigation">{content}</PageTabs>
      )}
    </div>
  );
}
