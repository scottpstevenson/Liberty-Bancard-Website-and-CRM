import { messageParts } from "@/lib/message-text";
import {InboxPanes,inboxPage,inboxTools,RecordSheet} from '@/components/communications/InboxPanes';
import {MailList,MessageHeading,messageText,MessageToolbar,NothingOpen,useReplyFocus} from '@/components/communications/MailParts';
import {mailPreview,mailSender,mailSubject,splitQuoted} from '@/lib/mail-format';
import {ConversationFilterBar,NativeMessageRecordContext,useNativeMailboxWorkFilters} from '@/components/communications/NativeMailboxWorkFilters';
import { useEffect, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowUpRight, Paperclip, RefreshCw, Reply, Send } from "lucide-react";
import { Link } from "wouter";
import {
  GMAIL_MESSAGE_ID, SCOTT_GMAIL_ADDRESS, SCOTT_GMAIL_PATH, SCOTT_GMAIL_URL,
  type ScottGmailMessage, type ScottGmailPage,
} from "@shared/scott-gmail";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useUrlParam } from "@/hooks/use-url-param";
import { apiRequest, parseApiRequestError } from "@/lib/queryClient";
import { cn } from "@/lib/utils";

const parseId = (raw: string) => GMAIL_MESSAGE_ID.test(raw) ? raw : undefined;

function errorMessage(error: Error | null, fallback: string) {
  return error ? parseApiRequestError(error.message).reason ?? fallback : fallback;
}

// Plain text stays escaped. Links are built from parsed addresses and always show the site they open.
function MessageText({body}: {body:string}) {
  return <>{messageParts(body).map((part,index) => {
    if (part.kind !== "link") return part.kind === "strong" ? <strong key={index}>{part.text}</strong> : part.text;
    return <a className="font-medium underline underline-offset-4" key={index} href={part.href} title={part.full}
      {...(part.internal ? {} : {target:"_blank",rel:"noopener noreferrer"})}>{part.text}</a>;
  })}</>;
}

// Replies typed but not sent, by message. Opening another message and coming back keeps them.
const keptReplies = new Map<string, string>();

function GmailMessage({ id, close }: { id: string; close: () => void }) {
  const [draft, setDraft] = useState(() => keptReplies.get(id) ?? "");
  const [composing, setComposing] = useState(() => keptReplies.has(id));
  useEffect(() => { if (draft.trim()) keptReplies.set(id, draft); else keptReplies.delete(id); }, [id, draft]);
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

  const message = detail.data && !detail.isError ? detail.data : null;
  const sender = mailSender(message?.from), parts = splitQuoted(message?.body ?? "");
  useReplyFocus(composing, "gmail-reply");

  return <section aria-label="Gmail message" className="!p-0 flex min-h-0 min-w-0 flex-1 flex-col">
    <MessageToolbar onBack={close}>
      {message?.replyTo && <Button type="button" className="min-h-11 md:min-h-9" disabled={composing} onClick={() => { setSent(false); reply.reset(); setComposing(true); }}>
        <Reply className="size-4" aria-hidden="true" /> Reply
      </Button>}
      {message?.context && <RecordSheet title={message.context.contactName ?? "Contact"}><NativeMessageRecordContext context={message.context}/></RecordSheet>}
      {message && <Button asChild variant="outline" className="min-h-11 md:min-h-9">
        <a href={message.gmailUrl} target="_blank" rel="noopener noreferrer"><span><span className="max-[429px]:sr-only">Open in </span>Gmail</span> <ArrowUpRight className="size-4" aria-hidden="true" /></a>
      </Button>}
    </MessageToolbar>
    <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
      {detail.isPending && <CrmDataState state="loading" message="Opening message…" />}
      {detail.isError && <CrmDataState state="unavailable" message={errorMessage(detail.error, "Gmail could not load this message.")} onRetry={() => void detail.refetch()} />}
      {message && <article>
        <MessageHeading subject={mailSubject(message.subject)} sender={sender} at={message.receivedAt}>
          {!message.context && !sender.automated && sender.address && <p className="mt-3 text-sm text-muted-foreground">This sender is not linked to a contact. <Link className="font-medium text-primary underline underline-offset-4" href={"/dashboard/contacts?search=" + encodeURIComponent(sender.address)}>Look in Contacts</Link></p>}
        </MessageHeading>
        <div className={cn(messageText, "border-t pt-5")}>
          {parts.text ? <MessageText body={parts.text}/> : (message.clipped ? "Open in Gmail to read the message body." : "This message has no text.")}
        </div>
        {parts.quoted && <details className="mt-4 max-w-[68ch]"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-primary">Show the earlier message</summary>
          <div className={cn(messageText, "border-l-2 pl-4 text-muted-foreground")}><MessageText body={parts.quoted}/></div></details>}
        {message.clipped && message.body && <p className="mt-4 text-sm text-muted-foreground">Open in Gmail to read the complete message.</p>}
        {message.attachments.length > 0 && <div className="mt-6 max-w-[68ch] border-t pt-4 text-sm">
          <p className="font-medium">{message.attachments.length === 1 ? "1 attachment" : `${message.attachments.length} attachments`}</p>
          <ul className="mt-2 space-y-1.5">
            {message.attachments.map((file, index) => <li key={index} className="flex items-start gap-2 break-all"><Paperclip className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />{file}</li>)}
          </ul>
          <p className="mt-2 text-muted-foreground">Open in Gmail to view or download.</p>
        </div>}
        {sent && <p className="mt-6 max-w-[68ch] rounded-md bg-primary/10 px-3 py-2 text-sm font-medium text-primary" role="status">Reply sent from Gmail.</p>}
        {composing && <form className="mt-6 max-w-[68ch] space-y-3 border-t pt-4" aria-label="Reply" onSubmit={submit}>
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm"><dt className="text-muted-foreground">To</dt><dd className="break-all">{message.replyTo}</dd>
            <dt className="text-muted-foreground">From</dt><dd className="break-all">{SCOTT_GMAIL_ADDRESS}</dd></dl>
          <label htmlFor="gmail-reply" className="sr-only">Your reply</label>
          <Textarea id="gmail-reply" value={draft} maxLength={18_000} rows={7} placeholder="Write your reply…"
            disabled={reply.isPending || uncertain} onChange={event => setDraft(event.target.value)} />
          {failure && <p role="alert" className="text-sm text-destructive">{failure.reason ?? "The reply could not be confirmed. Check the Gmail thread before trying again."}</p>}
          <div className="flex gap-2">
            <Button type="submit" className="min-h-11 md:min-h-9" disabled={!draft.trim() || reply.isPending || uncertain}>
              <Send className="size-4" aria-hidden="true" /> {reply.isPending ? "Sending…" : "Send reply"}
            </Button>
            <Button type="button" variant="ghost" className="min-h-11 md:min-h-9" disabled={reply.isPending || uncertain} onClick={() => setComposing(false)}>Close draft</Button>
          </div>
        </form>}
      </article>}
    </div>
  </section>;
}

