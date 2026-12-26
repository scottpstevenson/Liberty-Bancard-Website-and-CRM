import { useState } from "react";
import { ShieldCheck, ShieldOff } from "lucide-react";
import { plural } from "@shared/crm-format";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import type { TwoFactorSummary } from "./person";

const REMINDER = `Please turn on two-factor sign-in for your Liberty CRM account. It takes about two minutes.
1. Sign in and open Settings, then Security.
2. Choose "Set up authenticator app" and scan the code with an app such as Google Authenticator or Authy.
3. Save the backup codes somewhere safe.`;

/** Who on the current staff list signs in with a password only. Reads and copies; it never sends or changes anything. */
export function TwoFactorStatus({ summary, filtering, onFilter }: { summary: TwoFactorSummary; filtering: boolean; onFilter: (on: boolean) => void }) {
  const { toast } = useToast();
  const [text, setText] = useState("");
  if (!summary.staff) return null;
  if (!summary.without) return <p className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm" data-testid="card-two-factor"><ShieldCheck className="h-4 w-4 shrink-0 text-green-700 dark:text-green-400" aria-hidden="true" />All {plural(summary.staff, "staff member")} use two-factor sign-in.</p>;
  const shown = summary.people.slice(0, 6), more = summary.people.length - shown.length;
  const copy = async () => {
    try { await navigator.clipboard.writeText(REMINDER); toast({ title: "Reminder copied", description: "Nothing was sent. Paste it into your own message." }); }
    catch { setText(REMINDER); }
  };
  return (
    <section className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-md border px-3 py-2 text-sm" aria-label="Two-factor sign-in" data-testid="card-two-factor">
      <p className="flex min-w-0 flex-1 basis-64 items-start gap-2"><ShieldOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-400" aria-hidden="true" /><span><strong>{summary.without} of {plural(summary.staff, "staff member")} {summary.without === 1 ? "has" : "have"} two-factor sign-in off:</strong> {shown.join(", ")}{more > 0 && ` and ${more} more`}</span></p>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" aria-pressed={filtering} onClick={() => onFilter(!filtering)} data-testid="button-filter-two-factor">{filtering ? "Show everyone" : "Show only them"}</Button>
        <Button type="button" size="sm" variant="outline" className="min-h-11 sm:min-h-9" onClick={() => void copy()} data-testid="button-copy-two-factor-reminder">Copy reminder</Button>
      </div>
      {text && <label className="w-full space-y-1">Copying is blocked in this browser. Select and copy this text:<textarea readOnly rows={5} className="block w-full rounded-md border bg-background p-2" value={text} onFocus={e => e.currentTarget.select()} /></label>}
    </section>
  );
}
