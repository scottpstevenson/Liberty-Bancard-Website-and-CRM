import { AlertTriangle, BookOpen, ClipboardList, CreditCard, FileText, Gift, Headphones, Home, MoreHorizontal, User, type LucideIcon } from "lucide-react";
import { usePortalTab } from "@/hooks/use-portal-tab";
import { useAuth } from "@/hooks/use-auth";
import { useCrmQuery } from "@/hooks/use-crm-query";
import type { MerchantServiceData } from "@/components/crm/PortalConversation";
import { MERCHANT_PORTAL_PATH } from "@shared/merchant-access";
import { showSetupChecklist } from "@shared/merchant-progress";

export type PortalSection = "home" | "financial" | "documents" | "support" | "more" | "onboarding" | "chargebacks" | "account" | "referrals" | "guide";
export type PortalItem = { key: PortalSection; label: string; about: string; icon: LucideIcon };

/** The four places a merchant uses most. They are in the sidebar on a computer and in the bar at the bottom of a phone. */
export const MAIN_SECTIONS: PortalItem[] = [
  { key: "home", label: "Home", about: "", icon: Home },
  { key: "financial", label: "Payments", about: "", icon: CreditCard },
  { key: "documents", label: "Documents", about: "", icon: FileText },
  { key: "support", label: "Support", about: "", icon: Headphones },
];
export const MORE_ITEM: PortalItem = { key: "more", label: "More", about: "", icon: MoreHorizontal };
/** Everything else. A phone lists these under More. */
export const OTHER_SECTIONS: PortalItem[] = [
  { key: "onboarding", label: "Onboarding", about: "Your steps until you can take payments", icon: ClipboardList },
  { key: "chargebacks", label: "Chargebacks", about: "Disputed payments and their dates", icon: AlertTriangle },
  { key: "account", label: "My account", about: "Merchant ID, pricing and rate review", icon: User },
  { key: "referrals", label: "Refer a business", about: "Your referral link and credits", icon: Gift },
  { key: "guide", label: "Guides", about: "How the portal and your account work", icon: BookOpen },
];
export const ALL_SECTIONS: PortalItem[] = [...MAIN_SECTIONS, MORE_ITEM, ...OTHER_SECTIONS];
const KEYS = ALL_SECTIONS.map((item) => item.key);

/** The open section, from the address. Older links such as ?portalTab=financial and #documents still open the right one. */
export function usePortalSection() {
  const { user } = useAuth();
  // Staff who look at this page have no merchant home, so they start on the guides.
  return usePortalTab<PortalSection>(KEYS, user?.role === "merchant" ? "home" : "guide");
}

export const portalHref = (key: PortalSection) => key === "home" ? MERCHANT_PORTAL_PATH : `${MERCHANT_PORTAL_PATH}?portalTab=${key}`;

/** The name of the open portal page for the browser tab. Null on any other page. */
export const portalPageName = (path: string, search: string) => path !== MERCHANT_PORTAL_PATH ? null
  : (ALL_SECTIONS.find((item) => item.key === new URLSearchParams(search).get("portalTab")) ?? MAIN_SECTIONS[0]).label;

/** The merchant's own progress and next step. Only a merchant login may read it. */
export function useMerchantService() {
  const { user } = useAuth();
  return useCrmQuery<MerchantServiceData>({ queryKey: ["/api/merchant-portal/service-home"], enabled: user?.role === "merchant" });
}

/** Onboarding leaves the menu once the merchant is live. It stays while the answer is not known. */
export function useOtherSections() {
  const progress = useMerchantService().data?.progress;
  return OTHER_SECTIONS.filter((item) => item.key !== "onboarding" || !progress || showSetupChecklist(progress));
}
