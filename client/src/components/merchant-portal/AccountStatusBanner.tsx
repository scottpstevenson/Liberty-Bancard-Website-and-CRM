import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Phone, Mail } from "lucide-react";
import type { MerchantProfile } from "@shared/schema";
import { trackPhoneCallClick } from "@/lib/analytics";
import { getStatusBadgeVariant, getStatusColor, getStatusLabel, getStatusTextColor } from "./portal-format";

export function AccountStatusBanner({ profile, isLoading }: { profile: MerchantProfile | null | undefined; isLoading: boolean }) {
  if (isLoading) {
    return (
      <div className="sticky top-14 z-20 rounded-lg border p-3 mb-2">
        <Skeleton className="h-5 w-48" />
      </div>
    );
  }

  const status = profile?.accountStatus || "pending";
  const colorClass = getStatusColor(status);
  const textColorClass = getStatusTextColor(status);

  return (
    <div
      className={`md:sticky md:top-14 z-20 rounded-lg border px-4 pt-3 pb-0 md:py-3 flex flex-wrap items-center gap-x-3 gap-y-0 ${colorClass}`}
      data-testid="account-status-banner"
    >
      <div className="flex items-center flex-wrap gap-2 flex-auto min-w-0">
        {profile ? <Badge variant={getStatusBadgeVariant(status)} className="shrink-0" data-testid="banner-status-badge">
          {getStatusLabel(status)}
        </Badge> : <span className="text-sm" data-testid="banner-no-account">No merchant account is linked to this login yet</span>}
        {profile?.merchantMid && (
          <span className="num text-sm text-muted-foreground" data-testid="banner-mid">
            Merchant ID {profile.merchantMid}
          </span>
        )}
        {profile && !profile.merchantMid && (
          <span className={`text-xs ${textColorClass}`} data-testid="banner-mid-pending">
            {status === "pending" ? "Your merchant ID is assigned after approval" : status === "under_review" ? "Application under review" : ""}
          </span>
        )}
      </div>
      <div className="flex items-center gap-4 text-xs text-muted-foreground shrink-0">
        <a href="tel:7863759726" className="flex min-h-11 items-center gap-1 text-sm hover:text-foreground md:min-h-0 md:text-xs" data-testid="banner-rep-phone"
          onClick={() => trackPhoneCallClick({ sourcePage: "/dashboard/merchant-portal" })}>
          <Phone className="w-3 h-3" />
          786-375-9726
        </a>
        <a href="mailto:support@libertybancard.com" className="hidden items-center gap-1 hover:text-foreground sm:flex" data-testid="banner-rep-email">
          <Mail className="w-3 h-3" />
          support@libertybancard.com
        </a>
      </div>
    </div>
  );
}
