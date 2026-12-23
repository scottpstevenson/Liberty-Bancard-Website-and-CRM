import {Link} from 'wouter';
import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, ArrowUpRight, Check, CircleAlert, Mail, Reply, Search } from "lucide-react";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { apiRequest } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { SentEmailMessage } from "./SentEmailMessage";
import { useUrlParam } from "@/hooks/use-url-param";

type Receipt = {
  visibility?:'Team'|'Restricted';
  id: number;
  source: "sequence" | "campaign" | "seed";
  contactId: number | null;
  recipient: string | null;
  sender: string | null;
  subject: string | null;
  status: string;
  sentAt: string | null;
  deliveredAt: string | null;
  openedAt: string | null;
  clickedAt?: string | null;
  bouncedAt: string | null;
  rejection?: string | null;
  repliedAt: string | null;
  salesMessageId?: string | null;
  groupName: string | null;
  step: number | null;
};

type ReceiptPage = { items: Receipt[]; nextPage: string | null };
const filters = [
  { id: "all", label: "All email" },
  { id: "opened", label: "Open signal" },
  { id: "clicked", label: "Click signal" },
  { id: "replied", label: "Replied" },
  { id: "bounced", label: "Bounced" },
  { id: "failed", label: "Failed" },
] as const;

const absoluteTime = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "numeric",
  timeZone: "America/New_York", timeZoneName: "short",
});

function displayTime(value: string) {
  return absoluteTime.format(new Date(value));
}
function ReplyLink({ id }: { id?: string | null }) {
  if (!id) return null;
  const folder = id.startsWith("j:") ? "&salesFolder=junk" : "";
  return <Link className="inline-flex min-h-9 items-center gap-1 text-xs font-medium text-primary underline underline-offset-4"
    href={`/dashboard/comms-hub?view=sales${folder}&salesMessage=${encodeURIComponent(id)}`}>Read reply <ArrowUpRight className="size-3.5" aria-hidden="true" /></Link>;
}

function DeliveryState({ receipt }: { receipt: Receipt }) {
  if (receipt.status === "dispatching") {
    return <span className="text-muted-foreground">Awaiting confirmation</span>;
  }
  const bounced = receipt.status === "bounced" || !!receipt.bouncedAt;
  const failed = receipt.status === "failed";
  if (bounced || failed || receipt.status === "complained") {
    return <span className="inline-flex items-center gap-1.5 font-medium text-destructive"><CircleAlert className="size-3.5" aria-hidden="true" />{bounced ? (receipt.rejection ? `Bounced · ${receipt.rejection}` : "Bounced") : failed ? "Failed" : "Complaint"}</span>;
  }
  if (receipt.deliveredAt || receipt.status === "delivered") {
    return <span className="inline-flex items-center gap-1.5 font-medium"><Check className="size-3.5 text-emerald-600" aria-hidden="true" /> Delivered</span>;
  }
  const accepted = receipt.sentAt || ["sent", "opened", "clicked", "replied"].includes(receipt.status);
  return <span className="text-muted-foreground">{accepted ? "Accepted" : "Unknown"}</span>;
}

type ReceiptProps = {
  receipt: Receipt;
  onOpen: (receipt: Receipt, button: HTMLButtonElement) => void;
};

function ReceiptSubject({ receipt, onOpen }: ReceiptProps) {
  const subject = receipt.subject || "(No subject)";
  if (receipt.source === "campaign") return <span>{subject} · {receipt.visibility??'Team'}</span>;
  return (
    <button
      type="button"
      className="min-h-8 break-words rounded-sm text-left text-primary underline decoration-primary/35 underline-offset-4 hover:decoration-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      aria-label={`Read sent email: ${subject}${receipt.recipient ? ` to ${receipt.recipient}` : ""}`}
      onClick={event => onOpen(receipt, event.currentTarget)}
    >
      {subject} · {receipt.visibility??'Team'}
    </button>
  );
}

