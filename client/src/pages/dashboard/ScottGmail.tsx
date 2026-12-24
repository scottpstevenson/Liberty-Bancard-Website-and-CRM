import {NativeMailboxWorkFilters,NativeMessageRecordContext,useNativeMailboxWorkFilters} from '@/components/communications/NativeMailboxWorkFilters';
import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, Mail, RefreshCw, Reply, Search, Send } from "lucide-react";
import {
  GMAIL_MESSAGE_ID, SCOTT_GMAIL_ADDRESS, SCOTT_GMAIL_PATH, SCOTT_GMAIL_URL,
  type ScottGmailMessage, type ScottGmailPage,
} from "@shared/scott-gmail";
import { CrmDataState, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useUrlParam } from "@/hooks/use-url-param";
import { apiRequest, parseApiRequestError } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York",
});
const rowDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", timeZone: "America/New_York",
});
const parseId = (raw: string) => GMAIL_MESSAGE_ID.test(raw) ? raw : undefined;

function errorMessage(error: Error | null, fallback: string) {
  return error ? parseApiRequestError(error.message).reason ?? fallback : fallback;
}

// Keep plain text escaped. Only exact Liberty contact links become in-app links.
function MessageText({body}: {body:string}) {
  const parts = body.split(/(<https:\/\/libertybancard\.com\/dashboard\/contacts\/\d+>|\*[^*\n]+\*)/g);
  return <>{parts.map((part,index) => {
    if (index % 2 === 0) return part;
    if (part.startsWith("*")) return <strong key={index}>{part.slice(1,-1)}</strong>;
    const path = new URL(part.slice(1,-1)).pathname;
    return <a className="font-medium underline underline-offset-4" href={path} key={index}>View contact #{path.split("/").pop()}</a>;
  })}</>;
}

