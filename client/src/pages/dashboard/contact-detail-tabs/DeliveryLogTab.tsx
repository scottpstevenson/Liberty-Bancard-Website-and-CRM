import { Mail, MessageSquare } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { Chip, EmptyPanel, LoadProblem, Panel, SectionLoading, words, type Tone } from "./shared";

interface DeliveryLogRow {
  id: number | string;
  source?: string;
  sequenceName: string | null;
  stepOrder: number | null;
  channel: string;
  fromAddress: string | null;
  toAddress: string | null;
  subject: string | null;
  status: string;
  failureReason: string | null;
  sentAt: string | null;
  failedAt: string | null;
  createdAt: string;
}

const STATUS: Record<string, [string, Tone]> = {
  sent: ["Sent", "plain"], delivered: ["Delivered", "good"], failed: ["Not delivered", "bad"], bounced: ["Bounced", "bad"],
  complained: ["Marked as spam", "bad"], pending: ["Waiting to send", "warn"], skipped: ["Not sent", "warn"],
};

export function DeliveryLogTab({ contactId }: { contactId: number }) {
  const { data, isLoading, isError, refetch } = useQuery<DeliveryLogRow[]>({
    queryKey: ["/api/contacts", contactId, "delivery-log"],
    queryFn: async () => {
      const res = await fetch(`/api/contacts/${contactId}/delivery-log`, { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch delivery log");
      return res.json();
    },
  });

  if (isLoading) return <SectionLoading label="Loading sent messages" testId="delivery-log-loading" />;
  if (isError) return <LoadProblem what="Messages sent to this contact" onRetry={() => void refetch()} testId="delivery-log-error" retryTestId="btn-retry-delivery-log" />;

  const rows = data ?? [];
  if (rows.length === 0) return <EmptyPanel title="Nothing sent yet" testId="delivery-log-empty">Each email or text we send to this contact is listed here, with whether it arrived.</EmptyPanel>;
  return (
    <Panel title="Sent messages" note={rows.length >= 200 ? "Latest 200, newest first" : "Newest first"} testId="delivery-log-panel">
      <ul className="divide-y">
        {rows.map(row => {
          const text = row.channel.startsWith("sms"), Icon = text ? MessageSquare : Mail, [label, tone] = STATUS[row.status] ?? [words(row.status) ?? "Result not recorded", "plain"];
          return (
            <li key={row.id} className="flex gap-3 py-3 text-sm first:pt-0 last:pb-0" data-testid={`delivery-log-row-${row.id}`}>
              <Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="min-w-0 break-words font-medium" data-testid={`delivery-subject-${row.id}`}>{row.subject || (text ? "Text message" : "Email with no subject")}</p>
                  {row.source && <Chip>Private · {row.source}</Chip>}
                  <Chip tone={tone} testId={`delivery-status-${row.status}`}>{label}</Chip>
                </div>
                {row.failureReason && <p className="break-words text-destructive" data-testid={`delivery-failure-${row.id}`}>{words(row.failureReason)}</p>}
                <p className="break-words text-muted-foreground"><span data-testid={`delivery-channel-${row.id}`}>{text ? "Text" : "Email"}</span>{row.toAddress && <> to <span data-testid={`delivery-to-${row.id}`}>{row.toAddress}</span></>}{row.fromAddress && <> from <span data-testid={`delivery-from-${row.id}`}>{row.fromAddress}</span></>}</p>
                <p className="text-muted-foreground"><span data-testid={`delivery-ts-${row.id}`}>{formatBusinessDateTime(row.sentAt ?? row.failedAt ?? row.createdAt)}</span>
                  {(row.sequenceName || row.stepOrder != null) && <span data-testid={`delivery-sequence-${row.id}`}>, {row.stepOrder != null ? `step ${row.stepOrder} of ` : "part of "}{row.sequenceName ?? "a follow-up series"}</span>}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