export default function ScottGmail() {
  const work=useNativeMailboxWorkFilters();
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
  // Same request as the open message, so this shares its result instead of reading Gmail twice.
  const opened = useCrmQuery<ScottGmailMessage>({ queryKey: [SCOTT_GMAIL_PATH, selected], enabled: !!selected,
    queryFn: async ({ signal }) => (await apiRequest("GET", SCOTT_GMAIL_PATH + "/" + encodeURIComponent(selected), undefined, undefined, signal)).json() });
  const filtered = !!query || work.active;
  const rows = items.map(item => {
    const sender = mailSender(item.from);
    return { id: item.id, sender: sender.name, automated: sender.automated, subject: mailSubject(item.subject), preview: mailPreview(item.subject, item.snippet, sender.automated), at: item.receivedAt, unread: item.unread };
  });
  return <div className={cn(inboxPage(!!selected), "liberty-mail")}>
    <div className={inboxTools(!!selected)}>
      <PageTitle className="sr-only">Scott’s Gmail</PageTitle>
      <ConversationFilterBar value={work.value} onChange={value=>{setSelected("");work.set(value);}} search={query} onSearch={value=>{setSelected("");setQuery(value);}} searchLabel="Search Gmail">
        <Button type="button" variant="ghost" className="size-11 shrink-0 p-0 md:size-10" aria-label="Refresh Gmail" title="Refresh Gmail" disabled={page.isFetching} onClick={() => void page.refetch()}>
          <RefreshCw className={cn("size-4", page.isFetching && "motion-safe:animate-spin")} aria-hidden="true" /></Button>
        <Button asChild variant="ghost" className="min-h-10 shrink-0 max-md:hidden"><a href={SCOTT_GMAIL_URL} target="_blank" rel="noopener noreferrer">Open Gmail <ArrowUpRight className="size-4" aria-hidden="true" /></a></Button>
      </ConversationFilterBar>
    </div>
    <InboxPanes open={!!selected} record={selected && opened.data?.context && !opened.isError ? <NativeMessageRecordContext context={opened.data.context}/> : undefined} list={<section aria-label="Gmail messages" className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
        {page.isPending && <div className="p-3"><CrmDataState state="loading" message="Loading Gmail messages…" /></div>}
        {page.isError && !items.length && <div className="p-3"><CrmDataState state="unavailable" message={errorMessage(page.error, "Gmail could not load messages.")} onRetry={() => void page.refetch()} /></div>}
        {!page.isPending && !page.isError && !items.length && <div className="p-3"><CrmDataState state={page.hasNextPage ? "pending" : filtered ? "no-match" : "empty"}
          message={page.hasNextPage ? "No matches in recent mail. Load more to look further back." : filtered ? "No Gmail messages match these filters." : "Your Gmail inbox is empty."} /></div>}
        <MailList rows={rows} selected={selected} onOpen={setSelected} label="Messages" />
        {page.isError && !!items.length && <p className="px-3 pt-2 text-sm text-destructive" role="alert">{errorMessage(page.error, "More messages could not be loaded.")}</p>}
        {page.hasNextPage && <div className="border-t p-2"><Button type="button" variant="outline" className="min-h-11 w-full"
          disabled={page.isFetching} onClick={() => void page.fetchNextPage()}>{page.isFetchingNextPage ? "Loading…" : "Load more"}</Button></div>}
      </section>}
      reader={selected ? <GmailMessage key={selected} id={selected} close={() => setSelected("")} /> : <NothingOpen>Select a message to read or reply.</NothingOpen>} />
  </div>;
}
/** The other inboxes show message text the same way. */
export { MessageText };
