import { useEffect, useState, type FormEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, CircleAlert, Forward, Inbox, Mail, RefreshCw, Reply, Search, Send } from "lucide-react";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, parseApiRequestError } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

type MessagePreview = {
  id: string;
  from: string | null;
  fromName: string | null;
  subject: string;
  receivedAt: string | null;
  replyTo: string | null;
  kind: string;
};
type Page = { items: MessagePreview[]; nextPage: string | null; account: string };
type Message = MessagePreview & { account: string; body: string; clipped: boolean };
type Draft = { action: "reply" | "forward"; body: string; recipient: string; id: string };

const inboxKey = "/api/inbox/sales";
const mailforgeUrl = "https://core.thecentralunity.com/SOGo/";
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

function MessageType({ kind }: { kind: string }) {
  if (kind === "bounce") return <span className="inline-flex items-center gap-1 rounded bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive"><CircleAlert className="size-3" aria-hidden="true" /> Bounce</span>;
  if (kind === "auto_reply") return <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Auto-reply</span>;
  if (kind === "reply") return <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">Reply</span>;
  return null;
}

function MessageReader({ message, back }: { message: Message; back: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState("");
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: async (prepared: Draft) => {
      const response = await apiRequest("POST", `${inboxKey}/${encodeURIComponent(message.id)}/send`, {
        action: prepared.action, requestId: prepared.id, body: prepared.body,
        ...(prepared.action === "forward" ? { to: prepared.recipient } : {}),
      });
      const result = await response.json();
      if (result.ok !== true || !Number.isInteger(result.receiptId)) throw new Error("Sales receipt unavailable");
    },
    onSuccess: () => {
      setSent(true);
      setDraft(null);
      setFailure("");
      void queryClient.invalidateQueries({ queryKey: ["/api/inbox/sent-email"] });
    },
    onError: error => {
      const { code, reason } = parseApiRequestError(error.message);
      setFailure(reason ?? "The send could not be confirmed. Check Sent Emails before starting another send.");
      if (code === "sales_send_not_accepted") setDraft(current => current && { ...current, id: crypto.randomUUID() });
    },
  });
  const openDraft = (action: Draft["action"]) => {
    setSent(false);
    setFailure("");
    setDraft({ action, recipient: "", body: "", id: crypto.randomUUID() });
  };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft && !mutation.isPending) mutation.mutate(draft);
  };
  return (
    <article className="min-w-0 px-4 py-5 md:px-7 md:py-6" aria-label="Selected Sales message">
      <Button variant="ghost" size="sm" className="-ml-2 mb-3 md:hidden" onClick={back}><ArrowLeft className="size-4" aria-hidden="true" /> Sales inbox</Button>
      <div className="flex flex-wrap items-center gap-2"><MessageType kind={message.kind} />
        {message.receivedAt && <time dateTime={message.receivedAt} className="text-xs text-muted-foreground">{fullDate.format(new Date(message.receivedAt))}</time>}
      </div>
      <h2 className="mt-2 break-words text-xl font-semibold tracking-tight">{message.subject || "(No subject)"}</h2>
      <p className="mt-2 break-words text-sm"><span className="font-medium">{message.fromName || message.from || "Unknown sender"}</span>
        {message.fromName && message.from && <span className="ml-2 text-muted-foreground">{message.from}</span>}
      </p>
      <div className="my-5 flex flex-wrap gap-2 border-b pb-4">
        <Button size="sm" variant="outline" disabled={!message.replyTo || !!draft} onClick={() => openDraft("reply")}><Reply className="size-4" aria-hidden="true" /> Reply</Button>
        <Button size="sm" variant="outline" disabled={!message.body || message.clipped || !!draft} onClick={() => openDraft("forward")}><Forward className="size-4" aria-hidden="true" /> Forward</Button>
      </div>
      {sent && <p role="status" className="mb-4 rounded-md bg-emerald-600/10 p-3 text-sm text-foreground">Mailforge accepted the email. It’s recorded in Sent Emails.</p>}
      {draft && (
        <form onSubmit={submit} className="mb-6 rounded-lg border bg-muted/30 p-4">
          <h3 className="font-semibold">{draft.action === "reply" ? "Reply from Sales" : "Forward from Sales"}</h3>
          <p className="mt-1 break-words text-xs text-muted-foreground">From {message.account}</p>
          {draft.action === "reply" ? <p className="mb-3 mt-2 text-sm">To {message.replyTo}</p> : (
            <label className="mb-3 mt-2 block text-sm font-medium">
              Recipient
              <Input autoFocus type="email" required maxLength={254} value={draft.recipient}
                onChange={event => setDraft({ ...draft, recipient: event.target.value })} disabled={mutation.isPending} className="mt-1" />
            </label>
          )}
          <label className="block text-sm font-medium">
            {draft.action === "reply" ? "Message" : "Add a note"}
            <Textarea autoFocus={draft.action === "reply"} rows={5} required={draft.action === "reply"} maxLength={20_000}
              value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} disabled={mutation.isPending} className="mt-1 bg-background" />
          </label>
          {draft.action === "forward" && <p className="mt-2 text-xs text-muted-foreground">The message text below is included. Open Mailforge to forward attachments.</p>}
          {failure && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{failure}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={mutation.isPending || (draft.action === "reply" && !draft.body.trim())}><Send className="size-4" aria-hidden="true" /> {mutation.isPending ? "Sending…" : "Send email"}</Button>
            <Button type="button" size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => { setDraft(null); setFailure(""); }}>Cancel</Button>
          </div>
        </form>
      )}
      <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{message.body || "No message text is available in this preview."}</p>
      <div className="mt-5">
        {message.clipped && <p className="text-sm text-muted-foreground">This preview shows the beginning of the message.</p>}
        <a href={mailforgeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center gap-1 text-sm font-medium text-primary hover:underline">
          Open Mailforge <ArrowUpRight className="size-3.5" aria-hidden="true" />
        </a>
      </div>
    </article>
  );
}

