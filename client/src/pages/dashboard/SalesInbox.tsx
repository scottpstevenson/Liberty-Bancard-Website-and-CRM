import { Link as DashboardLink } from "wouter";
import {InboxPanes,inboxPage,inboxTools,RecordSheet} from '@/components/communications/InboxPanes';
import {MailList,MailTag,MessageHeading,messageText,MessageToolbar,NothingOpen,useReplyFocus} from '@/components/communications/MailParts';
import {mailPreview,mailSender,mailSubject,splitQuoted} from '@/lib/mail-format';
import {MessageText} from './ScottGmail';
import {ConversationFilterBar,NativeMessageRecordContext,useNativeMailboxWorkFilters} from '@/components/communications/NativeMailboxWorkFilters';
import {InboxRecordPanel} from '@/components/communications/InboxRecordPanel';
import {formatAge,formatBusinessDateTime} from '@shared/crm-format';
import type {NativeMessageWork} from '@shared/native-mailbox-work';
import { DeliveryEvidence, reportLabel, type Evidence } from "./DeliveryEvidence";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight, CircleAlert, Forward, MessagesSquare, RefreshCw, Reply, Send } from "lucide-react";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, parseApiRequestError } from "@/lib/queryClient";
import { cn } from "@/lib/utils";
import { useUrlParam } from "@/hooks/use-url-param";
import { useAuth } from "@/hooks/use-auth";

type MessagePreview = {
  id: string;
  from: string | null;
  fromName: string | null;
  subject: string;
  receivedAt: string | null;
  replyTo: string | null;
  delivery?: Evidence[];
  kind: string;
  unread?: boolean;
  context?: NativeMessageWork | null;
};
type Page = { items: MessagePreview[]; nextPage: string | null; account: string };
type Message = MessagePreview & { account: string; body: string; clipped: boolean; receiptId?: number | null; contactId?: number | null; workSourceKey?: string | null };
type Draft = { action: "reply" | "forward"; body: string; recipient: string; id: string };
// Unsent replies by person signed in. They stay while the reader visits another inbox tab or page.
const keptDrafts = new Map<string, Record<string, Draft>>();
type SalesWork = { version: number; ownerId: string | null; ownerName: string | null; status: string | null };
const workStatuses = {
  new: "Needs review", in_progress: "In progress", waiting: "Waiting", resolved: "Resolved", escalated: "Escalated",
} as const;

const inboxKey = "/api/inbox/sales";
const mailforgeUrl = "https://core.thecentralunity.com/SOGo/";
const messageIdPattern = /^(?:j:[A-Za-z0-9_-]{1,512}:)?\d{1,20}:[1-9]\d{0,9}$/;
const pollStates = {
  current: "New replies are being checked", stale: "New replies have not been checked recently",
  catching_up: "Checking for new replies", error: "New replies could not be checked", disconnected: "This mailbox is not connected",
} as const;

const categories = {
  inbox: "Inbox", prospect: "Prospect replies", bounce: "Bounces", auto_reply: "Auto-replies",
  other: "Other mail", mail: "All mail", warmup: "Warm-up",
} as const;
type Category = keyof typeof categories;

