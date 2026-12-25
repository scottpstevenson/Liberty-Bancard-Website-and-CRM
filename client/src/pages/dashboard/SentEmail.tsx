import {Link} from 'wouter';
import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, CircleAlert, Reply, Search, X } from "lucide-react";
import { formatBusinessDateTime } from "@shared/crm-format";
import { mailTime } from "@/lib/mail-format";
import { MailTag } from "@/components/communications/MailParts";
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
  { id: "all", label: "All" },
  { id: "opened", label: "Opened" },
  { id: "clicked", label: "Clicked" },
  { id: "replied", label: "Replied" },
  { id: "bounced", label: "Bounced" },
  { id: "failed", label: "Failed" },
] as const;

const displayTime = (value: string) => formatBusinessDateTime(value);
function ReplyLink({ id }: { id?: string | null }) {
  if (!id) return null;
  const folder = id.startsWith("j:") ? "&salesFolder=junk" : "";
  return <Link className="relative z-10 inline-flex min-h-11 items-center text-sm font-medium text-primary underline underline-offset-4 md:min-h-0"
    href={`/dashboard/comms-hub?view=sales${folder}&salesMessage=${encodeURIComponent(id)}`}>Read reply</Link>;
}

/** The latest thing known about one email, in one line. */
function outcome(receipt: Receipt): { words: string; at: string | null; tone: "bad" | "good" | "plain" } {
  if (receipt.status === "bounced" || receipt.bouncedAt) return { words: receipt.rejection ? `Bounced · ${receipt.rejection}` : "Bounced", at: receipt.bouncedAt, tone: "bad" };
  if (receipt.status === "failed") return { words: "Failed", at: null, tone: "bad" };
  if (receipt.status === "complained") return { words: "Marked as spam", at: null, tone: "bad" };
  if (receipt.repliedAt) return { words: "Replied", at: receipt.repliedAt, tone: "good" };
  if (receipt.clickedAt) return { words: "Clicked", at: receipt.clickedAt, tone: "plain" };
  if (receipt.openedAt) return { words: "Opened", at: receipt.openedAt, tone: "plain" };
  if (receipt.status === "dispatching") return { words: "Waiting for confirmation", at: null, tone: "plain" };
  if (receipt.deliveredAt || receipt.status === "delivered") return { words: "Delivered", at: receipt.deliveredAt, tone: "plain" };
  return { words: receipt.sentAt || ["sent", "opened", "clicked", "replied"].includes(receipt.status) ? "Sent" : "No result yet", at: null, tone: "plain" };
}
function Outcome({ receipt }: { receipt: Receipt }) {
  const { words, at, tone } = outcome(receipt);
  return <span className={cn("inline-flex min-w-0 flex-wrap items-center gap-x-1.5", tone === "bad" ? "font-medium text-destructive" : tone === "good" ? "font-medium text-foreground" : "text-muted-foreground")}>
    {tone === "bad" ? <CircleAlert className="size-3.5 shrink-0" aria-hidden="true" /> : tone === "good" ? <Reply className="size-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
    <span className="break-words">{words}</span>{at && <time dateTime={at} title={displayTime(at)} className="font-normal text-muted-foreground">{mailTime(at)}</time>}
  </span>;
}

type ReceiptProps = {
  receipt: Receipt;
  onOpen: (receipt: Receipt, button: HTMLButtonElement) => void;
};

/** Opens the saved message. Campaign mail has no saved text, so its subject is plain. */
function ReceiptSubject({ receipt, onOpen }: ReceiptProps) {
  const subject = receipt.subject || "(No subject)";
  const tag = receipt.visibility === "Restricted" ? <MailTag>Private</MailTag> : null;
  if (receipt.source === "campaign") return <span className="flex min-w-0 items-center gap-2"><span className="min-w-0 truncate">{subject}</span>{tag}</span>;
  return <button
    type="button"
    className="flex w-full min-w-0 items-center gap-2 rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-md:after:absolute max-md:after:inset-0"
    aria-label={`Read sent email: ${subject}${receipt.recipient ? ` to ${receipt.recipient}` : ""}`}
    onClick={event => onOpen(receipt, event.currentTarget)}
  ><span className="min-w-0 truncate">{subject}</span>{tag}</button>;
}
const contactHref = (receipt: Receipt) => receipt.contactId ? `/dashboard/contacts/${receipt.contactId}?area=conversations&section=${receipt.repliedAt ? "comm-timeline" : "delivery-log"}` : null;
const groupWords = (receipt: Receipt) => receipt.groupName ? `${receipt.groupName}${receipt.step != null ? `, step ${receipt.step}` : ""}` : null;

function ReceiptRow({ receipt, onOpen }: ReceiptProps) {
  const href = contactHref(receipt);
  return (
    <tr className={cn("border-t hover:bg-muted/50", receipt.source !== "campaign" && "cursor-pointer")} onClick={event => { if (!(event.target as Element).closest("a,button")) event.currentTarget.querySelector("button")?.click(); }}>
      <td className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-sm">
        <span className="block truncate font-medium" title={receipt.recipient ?? undefined}>{receipt.recipient || "Recipient not recorded"}</span>
        {receipt.sender && <span className="block truncate text-xs text-muted-foreground">From {receipt.sender}</span>}
      </td>
      <td className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-sm">
        <ReceiptSubject receipt={receipt} onOpen={onOpen} />
        {groupWords(receipt) && <span className="block truncate text-xs text-muted-foreground">{groupWords(receipt)}</span>}
      </td>
      <td className="whitespace-nowrap px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-sm tabular-nums">
        {receipt.sentAt ? <time dateTime={receipt.sentAt} title={displayTime(receipt.sentAt)}>{mailTime(receipt.sentAt)}</time> : <span className="text-muted-foreground">Not recorded</span>}
      </td>
      <td className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-sm"><Outcome receipt={receipt} /></td>
      <td className="whitespace-nowrap px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-right text-sm"><span className="inline-flex flex-col items-end gap-x-4 xl:flex-row"><ReplyLink id={receipt.salesMessageId} />
        {href && <Link className="relative z-10 font-medium text-primary underline-offset-4 hover:underline" href={href} aria-label={`Open contact record for ${receipt.recipient || "recipient"}`}>Contact</Link>}</span>
      </td>
    </tr>
  );
}

function ReceiptCard({ receipt, onOpen }: ReceiptProps) {
  const href = contactHref(receipt);
  return (
    <li className="relative px-3 py-2.5 hover:bg-muted/50">
      <div className="flex items-baseline gap-2"><p className="min-w-0 flex-1 truncate text-[15px] font-medium">{receipt.source === "campaign" && href ? <Link href={href} className="after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring">{receipt.recipient || "Recipient not recorded"}</Link> : receipt.recipient || "Recipient not recorded"}</p>
        {receipt.sentAt && <time dateTime={receipt.sentAt} title={displayTime(receipt.sentAt)} className="shrink-0 text-xs text-muted-foreground">{mailTime(receipt.sentAt)}</time>}</div>
      <div className="mt-0.5 text-sm"><ReceiptSubject receipt={receipt} onOpen={onOpen} /></div>
      <div className="mt-0.5 flex min-w-0 items-center justify-between gap-3 text-[13px]"><Outcome receipt={receipt} />
        <ReplyLink id={receipt.salesMessageId} /></div>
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
  // Keep a trailing space the person is still typing after; only a different search replaces the words.
  useEffect(() => setDraft(current => current.trim() === search.trim() ? current : search), [search]);
  const latestSearch = useRef(setSearch); latestSearch.current = setSearch;
  // The search runs once typing stops. Enter runs it at once.
  useEffect(() => {
    if (draft.trim() === search.trim()) return;
    const wait = window.setTimeout(() => latestSearch.current(draft.trim()), 500);
    return () => window.clearTimeout(wait);
  }, [draft, search]);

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
    <section className="crm-page !pt-3 pb-4" aria-labelledby="sent-email-title">
      <PageTitle id="sent-email-title" className="sr-only">Sent emails</PageTitle>
      <div className="!mt-0 flex flex-wrap items-center gap-2">
        <form onSubmit={submitSearch} role="search" aria-label="Search sent email" className="relative w-full md:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input aria-label="Recipient, sender, or subject" type="search" enterKeyHint="search" maxLength={160} className="min-h-11 pl-9 pr-10 text-base md:min-h-10 md:text-sm [&::-webkit-search-cancel-button]:hidden" value={draft}
            onChange={event => { setDraft(event.target.value); if (!event.target.value) setSearch(""); }} placeholder="Search recipient or subject" />
          {draft && <button type="button" aria-label="Clear search" className="absolute right-0 top-0 grid h-full w-11 place-items-center text-muted-foreground hover:text-foreground" onClick={() => { setDraft(""); setSearch(""); }}><X className="size-4" aria-hidden="true" /></button>}
        </form>
        <div className="-mx-3 flex max-w-[100vw] gap-1 overflow-x-auto px-3 md:mx-0 md:px-0" role="group" aria-label="Filter by outcome">
          {filters.map(filter => <button type="button" key={filter.id} aria-pressed={filter.id === status} onClick={() => setStatus(filter.id)}
            className={cn("min-h-11 shrink-0 border-b-2 px-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-10", filter.id === status ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{filter.label}</button>)}
        </div>
        {receipt && <Button variant="outline" className="min-h-11 md:ml-auto md:min-h-10" onClick={() => setReceipt("")}>Show all sent email</Button>}
      </div>

      <div className="mt-2 overflow-hidden border-y bg-card max-md:-mx-3 md:rounded-lg md:border-x">
        {query.isPending ? <CrmDataState state="loading" message="Loading sent email…" />
          : query.isError && !query.data ? <CrmDataState state="unavailable" message="Sent email could not be loaded." onRetry={() => void query.refetch()} />
          : !receipts.length ? <CrmDataState state={search || status !== "all" ? "no-match" : "empty"} message={search ? "No sent email matches your search." : status === "all" ? "No email has been sent yet." : "Nothing is recorded for this filter. Some mail providers do not report every result."} />
          : <>
            <ul className="divide-y md:hidden" aria-label="Sent email receipts">
              {receipts.map(receipt => <ReceiptCard key={`${receipt.source}:${receipt.id}`} receipt={receipt} onOpen={openMessage} />)}
            </ul>
            <div className="hidden overflow-x-auto md:block">
            <table className="w-full table-fixed text-left" aria-label="Sent email receipts">
              <colgroup><col className="w-[26%] xl:w-[20%]" /><col /><col className="w-[6.5rem] xl:w-28" /><col className="w-[21%] xl:w-[17%]" /><col className="w-[4.75rem] xl:w-44" /></colgroup>
              <thead className="text-sm text-muted-foreground">
                <tr>
                  <th scope="col" className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4">To</th>
                  <th scope="col" className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4">Subject</th>
                  <th scope="col" aria-sort="descending" className="whitespace-nowrap px-2 py-2 first:pl-4 last:pr-4 xl:px-4">Sent <ArrowDown className="inline size-3" aria-hidden="true" /></th>
                  <th scope="col" className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4">Result</th>
                  <th scope="col" className="px-2 py-2 first:pl-4 last:pr-4 xl:px-4"><span className="sr-only">Links</span></th>
                </tr>
              </thead>
              <tbody>{receipts.map(receipt => <ReceiptRow key={`${receipt.source}:${receipt.id}`} receipt={receipt} onOpen={openMessage} />)}</tbody>
            </table>
            </div>
          </>}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t px-2 py-2 first:pl-4 last:pr-4 xl:px-4 text-sm text-muted-foreground">
          <p className="max-w-[80ch]">“Sent” does not prove delivery. Mail apps and security scanners can count as opens and clicks.</p>
          {query.hasNextPage && <Button className="min-h-11 max-md:w-full" variant="outline" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? "Loading…" : query.isFetchNextPageError ? "Try again" : "Load more"}</Button>}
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
          contactHref={contactHref(selected)}
          sentAt={selected.sentAt ? displayTime(selected.sentAt) : null}
          onClose={() => setSelected(null)}
          restoreFocus={() => opener.current?.focus()}
        />
      )}
    </section>
  );
}
