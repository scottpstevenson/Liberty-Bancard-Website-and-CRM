import { plainError } from "@/lib/report-error";
import { useState } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AlertTriangle } from "lucide-react";

interface BinResult {
  found: boolean;
  bin?: string;
  brand?: string;
  cardType?: string;
  usage?: string | null;
  prepaid?: boolean;
  country?: string;
  countryCode?: string;
  bank?: string;
  bankPhone?: string;
  bankUrl?: string;
  interchangeCategory?: string | null;
  rewardsIndicator?: string | null;
  message?: string;
  raw?: Record<string, any>;
}

export default function BinLookup() {
  const [bin, setBin] = useState("");
  const [submittedBin, setSubmittedBin] = useState("");
  const capability = useToolCapability("bin");

  const { data, isLoading, isError, error, refetch } = useCrmQuery<BinResult>({
    queryKey: ["/api/tools/bin-lookup", submittedBin],
    queryFn: async ({signal}) => {
      if (!submittedBin) return { found: false };
      const res = await fetch(`/api/tools/bin-lookup?bin=${encodeURIComponent(submittedBin)}`,{credentials:"include",signal});
      if (!res.ok) {
        const body = await res.json();
        throw new Error(body.message || "");
      }
      const result = await res.json();
      if (!result || typeof result.found !== "boolean") throw new Error("");
      return result;
    },
    enabled: !!submittedBin && !capability.blocked,
    staleTime: 10 * 60 * 1000,
  });

  const handleLookup = () => {
    if(capability.blocked) return;
    const cleaned = bin.replace(/\D/g, "").slice(0, 8);
    if (cleaned.length >= 6) setSubmittedBin(cleaned);
  };

  return (
    <CrmPage className="space-y-6 max-w-2xl" data-testid="page-bin-lookup">
      <CrmPageHeader title="Card BIN lookup" description="Find the card type, brand and bank from the first 6 to 8 digits of a card." />
      <p role="status" className="text-sm text-muted-foreground" data-testid="bin-capability-reason">{capability.reason}</p>

      <Card data-testid="card-bin-input">
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1 basis-56">
              <Label htmlFor="bin-input" className="text-sm font-medium mb-1.5 block">
                First 6 to 8 digits of the card
              </Label>
              <Input
                id="bin-input"
                placeholder="411111"
                inputMode="numeric"
                autoComplete="off"
                aria-describedby="bin-help"
                value={bin}
                onChange={(e) => {
                  const val = e.target.value.replace(/\D/g, "").slice(0, 8);
                  setBin(val);
                }}
                onKeyDown={(e) => e.key === "Enter" && handleLookup()}
                maxLength={8}
                className="min-h-11 text-base tabular-nums"
                data-testid="input-bin"
              />
              <p id="bin-help" className="text-xs text-muted-foreground mt-1">
                Never enter the full card number.
              </p>
            </div>
            <div className="pt-[26px]">
              <Button
                className="min-h-11"
                onClick={handleLookup}
                disabled={capability.blocked || bin.replace(/\D/g, "").length < 6 || isLoading}
                data-testid="button-bin-lookup"
              >
                {isLoading ? "Looking up…" : "Look up"}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {isError && (
        <Card data-testid="card-bin-error">
          <CardContent className="p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-destructive shrink-0" />
            <p role="alert" className="text-sm text-destructive">{plainError(error, "The BIN directory did not answer. Try again in a minute.")}</p>
            <Button variant="outline" className="min-h-11 shrink-0" onClick={() => refetch()} disabled={capability.blocked}>Try again</Button>
          </CardContent>
        </Card>
      )}

      {data && !isLoading && (
        <Card data-testid="card-bin-result">
          <CardHeader>
            <CardTitle className="text-base">{data.found ? `Card starting ${data.bin}` : "Not in the directory"}</CardTitle>
          </CardHeader>
          <CardContent>
            {!data.found ? (
              <p className="text-sm text-muted-foreground">Nothing is listed for these digits. Check them and try again.</p>
            ) : (
              <div className="space-y-4">
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  {([
                    ["Brand", data.brand, "text-bin-brand"], ["Card type", [data.cardType, data.prepaid ? "Prepaid" : null].filter(Boolean).join(", "), "badge-bin-card-type"],
                    ["Used by", data.usage, "badge-bin-usage"], ["Interchange group", data.interchangeCategory, "text-bin-interchange"],
                    ["Bank", data.bank, "text-bin-bank"], ["Bank phone", data.bankPhone, "text-bin-bank-phone"], ["Country", data.country, "text-bin-country"],
                  ] as const).map(([label, value, testId]) => <div key={testId}><dt className="text-muted-foreground">{label}</dt><dd className="font-medium" data-testid={testId}>{value || "Not listed"}</dd></div>)}
                </dl>
                {data.rewardsIndicator && <p className="text-sm" data-testid="text-bin-rewards">{data.rewardsIndicator}</p>}
                <p className="border-t pt-2 text-xs text-muted-foreground">From BINList.net, a public directory. The interchange group is a guess from the card type, not a rate.</p>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card data-testid="card-bin-help">
        <CardContent className="pt-4 pb-4">
          <p className="text-xs text-muted-foreground">
            A BIN is the bank identification number: the first 6 to 8 digits of a card. It shows the network, whether the card is credit or debit, the bank and the country, which helps when you explain a merchant's fees.
          </p>
        </CardContent>
      </Card>
    </CrmPage>
  );
}