function GmailMessage({ id, close }: { id: string; close: () => void }) {
  const [draft, setDraft] = useState("");
  const [composing, setComposing] = useState(false);
  const [sent, setSent] = useState(false);
  const [requestId, setRequestId] = useState<string>();
  const endpoint = SCOTT_GMAIL_PATH + "/" + encodeURIComponent(id);
  const detail = useCrmQuery<ScottGmailMessage>({
    queryKey: [SCOTT_GMAIL_PATH, id],
    queryFn: async ({ signal }) => (await apiRequest("GET", endpoint, undefined, undefined, signal)).json(),
  });
  const reply = useMutation({
    mutationFn: async (attempt: { requestId: string; body: string }) => {
      await apiRequest("POST", endpoint + "/reply", attempt);
    },
    onSuccess: () => {
      setSent(true);
      setComposing(false);
      setDraft("");
      setRequestId(undefined);
    },
  });
  const failure = reply.error ? parseApiRequestError(reply.error.message) : null;
  const uncertain = failure?.code === "gmail_reply_uncertain";

  function submit(event: FormEvent) {
    event.preventDefault();
    if (reply.isPending || uncertain || !draft.trim()) return;
    const attemptId = requestId && failure?.code !== "gmail_reply_rejected" ? requestId : crypto.randomUUID();
    setRequestId(attemptId);
    reply.mutate({ requestId: attemptId, body: draft });
  }

  return <section aria-label="Gmail message" className="min-w-0 p-4 sm:p-6">
    <Button type="button" variant="ghost" size="sm" className="-ml-2 mb-3 md:hidden" onClick={close}>
      <ArrowLeft className="mr-2 size-4" aria-hidden="true" /> Back to messages
    </Button>
    {detail.isPending && <CrmDataState state="loading" message="Opening message…" />}
    {detail.isError && <CrmDataState state="unavailable" message={errorMessage(detail.error, "Gmail could not load this message.")} onRetry={() => void detail.refetch()} />}
    {detail.data && !detail.isError && <article><NativeMessageRecordContext context={detail.data.context}/>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <h2 className="min-w-0 max-w-full flex-none w-full md:flex-1 md:w-auto break-words text-xl font-semibold text-foreground">{detail.data.subject || "(No subject)"}</h2>
        <Button asChild size="sm" variant="outline">
          <a href={detail.data.gmailUrl} target="_blank" rel="noopener noreferrer">Open in Gmail <ArrowUpRight className="ml-1.5 size-4" aria-hidden="true" /></a>
        </Button>
      </div>
      <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b pb-4">
        <p className="min-w-0 break-all text-sm font-medium">{detail.data.from || "Unknown sender"}</p>
        {detail.data.receivedAt && <time className="text-xs text-muted-foreground" dateTime={detail.data.receivedAt}>{dateFormat.format(new Date(detail.data.receivedAt))} ET</time>}
      </div>
      <div className="whitespace-pre-wrap break-words py-5 text-[15px] leading-relaxed">
        {detail.data.body ? <MessageText body={detail.data.body}/> : (detail.data.clipped ? "Open in Gmail to read the message body." : "This message has no text body.")}
      </div>
      {detail.data.clipped && detail.data.body && <p className="mb-3 text-sm text-muted-foreground">Open in Gmail to read the complete message.</p>}
      {detail.data.attachments.length > 0 && <div className="mb-4 rounded-lg border bg-muted/25 px-3 py-2 text-sm">
        <p className="font-medium">Attachments</p>
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground">
          {detail.data.attachments.map((file, index) => <li key={index} className="break-all">{file}</li>)}
        </ul>
        <p className="mt-1 text-xs text-muted-foreground">Open in Gmail to view or download attachments.</p>
      </div>}
      {sent && <p className="mb-4 rounded-md bg-primary/10 px-3 py-2 text-sm font-medium text-primary" role="status">Gmail accepted your reply.</p>}
      {!composing && detail.data.replyTo && <Button type="button" variant="outline" onClick={() => { setSent(false); reply.reset(); setComposing(true); }}>
        <Reply className="mr-2 size-4" aria-hidden="true" /> Reply
      </Button>}
      {composing && <form className="space-y-3 rounded-lg border bg-muted/20 p-3 sm:p-4" onSubmit={submit}>
        <p className="break-all text-sm"><span className="font-medium">From</span> {SCOTT_GMAIL_ADDRESS}</p>
        <p className="break-all text-sm"><span className="font-medium">To</span> {detail.data.replyTo}</p>
        <label htmlFor="gmail-reply" className="sr-only">Your reply</label>
        <Textarea id="gmail-reply" value={draft} maxLength={18_000} rows={5} placeholder="Write your reply…"
          disabled={reply.isPending || uncertain} onChange={event => setDraft(event.target.value)} />
        {failure && <p role="alert" className="text-sm text-destructive">{failure.reason ?? "The reply could not be confirmed. Check the Gmail thread before trying again."}</p>}
        <div className="flex gap-2">
          <Button type="submit" disabled={!draft.trim() || reply.isPending || uncertain}>
            <Send className="mr-2 size-4" aria-hidden="true" /> {reply.isPending ? "Sending…" : "Send reply"}
          </Button>
          <Button type="button" variant="ghost" disabled={reply.isPending || uncertain} onClick={() => setComposing(false)}>Close draft</Button>
        </div>
      </form>}
    </article>}
  </section>;
}

