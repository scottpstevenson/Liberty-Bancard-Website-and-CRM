import { useState } from "react";
import { formatMoney } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { User, Loader2, Calendar, Hash, CreditCard, Activity, ArrowRight, Phone, Mail } from "lucide-react";
import { Link } from "wouter";
import type { MerchantProfile } from "@shared/schema";
import { trackPhoneCallClick } from "@/lib/analytics";
import { ACCOUNT_TONE, asNumber, formatDate } from "./portal-format";
import { accountState } from "./merchant-steps";
import { useMerchantService } from "./portal-nav";
import { RateReviewCard } from "./RateReviewCard";

function AdminMidEditor({ profile }: { profile: MerchantProfile }) {
  const { toast } = useToast();
  const [value, setValue] = useState(profile.merchantMid || "");
  const [editing, setEditing] = useState(false);

  const mutation = useMutation({
    mutationFn: async (mid: string) => {
      const res = await apiRequest("PATCH", `/api/merchant-profiles/${profile.id}`, { merchantMid: mid });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-profile"] });
      toast({ title: "Merchant ID saved" });
      setEditing(false);
    },
    onError: (err: any) => {
      toast({ title: "Merchant ID was not saved", description: plainError(err), variant: "destructive" });
    },
  });

  if (!editing) {
    return (
      <Button
        variant="outline"
        size="sm"
        onClick={() => { setValue(profile.merchantMid || ""); setEditing(true); }}
        data-testid="button-admin-edit-mid"
      >
        Edit merchant ID
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2 mt-1">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="Merchant ID" aria-label="Merchant ID"
        className="font-mono h-8 text-sm w-48"
        data-testid="input-admin-mid"
      />
      <Button
        size="sm"
        onClick={() => mutation.mutate(value.trim())}
        disabled={mutation.isPending}
        data-testid="button-save-admin-mid"
      >
        {mutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : "Save"}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setEditing(false)} data-testid="button-cancel-admin-mid">
        Cancel
      </Button>
    </div>
  );
}

export function NoAccountYet() {
  return (
    <Card data-testid="card-no-profile">
      <CardContent className="flex flex-col items-center justify-center py-12 gap-4">
        <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
          <CreditCard className="w-8 h-8 text-primary" />
        </div>
        <div className="text-center space-y-2">
          <h3 className="text-lg font-semibold" data-testid="text-no-profile-title">Application in progress</h3>
          <p className="text-sm text-muted-foreground max-w-md">
            Your merchant profile hasn't been set up yet. Complete your application to get started with payment processing.
          </p>
        </div>
        <Link href="/merchant-application">
          <Button data-testid="button-start-application">
            <ArrowRight className="w-4 h-4 mr-2" />
            Complete your application
          </Button>
        </Link>
      </CardContent>
    </Card>
  );
}

export function AccountTab({ profile, isLoading, isAdmin }: { profile: MerchantProfile | null | undefined; isLoading: boolean; isAdmin: boolean }) {
  const service = useMerchantService();
  if (isLoading || (profile && service.isLoading)) {
    return (
      <div className="space-y-4" data-testid="account-loading">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    );
  }

  if (!profile) {
    return <NoAccountYet />;
  }
  const state = accountState(service.data?.progress, profile.accountStatus);

  return (
    <div className="space-y-6">
      <Card data-testid="card-account-status">
        <CardHeader className="flex flex-row items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-base">Your account</CardTitle>
          <Badge variant={ACCOUNT_TONE[state.tone].badge} data-testid="badge-account-status">
            {state.label}
          </Badge>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Merchant ID</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-mid-number">
                <Hash className="w-4 h-4 text-muted-foreground" />
                {profile.merchantMid || "Not assigned yet"}
              </p>
              {isAdmin && <AdminMidEditor profile={profile} />}
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Pricing program</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-program-type">
                <CreditCard className="w-4 h-4 text-muted-foreground" />
                {profile.programType || "Not recorded"}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Go-live date</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-go-live-date">
                <Calendar className="w-4 h-4 text-muted-foreground" />
                {formatDate(profile.goLiveDate)}
              </p>
            </div>
            <div className="space-y-1">
              <p className="text-xs text-muted-foreground">Monthly card volume</p>
              <p className="text-sm font-medium flex items-center gap-2" data-testid="text-monthly-volume">
                <Activity className="w-4 h-4 text-muted-foreground" />
                {formatMoney(asNumber(profile.currentMonthlyVolume))}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card data-testid="card-account-rep">
        <CardHeader>
          <CardTitle className="text-base">Your contact at Liberty Bancard</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-start gap-4">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
              <User className="w-6 h-6 text-primary" />
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <p className="font-semibold text-foreground" data-testid="text-rep-name">Liberty Bancard support</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a href="tel:7863759726" className="flex min-h-11 items-center gap-2 text-sm hover:text-primary sm:min-h-0" data-testid="link-rep-phone"
                  onClick={() => trackPhoneCallClick({ sourcePage: "/dashboard/merchant-portal" })}>
                  <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                  786-375-9726
                </a>
                <a href="mailto:support@libertybancard.com" className="flex min-h-11 items-center gap-2 text-sm hover:text-primary sm:min-h-0" data-testid="link-rep-email">
                  <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                  support@libertybancard.com
                </a>
              </div>
              <p className="text-xs text-muted-foreground">Monday to Friday, 9am to 6pm Eastern</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {state.tone === "live" && (
        <Card data-testid="card-processing-history">
          <CardHeader>
            <CardTitle className="text-base">Statements</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Last statement</p>
                <p className="text-sm font-medium text-foreground" data-testid="text-last-statement">
                  {formatDate(profile.lastStatementDate)}
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground">Next statement</p>
                <p className="text-sm font-medium text-foreground" data-testid="text-next-statement">
                  {formatDate(profile.nextStatementDate)}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <RateReviewCard profile={profile} />
    </div>
  );
}
