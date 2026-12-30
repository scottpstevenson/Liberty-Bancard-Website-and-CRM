import { useState } from "react";
import { formatMoney, plural } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { MerchantStatLine } from "@/components/crm/MerchantStatLine";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, getCsrfToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { CheckCircle, Loader2, Gift, Copy, ExternalLink, DollarSign } from "lucide-react";
import type { MerchantProfile, MerchantReferral } from "@shared/schema";
import { formatDate } from "./portal-format";

export function ReferralTab({ profile }: { profile: MerchantProfile | null | undefined }) {
  const { toast } = useToast();
  const [referredEmail, setReferredEmail] = useState("");
  const [referredName, setReferredName] = useState("");
  const [referredCompany, setReferredCompany] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const { data: referralData, isLoading, isError, refetch } = useQuery<{
    profile: { referralCode: string | null; referralCredits: string | null; referralCount: number | null };
    referrals: MerchantReferral[];
  }>({
    queryKey: ["/api/merchant-portal/referrals"],
  });

  const generateCodeMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/merchant-portal/referral-code", {});
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/referrals"] });
      refetch();
    },
    onError: (err: Error) => {
      toast({ title: "Your code was not created", description: plainError(err), variant: "destructive" });
    },
  });

  const referralCode = referralData?.profile?.referralCode || null;
  const credits = parseFloat(referralData?.profile?.referralCredits || "0");
  const referralCount = referralData?.profile?.referralCount || 0;
  const referrals = referralData?.referrals || [];

  const creditedReferrals = referrals.filter(r => r.status === "credited");
  const pendingReferrals = referrals.filter(r => r.status === "pending" || r.status === "signed_up" || r.status === "activated");
  const creditedAmount = creditedReferrals.reduce((sum, r) => sum + parseFloat(r.creditAmount || "0"), 0);
  const pendingAmount = pendingReferrals.reduce((sum, r) => sum + parseFloat(r.creditAmount || "0"), 0);

  const referralLink = referralCode ? `${window.location.origin}/refer/${referralCode}` : null;

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => toast({ title: "Copied" }),
      () => toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }),
    );
  };

  const handleSubmitReferral = async () => {
    if (!referralCode || !referredEmail) return;
    if (!/^\S+@\S+\.\S+$/.test(referredEmail.trim())) {
      toast({ title: "Check the email address", description: "It should look like name@business.com.", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      const referralHeaders: Record<string, string> = { "Content-Type": "application/json" };
      const csrfRef = getCsrfToken();
      if (csrfRef) referralHeaders["X-CSRF-Token"] = csrfRef;
      const res = await fetch("/api/merchant-referrals", {
        method: "POST",
        headers: referralHeaders,
        body: JSON.stringify({ referralCode, referredEmail: referredEmail.trim(), referredName, referredCompany }),
        credentials: "include",
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({ title: "The referral was not saved", description: plainError(new Error(err.message || "")), variant: "destructive" });
      } else {
        setSubmitted(true);
        setReferredEmail("");
        setReferredName("");
        setReferredCompany("");
        queryClient.invalidateQueries({ queryKey: ["/api/merchant-portal/referrals"] });
        toast({ title: "Referral recorded", description: "Our team can see it. No message was sent to them." });
      }
    } catch {
      toast({ title: "The referral was not saved", description: "Check your connection and try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const statusVariant = (s: string): "default" | "secondary" | "destructive" | "outline" => {
    if (s === "activated" || s === "credited") return "default";
    if (s === "pending") return "secondary";
    return "outline";
  };

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError) return <div role="alert" className="rounded-md border p-4 text-sm">Your referrals could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void refetch()}>Try again</Button></div>;

  return (
    <div className="space-y-6" data-testid="referral-tab">
      <MerchantStatLine items={[
        { label: "credits earned", value: formatMoney(credits), testId: "text-credits-amount", itemTestId: "card-referral-credits" },
        { label: referralCount === 1 ? "activated referral" : "activated referrals", value: referralCount, testId: "text-referral-count", itemTestId: "card-total-referrals" },
        { label: "credit for each activated referral", value: "$50", itemTestId: "card-reward-per-referral" },
      ]} />

      <Card data-testid="card-your-earnings">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <CardTitle className="text-base flex items-center gap-2">
              <DollarSign className="w-4 h-4 text-primary" />
              Your credits
            </CardTitle>
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => window.open("mailto:support@libertybancard.com?subject=Referral%20Payout%20Request&body=Hi%2C%20I%27d%20like%20to%20request%20a%20payout%20for%20my%20referral%20credits.%20My%20referral%20code%20is%3A%20" + encodeURIComponent(referralCode || ""), "_blank")}
              data-testid="button-request-payout"
            >
              <DollarSign className="w-3.5 h-3.5" />
              Ask for a payout
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 p-4">
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mb-1">Credited</p>
              <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400" data-testid="text-credited-amount">
                {formatMoney(creditedAmount)}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{plural(creditedReferrals.length, "referral")}</p>
            </div>
            <div className="rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4">
              <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mb-1">Pending</p>
              <p className="text-2xl font-bold text-amber-600 dark:text-amber-400" data-testid="text-pending-amount">
                {pendingAmount ? formatMoney(pendingAmount) : "None"}
              </p>
              <p className="text-xs text-muted-foreground mt-1">{plural(pendingReferrals.length, "referral")} in progress</p>
            </div>
          </div>

          {creditedReferrals.length > 0 ? (
            <div className="space-y-2">
              <p className="text-sm font-medium text-muted-foreground">Credit history</p>
              <div>
                {[...creditedReferrals]
                  .sort((a, b) => new Date(b.creditPaidAt || b.createdAt!).getTime() - new Date(a.creditPaidAt || a.createdAt!).getTime())
                  .map((r, idx, arr) => {
                    const firstName = (r.referredName || r.referredEmail.split("@")[0]).split(" ")[0];
                    const eventDate = r.creditPaidAt || r.createdAt;
                    return (
                      <div key={r.id} className="flex items-start gap-3" data-testid={`timeline-event-${r.id}`}>
                        <div className="flex flex-col items-center">
                          <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 mt-1 shrink-0" />
                          {idx < arr.length - 1 && <div className="w-px flex-1 bg-border min-h-[28px]" />}
                        </div>
                        <div className="flex-1 pb-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium">{firstName} activated</span>
                            <span className="text-sm font-semibold text-emerald-600 dark:text-emerald-400" data-testid={`timeline-amount-${r.id}`}>
                              {r.creditAmount ? `+${formatMoney(r.creditAmount)}` : "Amount not recorded"}
                            </span>
                          </div>
                          <p className="text-xs text-muted-foreground" data-testid={`timeline-date-${r.id}`}>
                            {formatDate(eventDate)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          ) : (
            <div className="text-center py-4 text-muted-foreground" data-testid="earnings-empty-state">
              <p className="text-sm">No credits yet. A referral is credited when the business activates its account.</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Card data-testid="card-your-code">
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <Gift className="w-4 h-4 text-primary" />
            Your referral code
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {referralCode ? (
            <>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="flex-1 min-w-0">
                  <code className="block text-2xl font-mono font-bold tracking-widest text-primary" data-testid="text-referral-code">
                    {referralCode}
                  </code>
                </div>
                <Button variant="outline" size="sm" onClick={() => copyToClipboard(referralCode)} data-testid="button-copy-code">
                  <Copy className="w-4 h-4 mr-1" /> Copy code
                </Button>
              </div>
              {referralLink && (
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="text-xs text-muted-foreground truncate flex-1 min-w-0">{referralLink}</p>
                  <Button variant="outline" size="sm" onClick={() => copyToClipboard(referralLink)} data-testid="button-copy-link">
                    <ExternalLink className="w-4 h-4 mr-1" /> Copy link
                  </Button>
                </div>
              )}
              {referralLink && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 justify-start"
                    onClick={() => {
                      const text = encodeURIComponent(`I use Liberty Bancard and may earn a credit if you sign up. They review card processing statements for free: ${referralLink}`);
                      window.open(`https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(referralLink)}&summary=${text}`, "_blank", "noopener,noreferrer,width=600,height=600");
                    }}
                    data-testid="button-share-linkedin-merchant"
                  >
                    <svg className="w-4 h-4 text-[#0A66C2]" fill="currentColor" viewBox="0 0 24 24"><path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z"/></svg>
                    Share on LinkedIn
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-2 justify-start"
                    onClick={() => {
                      const body = `I use Liberty Bancard and may earn a credit if you sign up. They review card processing statements for free: ${referralLink}`;
                      window.open(`sms:?body=${encodeURIComponent(body)}`, "_self");
                    }}
                    data-testid="button-share-sms-merchant"
                  >
                    <svg className="w-4 h-4 text-emerald-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                    Text it
                  </Button>
                </div>
              )}
              <p className="text-sm text-muted-foreground">
                Share this code with other business owners. You earn <strong>$50 in credits</strong> for every merchant who activates their account using your code.
              </p>
            </>
          ) : (
            <div className="text-center space-y-3 py-4">
              <p className="text-sm text-muted-foreground">Create your referral code to share with other business owners.</p>
              <Button onClick={() => generateCodeMutation.mutate()} disabled={generateCodeMutation.isPending} data-testid="button-generate-code">
                {generateCodeMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Create my referral code
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {referralCode && (
        <Card data-testid="card-send-referral">
          <CardHeader>
            <CardTitle className="text-base">Tell us about a business</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {submitted ? (
              <div className="text-center py-4 space-y-2">
                <CheckCircle className="w-8 h-8 text-green-500 mx-auto" />
                <p className="text-sm font-medium">Referral recorded</p>
                <Button variant="outline" size="sm" onClick={() => setSubmitted(false)}>Add another</Button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="referred-email">Their email</Label>
                    <Input id="referred-email" type="email" autoComplete="off" maxLength={254} value={referredEmail} onChange={(e) => setReferredEmail(e.target.value)} placeholder="name@business.com" data-testid="input-referred-email" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="referred-name">Their name (optional)</Label>
                    <Input id="referred-name" autoComplete="off" maxLength={200} value={referredName} onChange={(e) => setReferredName(e.target.value)} data-testid="input-referred-name" />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="referred-company">Business name (optional)</Label>
                    <Input id="referred-company" autoComplete="off" maxLength={200} value={referredCompany} onChange={(e) => setReferredCompany(e.target.value)} data-testid="input-referred-company" />
                  </div>
                </div>
                <Button onClick={handleSubmitReferral} disabled={!referredEmail || submitting} className="w-full" data-testid="button-submit-referral">
                  {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                  Save referral
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      )}

      {referrals.length > 0 && (
        <Card data-testid="card-referral-history">
          <CardHeader>
            <CardTitle className="text-base">Your referrals</CardTitle>
          </CardHeader>
          <CardContent className="p-0"><ul className="divide-y border-t">
            {referrals.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm" data-testid={`row-referral-${r.id}`}>
                <span className="min-w-0"><span className="block truncate font-medium">{r.referredCompany || r.referredName || r.referredEmail}</span><span className="block text-muted-foreground">Added {formatDate(r.createdAt)}</span></span>
                <Badge variant={statusVariant(r.status || "pending")}>{REFERRAL_STATUS[r.status || "pending"] ?? "In progress"}{r.status === "credited" && r.creditAmount ? `, ${formatMoney(r.creditAmount)}` : ""}</Badge>
              </li>
            ))}
          </ul></CardContent>
        </Card>
      )}
    </div>
  );
}

const REFERRAL_STATUS: Record<string, string> = { pending: "Waiting", signed_up: "Signed up", activated: "Activated", credited: "Credited" };