function Conversation({message}: {message:Message}) {
  const [open,setOpen] = useState(false);
  const thread = useCrmQuery<{messages: Pick<Message,"id"|"from"|"subject"|"receivedAt"|"body"|"clipped">[]; limited:boolean}>({
    queryKey:[inboxKey,"conversation",message.id],
    enabled:open,
    queryFn:async ({signal}) => {
      const response = await apiRequest("GET", `${inboxKey}/${encodeURIComponent(message.id)}/conversation`, undefined, undefined, signal);
      return response.json();
    },
  });
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button variant="outline" className="min-h-11 max-md:w-11 max-md:px-0 md:min-h-9"><MessagesSquare aria-hidden="true"/><span className="max-md:sr-only">Full conversation</span></Button></DialogTrigger>
    <DialogContent className="!h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !rounded-none !p-0 flex flex-col gap-0 bg-muted/30" style={{backgroundColor:"hsl(var(--background))"}}>
      <header className="border-b bg-card py-4 pl-4 pr-16 md:pl-6">
        <div className="mx-auto max-w-3xl">
          <DialogDescription>Full conversation</DialogDescription>
          <DialogTitle className="mt-1 break-words text-xl">{message.subject || "(No subject)"}</DialogTitle>
        </div>
      </header>
      <div className="relative min-h-0 flex-1 overflow-y-auto bg-card px-4 py-2 md:px-6">
        <div className="mx-auto max-w-3xl space-y-4">
          {thread.isPending ? <CrmDataState state="loading" message="Loading conversation…" /> :
            thread.isError ? <CrmDataState state="unavailable" message="Could not load this conversation." onRetry={()=>void thread.refetch()}/> :
            <div className="divide-y">{thread.data?.messages.map(m => <article key={m.id} className="py-5" aria-current={m.id===message.id ? "true" : undefined}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="break-words text-[15px] font-semibold">{m.id.startsWith("sent-") ? "Liberty Bancard Sales" : mailSender(m.from).name}{m.id===message.id && <span className="ml-2 text-sm font-normal text-muted-foreground">open message</span>}</h3>
                {m.receivedAt && <time className="text-sm text-muted-foreground">{formatBusinessDateTime(m.receivedAt)}</time>}
              </div>
              {m.subject !== message.subject && <p className="mt-1 break-words text-sm text-muted-foreground">{m.subject}</p>}
              <div className={cn(messageText,"mt-3")}>{m.body ? <MessageText body={m.body}/> : "No message text was saved."}</div>
              {m.clipped && <p className="mt-3 text-sm text-muted-foreground">Shortened here. Open the original in Mailforge.</p>}
            </article>)}</div>}
          <p className="text-sm text-muted-foreground">{thread.data?.limited ? "Older messages are not shown here. " : ""}<a className="underline" href={mailforgeUrl} target="_blank" rel="noreferrer">Open Mailforge for originals and attachments</a></p>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

function MessageType({ kind, delivery }: { kind: string; delivery?: Evidence[] }) {
  if (delivery && kind !== "bounce") return <MailTag>{reportLabel(delivery.length===1 ? delivery[0].state : undefined)}</MailTag>;
  if (kind === "bounce") return <MailTag tone="problem"><CircleAlert className="size-3" aria-hidden="true" />Bounce</MailTag>;
  if (kind === "auto_reply") return <MailTag>Auto-reply</MailTag>;
  if (kind === "warmup") return <MailTag>Warm-up</MailTag>;
  if (kind === "prospect") return <MailTag tone="good">Prospect</MailTag>;
  return null;
}

function SalesReplyWork({ sourceKey }: { sourceKey: string }) {
  const { user } = useAuth();
  const staffName = useOwnerNames();
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const [changes, setChanges] = useState<{ ownerId?: string; status?: string; version: number }>();
  const [notice, setNotice] = useState("");
  const attempt = useRef<{ identity: string; id: string }>();
  const endpoint = `/api/inbox/items/${encodeURIComponent(sourceKey)}/ownership`;
  const key = ["/api/inbox/items", sourceKey, "ownership"];
  const work = useCrmQuery<SalesWork>({
    queryKey: key,
    queryFn: async ({ signal }) => (await apiRequest("GET", endpoint, undefined, undefined, signal)).json(),
  });
  const staff = useCrmQuery<Array<{ id: string; email: string }>>({
    queryKey: ["/api/inbox/staff"], enabled: open, staleTime: 60_000,
  });
  const current = work.data;
  const state = (current?.status ?? "new") as keyof typeof workStatuses;
  const stale = changes != null && current?.version !== changes.version;
  const saving = useMutation({
    mutationFn: async (pending: NonNullable<typeof changes>) => {
      if (!user?.id || !Number.isSafeInteger(user.accountVersion) || stale) throw new Error("Reload this reply before saving.");
      const fields = {
        ...(pending.ownerId !== undefined ? { ownerId: pending.ownerId || null } : {}),
        ...(pending.status !== undefined ? { status: pending.status } : {}),
        expectedVersion: pending.version, expectedActorId: user.id, expectedAccountVersion: user.accountVersion,
      };
      const identity = JSON.stringify(fields);
      if (attempt.current?.identity !== identity) attempt.current = { identity, id: crypto.randomUUID() };
      const result = await apiRequest("PATCH", endpoint, { ...fields, commandId: attempt.current.id });
      return (await result.json()) as { item: SalesWork };
    },
    onSuccess: ({ item }) => {
      cache.setQueryData(key, item);
      setChanges(undefined);
      setNotice("Follow-up saved.");
      attempt.current = undefined;
    },
  });
  function edit(field: "ownerId" | "status", value: string) {
    if (!current || stale) return;
    setChanges(previous => ({ version: current.version, ...previous, [field]: value }));
    setNotice("");
    saving.reset();
  }
  return <details className="mb-5 max-w-[68ch] border-y" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
      Follow-up
      {current && <span className="ml-2 break-words font-normal text-muted-foreground">{workStatuses[state] ?? "Needs review"}, {current.ownerName ? staffName(current.ownerName) : "not assigned"}</span>}
    </summary>
    {open && <div className="pb-3">
      {work.isPending && <p role="status" className="text-sm">Loading follow-up…</p>}
      {work.isError && <p role="alert" className="text-sm">Follow-up unavailable. <Button size="sm" variant="outline" onClick={() => void work.refetch()}>Try again</Button></p>}
      {current && !work.isError && <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (changes && !stale && !saving.isPending) saving.mutate(changes);
      }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="min-w-0 text-sm font-medium">Owner
            <select aria-label="Reply owner" className="mt-1 block min-h-11 w-full rounded-md border bg-background px-2"
              disabled={!staff.data || staff.isError || stale || saving.isPending} value={changes?.ownerId ?? current.ownerId ?? ""}
              onChange={event => edit("ownerId", event.target.value)}>
              <option value="">Unassigned</option>
              {current.ownerId && !staff.data?.some(option => option.id === current.ownerId) &&
                <option value={current.ownerId} disabled>{current.ownerName ? staffName(current.ownerName) : "Current owner"}</option>}
              {staff.data?.map(option => <option key={option.id} value={option.id}>{staffName(option.email)}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm font-medium">Status
            <select aria-label="Reply status" className="mt-1 block min-h-11 w-full rounded-md border bg-background px-2"
              disabled={stale || saving.isPending} value={changes?.status ?? state} onChange={event => edit("status", event.target.value)}>
              {Object.entries(workStatuses).map(([status, label]) => <option key={status} value={status}>{label}</option>)}
            </select>
          </label>
        </div>
        {staff.isError && <p role="alert" className="text-sm">Owner choices are unavailable. <Button type="button" size="sm" variant="outline" onClick={() => void staff.refetch()}>Retry choices</Button></p>}
        {stale && <p role="alert" className="text-sm">Another change was saved. <Button type="button" size="sm" variant="outline" onClick={() => { setChanges(undefined); saving.reset(); }}>Use current details</Button></p>}
        {saving.isError && <p role="alert" className="text-sm text-destructive">{parseApiRequestError(saving.error.message).reason ?? "Follow-up could not be saved."} <Button type="button" size="sm" variant="outline" onClick={() => void work.refetch()}>Refresh details</Button></p>}
        {notice && <p role="status" className="text-sm">{notice}</p>}
        <Button className="min-h-11" size="sm" disabled={!changes || stale || saving.isPending} type="submit">{saving.isPending ? "Saving…" : "Save follow-up"}</Button>
      </form>}
    </div>}
  </details>;
}

function MessageReader({ message, back, draft, setDraft, record }: {
  message: Message; back: () => void; record: ReactNode; draft: Draft | null; setDraft: Dispatch<SetStateAction<Draft | null>>;
}) {
  const [sent, setSent] = useState(false);
  const [failure, setFailure] = useState("");
  const [discarding, setDiscarding] = useState(false);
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
      void queryClient.invalidateQueries({ queryKey: [inboxKey,"conversation",message.id] });
      void queryClient.invalidateQueries({ queryKey: ["/api/inbox/sent-email"] });
    },
    onError: error => {
      const { code, reason } = parseApiRequestError(error.message);
      setFailure(reason ?? "The send could not be confirmed. Check Sent emails before starting another send.");
      if (code === "sales_send_not_accepted") setDraft(current => current && { ...current, id: crypto.randomUUID() });
    },
  });
  const openDraft = (action: Draft["action"]) => {
    setSent(false);
    setFailure("");
    setDraft({ action, recipient: "", body: "", id: crypto.randomUUID() });
  };
  const closeDraft = () => { setDiscarding(false); setDraft(null); setFailure(""); };
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft && !mutation.isPending) mutation.mutate(draft);
  };
  const sender = mailSender(message.from, message.fromName), parts = splitQuoted(message.body);
  useReplyFocus(!!draft, draft?.action === "forward" ? "sales-forward-to" : "sales-reply");
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col" aria-label="Selected Sales message">
      <MessageToolbar onBack={back}>
        <Button className="min-h-11 md:min-h-9" disabled={!message.replyTo || !!draft} onClick={() => openDraft("reply")}><Reply aria-hidden="true" /> Reply</Button>
        <Button className="min-h-11 max-md:w-11 max-md:px-0 md:min-h-9" variant="outline" disabled={!message.body || message.clipped || !!draft} onClick={() => openDraft("forward")}><Forward aria-hidden="true" /><span className="max-md:sr-only">Forward</span></Button>
        <Conversation message={message}/>
        {record && <RecordSheet title={sender.name}>{record}</RecordSheet>}
      </MessageToolbar>
      <div className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5"><article>
      <MessageHeading subject={mailSubject(message.subject)} sender={sender} at={message.receivedAt}>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm empty:hidden">
          <MessageType delivery={message.delivery} kind={message.kind} />
          {message.receiptId && <DashboardLink className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4 md:min-h-0"
            href={`/dashboard/comms-hub?view=sent&sentReceipt=${message.receiptId}`}>See the email we sent</DashboardLink>}
          {!record && sender.address && !sender.automated && <span className="text-muted-foreground">Not linked to a contact. <DashboardLink className="font-medium text-primary underline underline-offset-4" href={`/dashboard/contacts?search=${encodeURIComponent(sender.address)}`}>Look in Contacts</DashboardLink></span>}
        </div>
      </MessageHeading>
      {message.delivery && <div className="mb-5"><DeliveryEvidence events={message.delivery}/></div>}
      {message.workSourceKey && <SalesReplyWork sourceKey={message.workSourceKey} />}
      <div className={cn(messageText, !message.workSourceKey && "border-t pt-5")}>{message.body ? <MessageText body={parts.text}/> : "No message text is available here."}</div>
      {parts.quoted && <details className="mt-4 max-w-[68ch]"><summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-primary">Show the earlier message</summary>
        <div className={cn(messageText, "border-l-2 pl-4 text-muted-foreground")}><MessageText body={parts.quoted}/></div></details>}
      <p className="mt-5 text-sm text-muted-foreground">{message.clipped && "Only the beginning is shown. "}
        <a href={mailforgeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4 md:min-h-0">Open in Mailforge <ArrowUpRight className="size-3.5" aria-hidden="true" /></a>
      </p>
      {sent && <p role="status" className="mt-5 max-w-[68ch] rounded-md bg-primary/10 px-3 py-2 text-sm font-medium text-primary">Email sent. It is in Sent emails.</p>}
      {draft && (
        <form onSubmit={submit} className="mt-6 max-w-[68ch] border-t pt-4" aria-label={draft.action === "reply" ? "Reply" : "Forward"}>
          <h3 className="font-semibold">{draft.action === "reply" ? "Reply from Sales" : "Forward from Sales"}</h3>
          <p className="mt-1 break-words text-xs text-muted-foreground">From {message.account}</p>
          {draft.action === "reply" ? <p className="mb-3 mt-2 text-sm">To {message.replyTo}</p> : (
            <label className="mb-3 mt-2 block text-sm font-medium">
              Recipient
              <Input id="sales-forward-to" type="email" required maxLength={254} value={draft.recipient}
                onChange={event => setDraft({ ...draft, recipient: event.target.value })} disabled={mutation.isPending} className="mt-1" />
            </label>
          )}
          <label className="block text-sm font-medium">
            {draft.action === "reply" ? "Message" : "Add a note"}
            <Textarea id="sales-reply" rows={7} required={draft.action === "reply"} maxLength={20_000}
              value={draft.body} onChange={event => setDraft({ ...draft, body: event.target.value })} disabled={mutation.isPending} className="mt-1" />
          </label>
          {draft.action === "forward" && <p className="mt-2 text-xs text-muted-foreground">The message text below is included. Open Mailforge to forward attachments.</p>}
          {failure && <p role="alert" className="mt-3 text-sm font-medium text-destructive">{failure}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11 md:min-h-9" disabled={mutation.isPending || (draft.action === "reply" && !draft.body.trim())}><Send className="size-4" aria-hidden="true" /> {mutation.isPending ? "Sending…" : "Send email"}</Button>
            <Button type="button" className="min-h-11 md:min-h-9" variant="ghost" disabled={mutation.isPending} onClick={() => draft.body.trim() || draft.recipient.trim() ? setDiscarding(true) : closeDraft()}>Cancel</Button>
          </div>
          <ConfirmDialog open={discarding} title={draft.action === "reply" ? "Discard this reply?" : "Discard this forward?"} description="The text you typed will be deleted. Nothing has been sent." confirmLabel="Discard" cancelLabel="Keep writing" destructive onConfirm={closeDraft} onClose={() => setDiscarding(false)} testId="dialog-discard-sales-draft" />
        </form>
      )}
      </article></div>
    </section>
  );
}