export default function ScottGmail() {
  const work=useNativeMailboxWorkFilters('gmail');
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useUrlParam("gmailMessage", "", parseId);
  const page = useCrmInfiniteQuery<ScottGmailPage, Error, import("@tanstack/react-query").InfiniteData<ScottGmailPage>, readonly unknown[], string | null>({
    queryKey: [SCOTT_GMAIL_PATH, "list", query,work.value],
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ q: query,...work.params });
      if (pageParam) params.set("page", pageParam);
      return (await apiRequest("GET", SCOTT_GMAIL_PATH + "?" + params, undefined, undefined, signal)).json();
    },
    getNextPageParam: result => result.nextPage,
    staleTime: 30_000,
  });
  const items = [...new Map(page.data?.pages.flatMap(result => result.items).map(item => [item.id, item])).values()];
  return <div className="liberty-mail mx-auto max-w-[100rem] space-y-4 md:px-6 md:py-4">
    <div className={selected ? "hidden md:block" : ""}><CrmPageHeader title="Scott’s Gmail" icon={<Mail className="size-5" aria-hidden="true" />} description={SCOTT_GMAIL_ADDRESS}
      secondaryActions={<Button asChild size="sm" variant="outline"><a href={SCOTT_GMAIL_URL} target="_blank" rel="noopener noreferrer">
        Open Gmail <ArrowUpRight className="ml-1.5 size-4" aria-hidden="true" />
      </a></Button>} />
    <NativeMailboxWorkFilters value={work.value} onChange={value=>{setSelected("");work.set(value);}}/></div>
    <div className="grid overflow-hidden rounded-xl border bg-card md:min-h-[39rem] md:grid-cols-[minmax(17rem,24rem)_minmax(0,1fr)]">
      <section aria-label="Gmail messages" className={cn("min-w-0 md:border-r", selected && "hidden md:block")}>
        <div className="space-y-3 border-b px-3 py-3">
          <form className="flex gap-2" role="search" aria-label="Search Gmail" onSubmit={event => {
            event.preventDefault();
            setSelected("");
            const next = searchInput.trim();
            if (next === query) void page.refetch();
            else setQuery(next);
          }}>
            <Input aria-label="Search Gmail messages" placeholder="Search Gmail" value={searchInput}
              onChange={event => setSearchInput(event.target.value)} maxLength={500} />
            <Button type="submit" variant="outline" size="icon" className="shrink-0" aria-label="Search">
              <Search className="size-4" aria-hidden="true" />
            </Button>
          </form>
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-sm font-semibold" title={query || undefined}>{query ? "Search results" : "Inbox"}</p>
            <div className="flex items-center gap-1">
              {query && <Button type="button" size="sm" variant="ghost" onClick={() => { setQuery(""); setSearchInput(""); setSelected(""); }}>Clear search</Button>}
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label="Refresh Gmail"
                disabled={page.isFetching} onClick={() => void page.refetch()}><RefreshCw className={cn("size-4", page.isFetching && "animate-spin")} aria-hidden="true" /></Button>
            </div>
          </div>
        </div>
        {page.isPending && <div className="p-3"><CrmDataState state="loading" message="Loading Gmail messages…" /></div>}
        {page.isError && !items.length && <div className="p-3"><CrmDataState state="unavailable" message={errorMessage(page.error, "Gmail could not load messages.")} onRetry={() => void page.refetch()} /></div>}
        {!page.isPending && !page.isError && !items.length && !page.hasNextPage && <div className="p-3"><CrmDataState state={query ? "no-match" : "empty"}
          message={query ? "No Gmail messages match this search." : "Your Gmail inbox is empty."} /></div>}
        <ul className="divide-y overflow-y-auto md:max-h-[39rem]">
          {items.map(item => <li key={item.id}>
            <button type="button" aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}
              className={cn("block w-full border-l-2 px-3 py-3 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                selected === item.id ? "border-primary bg-primary/5" : "border-transparent")}>
              <div className="flex items-center gap-2">
                {item.unread && <span className="size-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Unread</span></span>}
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.from || "Unknown sender"}</span>
                {item.receivedAt && <time className="shrink-0 text-xs text-muted-foreground" dateTime={item.receivedAt}>{rowDate.format(new Date(item.receivedAt))}</time>}
              </div>
              <p className={cn("mt-1 truncate text-sm", item.unread && "font-semibold")}>{item.subject || "(No subject)"}</p>
              {item.snippet && <p className="mt-1 truncate text-xs text-muted-foreground">{item.snippet}</p>}
            </button>
          </li>)}
        </ul>
        {page.isError && !!items.length && <p className="px-3 pt-2 text-sm text-destructive" role="alert">{errorMessage(page.error, "More messages could not be loaded.")}</p>}
        {page.hasNextPage && <div className="border-t p-3"><Button type="button" size="sm" variant="outline" className="w-full"
          disabled={page.isFetching} onClick={() => void page.fetchNextPage()}>{page.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div>}
      </section>
      {selected ? <GmailMessage key={selected} id={selected} close={() => setSelected("")} /> :
        <div className="hidden place-content-center justify-items-center gap-3 p-6 text-center text-sm text-muted-foreground md:grid">
          <Mail className="size-9 rounded-lg bg-muted p-2" aria-hidden="true" /> Select a message to read or reply.
        </div>}
    </div>
  </div>;
}