export default function SalesInbox() {
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);

  const inbox = useCrmInfiniteQuery<Page>({
    queryKey: [inboxKey, "list", search],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ search });
      if (typeof pageParam === "string") params.set("before", pageParam);
      const response = await apiRequest("GET", `${inboxKey}?${params}`, undefined, undefined, signal);
      return await response.json();
    },
    getNextPageParam: page => page.nextPage ?? undefined,
    staleTime: 30_000,
  });
  const message = useCrmQuery<Message>({
    queryKey: [inboxKey, "message", selected],
    enabled: selected !== null,
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", `${inboxKey}/${encodeURIComponent(selected ?? "")}`, undefined, undefined, signal);
      return await response.json();
    },
  });
  const pages = inbox.data?.pages ?? [];
  const items = pages.flatMap(page => page.items);

  return (
    <section className="mx-auto max-w-[100rem] px-4 py-6 md:px-6 md:py-8" aria-labelledby="sales-inbox-heading">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Inbox className="size-5" aria-hidden="true" /></span>
          <div>
            <h1 id="sales-inbox-heading" className="text-2xl font-semibold tracking-tight">Sales inbox</h1>
            {pages[0]?.account && <p className="break-words text-sm text-muted-foreground">{pages[0].account}</p>}
          </div>
        </div>
        <Button size="sm" variant="outline" disabled={inbox.isFetching} onClick={() => void inbox.refetch()}>
          <RefreshCw className="size-4" aria-hidden="true" /> Refresh
        </Button>
      </header>
      <div className="min-h-[27rem] overflow-hidden rounded-xl border bg-card shadow-sm md:grid md:grid-cols-[minmax(18rem,30%)_minmax(0,1fr)]">
        <div className={cn("min-w-0 md:block md:border-r", selected && "hidden")} aria-label="Sales messages">
          <form role="search" aria-label="Search Sales inbox" className="border-b p-3" onSubmit={event => { event.preventDefault(); setSearch(draftSearch.trim()); }}>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Search by sender or subject" type="search" value={draftSearch} maxLength={160}
                onChange={event => setDraftSearch(event.target.value)} placeholder="Search by sender or subject" className="pl-9" />
            </div>
          </form>
          {inbox.isPending ? <CrmDataState state="loading" message="Loading Sales messages…" />
            : inbox.isError && !pages.length ? <CrmDataState state="unavailable" message="The Sales inbox could not be loaded." onRetry={() => void inbox.refetch()} />
            : !items.length ? <CrmDataState state="empty" message="No messages match this search." />
            : (
              <ul className="divide-y" aria-label="Sales inbox messages">
                {items.map(item => (
                  <li key={item.id}>
                    <button type="button" aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}
                      className={cn("w-full min-w-0 border-l-2 border-transparent px-3 py-3 text-left hover:bg-muted/50", selected === item.id && "border-primary bg-primary/5")}>
                      <span className="flex justify-between gap-2">
                        <span className="min-w-0 truncate text-sm font-semibold">{item.fromName || item.from || "Unknown sender"}</span>
                        {item.receivedAt && <time dateTime={item.receivedAt} className="shrink-0 text-xs text-muted-foreground">{shortDate.format(new Date(item.receivedAt))}</time>}
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">{item.subject || "(No subject)"}</span>
                      <MessageType kind={item.kind} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {inbox.hasNextPage && <div className="border-t p-3"><Button size="sm" variant="outline" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchingNextPage ? "Loading…" : inbox.isFetchNextPageError ? "Retry" : "Load more"}</Button></div>}
        </div>
        {selected ? (
          message.isPending ? <CrmDataState state="loading" message="Opening message…" />
            : message.isError || !message.data ? <div className="p-4"><Button variant="ghost" className="md:hidden" onClick={() => setSelected(null)}><ArrowLeft className="size-4" aria-hidden="true" /> Sales inbox</Button>
              <CrmDataState state="unavailable" message="This message could not be opened." onRetry={() => void message.refetch()} /></div>
            : <MessageReader key={message.data.id} message={message.data} back={() => setSelected(null)} />
        ) : <div className="hidden min-h-[27rem] place-content-center justify-items-center gap-2 p-5 text-sm text-muted-foreground md:grid"><Mail className="size-6 text-primary" aria-hidden="true" />Select a message to read it.</div>}
      </div>
    </section>
  );
}
