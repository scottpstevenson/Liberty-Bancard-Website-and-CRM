import { useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { byChargebackUrgency, CHARGEBACK_EVIDENCE, chargebackDue, MAX_CHARGEBACK_FILES, type ChargebackEvidenceKey } from "@shared/chargeback-due";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { getCsrfToken, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export type MerchantChargeback = {
  id: number; transactionDate: string; amount: number; cardBrand: string; reasonCode: string; reasonDescription: string | null;
  status: string; responseDeadline: string | null; outcome: string | null;
  files?: Array<{ name: string; kind: string | null; uploadedAt: string }>;
};
const KEY = ["/api/merchant-portal/chargebacks"];
const wholeDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const day = (date: string | null) => date ? wholeDay.format(new Date(date)) : "Not recorded";
const STATUS: Record<string, string> = { New: "Waiting for your reply", "Under Review": "Waiting for your reply", Responded: "Reply sent", Won: "Won", Lost: "Lost" };

/** The one read behind the banner, Payments and Chargebacks, so they can never disagree. */
export function useMerchantChargebacks(enabled = true) {
  return useQuery<MerchantChargeback[]>({
    queryKey: KEY, enabled,
    queryFn: async () => {
      const res = await fetch("/api/merchant-portal/chargebacks", { credentials: "include" });
      if (!res.ok) throw new Error("Chargebacks unavailable");
      return res.json();
    },
  });
}
export const openChargebacks = (rows: MerchantChargeback[]) => byChargebackUrgency(rows).filter((row) => chargebackDue(row).state !== "settled");

function dueText(row: MerchantChargeback): string {
  const { state, days } = chargebackDue(row);
  if (state === "late") return `Your reply was due ${day(row.responseDeadline)}. Send what you have now and message support.`;
  if (state === "today") return "Your reply is due today.";
  if (state === "open") return `Reply by ${day(row.responseDeadline)} (${plural(days!, "day")} left).`;
  return "No reply date is recorded. Send your evidence as soon as you can.";
}

/** On the first screen: the most urgent case, what it is worth and the one thing to do. */
export function ChargebackBanner({ onOpen }: { onOpen: () => void }) {
  const { data } = useMerchantChargebacks();
  const open = openChargebacks(data ?? []), first = open[0];
  if (!first) return null;
  return (
    <section role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-100" data-testid="banner-chargeback">
      <div className="flex min-w-0 flex-1 basis-64 items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="font-semibold">A customer disputed a {formatMoney(first.amount, { cents: true })} payment</p>
          <p className="text-sm" data-testid="text-banner-chargeback-due">{dueText(first)} If nobody replies in time, you usually lose the money.</p>
          {open.length > 1 && <p className="text-sm">{plural(open.length - 1, "more chargeback")} also {open.length === 2 ? "needs" : "need"} a reply.</p>}
        </div>
      </div>
      <Button variant="destructive" className="min-h-11" onClick={onOpen} data-testid="button-banner-upload-evidence">Upload evidence</Button>
    </section>
  );
}

function EvidenceList({ row }: { row: MerchantChargeback }) {
  const [busy, setBusy] = useState<ChargebackEvidenceKey | null>(null);
  const [error, setError] = useState<{ key: string; text: string } | null>(null);
  const inputs = useRef<Record<string, HTMLInputElement | null>>({});
  const files = row.files ?? [], full = files.length >= MAX_CHARGEBACK_FILES;
  const send = async (key: ChargebackEvidenceKey, file: File | undefined) => {
    if (!file || busy) return;
    if (file.size > 10 * 1024 * 1024) return setError({ key, text: "This file is too large. Choose one of 10 MB or less." });
    setBusy(key); setError(null);
    try {
      const body = new FormData();
      body.append("kind", key);
      body.append("file", file);
      const csrf = getCsrfToken();
      const res = await fetch(`/api/merchant-portal/chargebacks/${row.id}/evidence`, { method: "POST", credentials: "include", body, headers: csrf ? { "X-CSRF-Token": csrf } : {} });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.message || "Try again, or message support.");
      await queryClient.invalidateQueries({ queryKey: KEY });
    } catch (err) {
      setError({ key, text: `The file was not sent. ${plainError(err)}` });
    } finally {
      setBusy(null);
      const input = inputs.current[key]; if (input) input.value = "";
    }
  };
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold">What to send</h4>
      <ul className="divide-y rounded-md border">
        {CHARGEBACK_EVIDENCE.map(({ key, label, hint }) => {
          const sent = files.filter((file) => file.kind === key);
          return (
            <li key={key} className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-sm" data-testid={`evidence-${row.id}-${key}`}>
              <div className="min-w-0 flex-1 basis-56">
                <p className="font-medium">{label}</p>
                <p className="text-muted-foreground">{hint}</p>
                {sent.map((file, i) => <p key={i} className="mt-1 flex items-start gap-1 break-all"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />Sent {formatBusinessDate(file.uploadedAt)}: {file.name}</p>)}
                {error?.key === key && <p role="alert" className="mt-1 text-destructive">{error.text}</p>}
              </div>
              <input ref={(el) => { inputs.current[key] = el; }} type="file" accept=".pdf,.png,.jpg,.jpeg" className="sr-only" tabIndex={-1} aria-label={`File for ${label}`}
                onChange={(e) => void send(key, e.target.files?.[0])} data-testid={`input-evidence-${row.id}-${key}`} />
              <Button variant="outline" className="min-h-11" disabled={!!busy || full} onClick={() => inputs.current[key]?.click()} aria-label={`Upload ${label}`} data-testid={`button-evidence-${row.id}-${key}`}>
                {busy === key ? "Sending…" : sent.length ? "Add another" : "Upload"}
              </Button>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted-foreground">{full ? "This case has all the files it can hold. Message support if you have more." : "PDF, PNG or JPG, 10 MB or less each. Our team reads what you send and answers the card company."}</p>
    </div>
  );
}

export function MerchantChargebacks({ onMessageSupport, titled = true }: { onMessageSupport: (subject: string) => void; titled?: boolean }) {
  const { data, isLoading, isError, refetch } = useMerchantChargebacks();
  return (
    <div className="space-y-4" data-testid="chargebacks-tab">
      <div>
        <h2 className={titled ? "text-lg font-semibold" : "sr-only"} data-testid="text-chargebacks-title">Chargebacks</h2>
        <p className="text-sm text-muted-foreground">A chargeback is a payment your customer disputed with their bank.</p>
      </div>
      {isLoading ? <Skeleton className="h-40 w-full" />
        : isError || !data ? <div role="alert" className="flex flex-wrap items-center gap-3 rounded-md border p-4 text-sm">Chargebacks could not be loaded. <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Try again</Button></div>
        : data.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border bg-card py-12 text-center" data-testid="card-chargebacks-empty">
            <CheckCircle2 className="h-10 w-10 text-emerald-500" aria-hidden="true" />
            <p className="font-semibold" data-testid="text-chargebacks-empty">No chargebacks recorded</p>
          </div>
        ) : (
          <ul className="space-y-3" data-testid="card-chargebacks-list">
            {byChargebackUrgency(data).map((row) => {
              const { state } = chargebackDue(row), open = state !== "settled";
              return (
                <li key={row.id} className="space-y-4 rounded-lg border bg-card p-4" data-testid={`row-chargeback-${row.id}`}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1 basis-60 space-y-1 text-sm">
                      <p className="text-base font-semibold"><span className="num" data-testid={`text-chargeback-amount-${row.id}`}>{formatMoney(row.amount, { cents: true })}</span>, {row.cardBrand}</p>
                      <p className="text-muted-foreground" data-testid={`text-chargeback-date-${row.id}`}>Paid {day(row.transactionDate)}. {row.reasonDescription || `Reason ${row.reasonCode}`}</p>
                      {open ? <p className={state === "late" || state === "today" ? "font-medium text-destructive" : "font-medium"} data-testid={`text-chargeback-deadline-${row.id}`}>{dueText(row)}</p>
                        : row.outcome && row.outcome !== row.status && <p data-testid={`text-chargeback-deadline-${row.id}`}>{row.outcome}</p>}
                    </div>
                    <Badge variant={state === "late" || row.status === "Lost" ? "destructive" : row.status === "Won" ? "default" : "secondary"} data-testid={`text-chargeback-status-${row.id}`}>{state === "late" ? "Late" : state === "today" ? "Due today" : STATUS[row.status] ?? "In progress"}</Badge>
                  </div>
                  {open && <EvidenceList row={row} />}
                  <Button variant="outline" className="min-h-11" onClick={() => onMessageSupport(`Chargeback for ${formatMoney(row.amount, { cents: true })} on ${day(row.transactionDate)}`)} data-testid={`button-chargeback-support-${row.id}`}>Message support</Button>
                </li>
              );
            })}
          </ul>
        )}
    </div>
  );
}