export default function SalesInbox() {
  const work=useNativeMailboxWorkFilters();
  const [search, setSearch] = useUrlParam("salesSearch", "", raw => raw.length <= 160 ? raw : undefined, { history: "replace" });
  const [selected, setSelected] = useUrlParam("salesMessage", "", raw => messageIdPattern.test(raw) ? raw : undefined);
  const [folder, setFolder] = useUrlParam<"inbox" | "junk">("salesFolder", "inbox", raw => raw === "junk" || raw === "inbox" ? raw : undefined);
  const [category,setCategory] = useUrlParam<Category>("salesCategory","inbox",raw=>raw==="all"?"mail":Object.hasOwn(categories,raw)?raw as Category:undefined);
  // Warm-up mail stays out unless it is asked for: its own category, or the shared "Warm-up email: Included" filter on All mail.
  const requestCategory = category==="mail" && work.value.warmup ? "all" : category;
  const { user } = useAuth(), draftOwner = user?.id ?? "";
  const [drafts, setDrafts] = useState<Record<string, Draft>>(() => keptDrafts.get(draftOwner) ?? {});
  useEffect(() => { if (draftOwner) keptDrafts.set(draftOwner, drafts); }, [draftOwner, drafts]);
  const tracking = useCrmQuery<{ state: keyof typeof pollStates; lastSuccessAt: string | null }>({
    queryKey: [`${inboxKey}/status`], refetchInterval: 30_000,
  });
  const hasDraft = Object.values(drafts).some(draft => draft.body.trim() || draft.recipient.trim());
  useEffect(() => {
    if (!hasDraft) return;
    const protectDraft = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", protectDraft);
    return () => window.removeEventListener("beforeunload", protectDraft);
  }, [hasDraft]);
  const chooseFolder = (value: "inbox" | "junk") => {
    setSelected("");
    setFolder(value);
    setCategory(value==="junk" ? "mail" : "inbox");
  };

  const inbox = useCrmInfiniteQuery<Page>({
    queryKey: [inboxKey, "list", search, folder, requestCategory,work.value],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ search, folder, category: requestCategory,...work.params });
      if (typeof pageParam === "string") params.set("before", pageParam);
      const response = await apiRequest("GET", `${inboxKey}?${params}`, undefined, undefined, signal);
      return await response.json();
    },
    getNextPageParam: page => page.nextPage ?? undefined,
    staleTime: 30_000,
  });
  const message = useCrmQuery<Message>({
    queryKey: [inboxKey, "message", selected],
    enabled: !!selected,
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", `${inboxKey}/${encodeURIComponent(selected ?? "")}`, undefined, undefined, signal);
      return await response.json();
    },
  });
  // Nobody has connected this mailbox yet: that is a setup step, not an error to retry.
  const notConnected = tracking.data?.state === "disconnected" || (inbox.error instanceof Error && parseApiRequestError(inbox.error).code === "sales_mailbox_not_connected");
  const pages = inbox.data?.pages ?? [];
  const items = pages.flatMap(page => page.items);

  const open = selected ? message.data : undefined;
  const context = items.find(item => item.id === selected)?.context;
  const record = !open ? null : context ? <NativeMessageRecordContext context={context} /> : open.contactId ? <InboxRecordPanel contactId={open.contactId} /> : null;
  const filtered = !!search || work.active || category !== "inbox";

  return (
    <section className={inboxPage(!!selected)} aria-labelledby="sales-inbox-heading">
      <div className={inboxTools(!!selected)}>
        <PageTitle id="sales-inbox-heading" className="sr-only">Sales inbox</PageTitle>
        <ConversationFilterBar value={work.value} onChange={value=>{setSelected("");work.set(value);}} search={search} onSearch={value=>{setSelected("");setSearch(value);}} searchLabel="Search sender or subject" salesMailbox
          source={{value:folder,options:{inbox:"Main mailbox",junk:"Junk"},onChange:value=>chooseFolder(value as "inbox"|"junk")}}>
          <Button variant="ghost" className="size-11 shrink-0 p-0 md:size-10" aria-label="Refresh Sales inbox" title="Refresh Sales inbox" disabled={inbox.isFetching} onClick={() => void inbox.refetch()}>
            <RefreshCw className={cn(inbox.isFetching && "motion-safe:animate-spin")} aria-hidden="true" /></Button>
        </ConversationFilterBar>
        {!notConnected && (tracking.isError || (tracking.data && tracking.data.state !== "current")) && <p role="status" className="pt-2 text-sm text-muted-foreground">
          {tracking.data ? pollStates[tracking.data.state] : "New reply checks could not be read"}{tracking.data?.lastSuccessAt && <>. Last checked {formatAge(tracking.data.lastSuccessAt)} ago</>}.</p>}
        <div role="group" aria-label="Message categories" className="-mx-3 mt-1 flex gap-1 overflow-x-auto px-3 md:mx-0 md:px-0">
          {(Object.keys(categories) as Category[]).map(key => <button type="button" key={key} aria-pressed={category===key} onClick={()=>{setSelected("");setCategory(key);}}
            className={cn("min-h-11 shrink-0 border-b-2 px-2.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:min-h-9", category===key ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {key==="inbox" && folder==="junk" ? "Unsorted and replies" : categories[key]}
          </button>)}
        </div>
      </div>
      <InboxPanes open={!!selected} record={record} list={<div className="relative min-h-0 min-w-0 flex-1 overflow-y-auto" aria-label="Sales messages" role="region">
          {inbox.isPending ? <CrmDataState state="loading" message="Loading Sales messages…" />
            : notConnected && !pages.length ? <div className="space-y-2 p-6 text-sm" data-testid="sales-not-connected"><p className="font-semibold">The Sales mailbox is not connected</p>
              <p className="text-muted-foreground">Replies to sales emails appear here once it is. An administrator needs to add the mailbox address and password to the CRM’s settings. Until then, read these replies in Mailforge.</p>
              <a href={mailforgeUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1 font-medium text-primary underline underline-offset-4">Open Mailforge <ArrowUpRight className="size-3.5" aria-hidden="true" /></a></div>
            : inbox.isError && !pages.length ? <CrmDataState state="unavailable" message="The Sales inbox could not be loaded." onRetry={() => void inbox.refetch()} />
            : !items.length ? <CrmDataState state={inbox.hasNextPage ? "pending" : filtered ? "no-match" : "empty"} message={inbox.hasNextPage ? "No matches in recent mail. Load more to look further back." : filtered ? "No messages match these filters." : "No messages in this mailbox."} />
            : (
              <MailList label="Sales inbox messages" selected={selected} onOpen={setSelected} rows={items.map(item => {
                const sender = mailSender(item.from, item.fromName);
                return { id: item.id, sender: sender.name, automated: item.kind === "bounce" || sender.automated, subject: mailSubject(item.subject), at: item.receivedAt, unread: !!item.unread, org: item.context?.company,
                  preview: sender.address ?? "", tag: drafts[item.id]?.body.trim() ? <MailTag tone="good">Draft</MailTag> : <MessageType delivery={item.delivery} kind={item.kind} /> };
              })} />
            )}
          {inbox.hasNextPage && <div className="border-t p-2"><Button variant="outline" className="min-h-11 w-full" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchingNextPage ? "Loading…" : inbox.isFetchNextPageError ? "Retry" : "Load more"}</Button></div>}
        </div>}
        reader={selected ? (
          message.isPending ? <><MessageToolbar onBack={() => setSelected("")}/><div className="p-4"><CrmDataState state="loading" message="Opening message…" /></div></>
            : message.isError || !message.data ? <><MessageToolbar onBack={() => setSelected("")}/><div className="p-4"><CrmDataState state="unavailable" message="This message could not be opened." onRetry={() => void message.refetch()} /></div></>
            : <MessageReader key={message.data.id} message={message.data} record={record} back={() => setSelected("")}
                draft={drafts[message.data.id] ?? null} setDraft={change => {
                  const id = message.data.id;
                  setDrafts(current => {
                    const next = typeof change === "function" ? change(current[id] ?? null) : change;
                    const nextDrafts = { ...current };
                    if (next) nextDrafts[id] = next;
                    else delete nextDrafts[id];
                    return nextDrafts;
                  });
                }} />
        ) : notConnected ? <NothingOpen>Messages open here once the mailbox is connected.</NothingOpen> : <NothingOpen/>} />
    </section>
  );
}