function ReceiptRow({ receipt, onOpen }: ReceiptProps) {
  const contactHref = receipt.contactId ? `/dashboard/contacts/${receipt.contactId}?area=conversations` : null;
  return (
    <tr className="border-t align-top hover:bg-muted/30">
      <td className="min-w-56 max-w-[21rem] px-4 py-3 sm:px-5">
        <span className="block break-words text-sm font-semibold">{receipt.recipient || "Recipient unavailable"}</span>
        {receipt.sender && <span className="mt-0.5 block break-words text-xs text-muted-foreground">From {receipt.sender}</span>}
      </td>
      <td className="min-w-56 max-w-[27rem] px-4 py-3">
        <div className="break-words text-sm font-medium"><ReceiptSubject receipt={receipt} onOpen={onOpen} /></div>
        {receipt.groupName && <span className="mt-0.5 block text-xs text-muted-foreground">{receipt.groupName}{receipt.step != null && <> · Step {receipt.step}</>}</span>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-sm tabular-nums">
        {receipt.sentAt ? <time dateTime={receipt.sentAt}>{displayTime(receipt.sentAt)}</time> : <span className="text-muted-foreground">Unknown</span>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-sm">
        <DeliveryState receipt={receipt} />
        {receipt.bouncedAt && <time dateTime={receipt.bouncedAt} className="mt-0.5 block text-xs text-muted-foreground">{displayTime(receipt.bouncedAt)}</time>}
        {receipt.openedAt && <time dateTime={receipt.openedAt} className="mt-0.5 block text-xs text-muted-foreground">Open signal · {displayTime(receipt.openedAt)}</time>}
        {receipt.clickedAt && <time dateTime={receipt.clickedAt} className="mt-0.5 block text-xs text-muted-foreground">Click signal · {displayTime(receipt.clickedAt)}</time>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-sm">
        {receipt.repliedAt ? (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium"><Reply className="size-3.5 text-primary" aria-hidden="true" /> Replied</span>
            <time className="mt-0.5 block text-xs text-muted-foreground" dateTime={receipt.repliedAt}>{displayTime(receipt.repliedAt)}</time>
            <ReplyLink id={receipt.salesMessageId} />
          </>
        ) : <span className="text-muted-foreground">—</span>}
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-right text-sm sm:px-5">
        {contactHref && (
          <Link className="inline-flex items-center gap-1 font-medium text-primary hover:underline" href={`${contactHref}&section=${receipt.repliedAt ? "comm-timeline" : "delivery-log"}`} aria-label={`Open contact record for ${receipt.recipient || "recipient"}`}>
            Contact <ArrowUpRight className="size-3.5" aria-hidden="true" />
          </Link>
        )}
      </td>
    </tr>
  );
}

function ReceiptCard({ receipt, onOpen }: ReceiptProps) {
  const section = receipt.repliedAt ? "comm-timeline" : "delivery-log";
  return (
    <li className="border-t px-4 py-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="break-words text-sm font-semibold">{receipt.recipient || "Recipient unavailable"}</p>
          <div className="mt-0.5 break-words text-sm"><ReceiptSubject receipt={receipt} onOpen={onOpen} /></div>
          {receipt.sender && <p className="mt-1 break-words text-xs text-muted-foreground">From {receipt.sender}</p>}
          {receipt.groupName && <p className="mt-1 text-xs text-muted-foreground">{receipt.groupName}{receipt.step != null && <> · Step {receipt.step}</>}</p>}
        </div>
        {receipt.contactId && (
          <Link className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-md border px-2 text-xs font-medium text-primary" href={`/dashboard/contacts/${receipt.contactId}?area=conversations&section=${section}`}>
            Contact <ArrowUpRight className="size-3" aria-hidden="true" />
          </Link>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <DeliveryState receipt={receipt} />
        {receipt.bouncedAt && <time dateTime={receipt.bouncedAt} className="text-muted-foreground">{displayTime(receipt.bouncedAt)}</time>}
        {receipt.sentAt && <time dateTime={receipt.sentAt} className="text-muted-foreground">{displayTime(receipt.sentAt)}</time>}
        {receipt.openedAt && <time dateTime={receipt.openedAt} className="text-muted-foreground">Open signal · {displayTime(receipt.openedAt)}</time>}
        {receipt.clickedAt && <time dateTime={receipt.clickedAt} className="text-muted-foreground">Click signal · {displayTime(receipt.clickedAt)}</time>}
        {receipt.repliedAt && <time dateTime={receipt.repliedAt} className="inline-flex items-center gap-1 text-primary"><Reply className="size-3.5" aria-hidden="true" /> Replied {displayTime(receipt.repliedAt)}</time>}
        <ReplyLink id={receipt.salesMessageId} />
      </div>
    </li>
  );
}

export default function SentEmail() {
  const [search, setSearch] = useUrlParam("sentSearch", "", raw => raw.length <= 160 ? raw : undefined, { history: "replace" });
  const [draft, setDraft] = useState(search);
  const [status, setStatus] = useUrlParam<typeof filters[number]["id"]>("sentStatus", "all", raw => filters.find(filter => filter.id === raw)?.id);
  const [receipt, setReceipt] = useUrlParam("sentReceipt", "", raw => /^[1-9]\d{0,9}$/.test(raw) && Number(raw) <= 2147483647 ? raw : undefined);
  const [selected, setSelected] = useState<Receipt | null>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const openMessage: ReceiptProps["onOpen"] = (message, button) => {
    opener.current = button;
    setSelected(message);
  };
  useEffect(() => setDraft(search), [search]);

  const query = useCrmInfiniteQuery<ReceiptPage>({
    queryKey: ["/api/inbox/sent-email", search, status, receipt],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ search, status });
      if (receipt) params.set("receipt", receipt);
      if (typeof pageParam === "string") params.set("before", pageParam);
      const response = await apiRequest("GET", `/api/inbox/sent-email?${params}`, undefined, undefined, signal);
      return await response.json();
    },
    getNextPageParam: (page) => page.nextPage || undefined,
  });
  const receipts = query.data?.pages.flatMap(page => page.items) ?? [];
  const submitSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearch(draft.trim());
  };

  return (
    <section className="mx-auto max-w-[100rem] px-4 py-6 md:px-6 md:py-8" aria-labelledby="sent-email-title">
      <header className="flex items-start gap-4">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Mail className="size-5" aria-hidden="true" /></span>
        <div>
          <PageTitle id="sent-email-title" className="text-2xl font-semibold tracking-tight">Sent Emails</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">Search Sales, sequence and campaign email.</p>
          {receipt && <Button variant="outline" className="mt-3 min-h-11" onClick={() => setReceipt("")}>Show all sent email</Button>}
        </div>
      </header>

      <div className="mt-6 overflow-hidden rounded-xl border bg-card shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
          <form onSubmit={submitSearch} role="search" aria-label="Search sent email" className="flex w-full gap-2 sm:max-w-md">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Recipient, sender, or subject" type="search" maxLength={160} className="min-h-11 pl-9" value={draft}
                onChange={event => { setDraft(event.target.value); if (!event.target.value) setSearch(""); }} placeholder="Email, subject or queue ID" />
            </div>
            <Button variant="outline" size="sm" className="min-h-11" type="submit">Search</Button>
          </form>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by outcome">
            {filters.map(filter => <Button key={filter.id} variant={filter.id === status ? "secondary" : "ghost"}
              className={cn("h-9", filter.id === status && "text-primary")} size="sm" aria-pressed={filter.id === status} onClick={() => setStatus(filter.id)}>{filter.label}</Button>)}
          </div>
        </div>

        {query.isPending ? <CrmDataState state="loading" message="Loading send records…" />
          : query.isError && !query.data ? <CrmDataState state="unavailable" message="Sent email could not be loaded." onRetry={() => void query.refetch()} />
          : !receipts.length ? <CrmDataState state="empty" message="No send records match these filters." />
          : <>
            <ul className="md:hidden" aria-label="Sent email receipts">
              {receipts.map(receipt => <ReceiptCard key={`${receipt.source}:${receipt.id}`} receipt={receipt} onOpen={openMessage} />)}
            </ul>
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left" aria-label="Sent email receipts">
              <thead className="border-y bg-muted/50 text-xs font-medium text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2.5 sm:px-5">Recipient</th>
                  <th scope="col" className="px-4 py-2.5">Subject</th>
                  <th scope="col" aria-sort="descending" className="whitespace-nowrap px-4 py-2.5">Sent <ArrowDown className="inline size-3" aria-hidden="true" /></th>
                  <th scope="col" className="px-4 py-2.5">Delivery</th>
                  <th scope="col" className="px-4 py-2.5">Reply</th>
                  <th scope="col" className="px-4 py-2.5 text-right sm:px-5">CRM record</th>
                </tr>
              </thead>
              <tbody>{receipts.map(receipt => <ReceiptRow key={`${receipt.source}:${receipt.id}`} receipt={receipt} onOpen={openMessage} />)}</tbody>
            </table>
            </div>
          </>}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground sm:px-5">
          <p>Accepted means the sending provider accepted the email. Mail apps and security scanners can trigger open and click signals.</p>
          {query.hasNextPage && <Button size="sm" variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : query.isFetchNextPageError ? "Retry loading more" : "Load more"}</Button>}
        </footer>
      </div>
      {selected && (
        <SentEmailMessage
          key={`${selected.source}:${selected.id}`}
          id={selected.id}
          staffTest={selected.source === "seed"}
          subject={selected.subject || "(No subject)"}
          recipient={selected.recipient}
          sender={selected.sender}
          sentAt={selected.sentAt ? displayTime(selected.sentAt) : null}
          onClose={() => setSelected(null)}
          restoreFocus={() => opener.current?.focus()}
        />
      )}
    </section>
  );
}
