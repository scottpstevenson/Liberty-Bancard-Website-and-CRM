import { Link as DashboardLink } from "wouter";
import {backOnly,InboxPanes,RecordSheet} from '@/components/communications/InboxPanes';
import {ConversationFilterBar,NativeMessageRecordContext,useNativeMailboxWorkFilters} from '@/components/communications/NativeMailboxWorkFilters';
import {InboxRecordPanel} from '@/components/communications/InboxRecordPanel';
import {formatAge,formatBusinessDateTime} from '@shared/crm-format';
import type {NativeMessageWork} from '@shared/native-mailbox-work';
import { DeliveryEvidence, reportLabel, type Evidence } from "./DeliveryEvidence";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useRef, useState, type Dispatch, type FormEvent, type ReactNode, type SetStateAction } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, CircleAlert, Forward, Maximize2, Mail, RefreshCw, Reply, Send, UserRound } from "lucide-react";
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
type SalesWork = { version: number; ownerId: string | null; ownerName: string | null; status: string | null };
const workStatuses = {
  new: "Needs review", in_progress: "In progress", waiting: "Waiting", resolved: "Resolved", escalated: "Escalated",
} as const;

const inboxKey = "/api/inbox/sales";
const mailforgeUrl = "https://core.thecentralunity.com/SOGo/";
const messageIdPattern = /^(?:j:[A-Za-z0-9_-]{1,512}:)?\d{1,20}:[1-9]\d{0,9}$/;
const pollStates = {
  current: "Reply tracking current", stale: "Reply tracking needs attention",
  catching_up: "Checking for replies", error: "Reply tracking interrupted", disconnected: "Mailbox disconnected",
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
    <DialogTrigger asChild><Button variant="outline" size="sm"><Maximize2 className="size-4" aria-hidden="true"/>Fullscreen</Button></DialogTrigger>
    <DialogContent className="!h-[100dvh] !max-h-[100dvh] !w-screen !max-w-none !rounded-none !p-0 flex flex-col gap-0 bg-muted/30" style={{backgroundColor:"hsl(var(--background))"}}>
      <header className="border-b bg-card py-5 pl-6 pr-16">
        <div className="mx-auto max-w-3xl">
          <DialogDescription>Sales inbox · Conversation</DialogDescription>
          <DialogTitle className="mt-1 break-words text-xl">{message.subject || "(No subject)"}</DialogTitle>
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-4 py-6">
        <div className="mx-auto max-w-3xl space-y-4">
          {thread.isPending ? <CrmDataState state="loading" message="Loading conversation…" /> :
            thread.isError ? <CrmDataState state="unavailable" message="Could not load this conversation." onRetry={()=>void thread.refetch()}/> :
            thread.data?.messages.map(m => <article key={m.id} className={cn("rounded-xl border bg-card p-5 shadow-sm sm:p-7",m.id===message.id && "border-primary/40")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong className="break-all text-sm">{m.id.startsWith("sent-") ? "Liberty Bancard Sales" : m.from || "Unknown sender"}</strong>
                {m.receivedAt && <time className="text-xs text-muted-foreground">{formatBusinessDateTime(m.receivedAt)}</time>}
              </div>
              {m.subject !== message.subject && <p className="mt-1 break-words text-sm text-muted-foreground">{m.subject}</p>}
              <p className="mt-5 whitespace-pre-wrap break-words leading-7">{m.body || "No saved message text available."}</p>
              {m.clipped && <p className="mt-3 text-sm text-muted-foreground">Long message shortened. Open the original in Mailforge.</p>}
            </article>)}
          <p className="text-sm text-muted-foreground">{thread.data?.limited ? "Showing a limited conversation. " : ""}Includes linked messages in this folder and saved Sales replies. <a className="underline" href={mailforgeUrl} target="_blank" rel="noreferrer">Open Mailforge for originals and attachments</a></p>
        </div>
      </div>
    </DialogContent>
  </Dialog>;
}

function MessageType({ kind, delivery }: { kind: string; delivery?: Evidence[] }) {
  if (delivery && kind !== "bounce") return <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">{reportLabel(delivery.length===1 ? delivery[0].state : undefined)}</span>;
  if (kind === "bounce") return <span className="inline-flex items-center gap-1 rounded bg-destructive/10 px-1.5 py-0.5 text-xs font-medium text-destructive"><CircleAlert className="size-3" aria-hidden="true" /> Bounce</span>;
  if (kind === "auto_reply") return <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Auto-reply</span>;
  if (kind === "warmup") return <span className="rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">Warm-up</span>;
  if (kind === "prospect") return <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs text-primary">Prospect reply</span>;
  return null;
}

function SalesReplyWork({ sourceKey }: { sourceKey: string }) {
  const { user } = useAuth();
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
  return <details className="mb-4 rounded-lg border bg-muted/25 px-3" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium">
      Reply follow-up
      {current && <span className="ml-2 break-words font-normal text-muted-foreground">{current.ownerName ?? "Unassigned"} · {workStatuses[state] ?? "Needs review"}</span>}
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
                <option value={current.ownerId} disabled>{current.ownerName ?? "Current owner"}</option>}
              {staff.data?.map(option => <option key={option.id} value={option.id}>{option.email}</option>)}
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
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draft && !mutation.isPending) mutation.mutate(draft);
  };
  return (
    <article className="min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-4 md:px-6" aria-label="Selected Sales message">
      <div className="flex items-center justify-between gap-2"><Button variant="ghost" className={cn("-ml-2 min-h-11 gap-1.5 px-2", backOnly)} onClick={back}><ArrowLeft className="size-4" aria-hidden="true" /> Back to messages</Button>
        <RecordSheet title="Linked record">{record}</RecordSheet></div>
      <div className="flex flex-wrap items-center gap-2"><MessageType delivery={message.delivery} kind={message.kind} />
        {message.receivedAt && <time dateTime={message.receivedAt} className="text-xs text-muted-foreground">{formatBusinessDateTime(message.receivedAt)}</time>}
        {message.receiptId && <DashboardLink className="inline-flex min-h-11 items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          href={`/dashboard/comms-hub?view=sent&sentReceipt=${message.receiptId}`}>View sent email <ArrowUpRight className="size-3.5" aria-hidden="true" /></DashboardLink>}
      </div>
      {message.delivery && <DeliveryEvidence events={message.delivery}/>}
      <h2 className="mt-2 break-words text-xl font-semibold tracking-tight">{message.subject || "(No subject)"}</h2>
      <p className="mt-2 break-words text-sm"><span className="font-medium">{message.fromName || message.from || "Unknown sender"}</span>
        {message.fromName && message.from && <span className="ml-2 text-muted-foreground">{message.from}</span>}
      </p>
      <div className="my-5 flex flex-wrap gap-2 border-b pb-4">
        <Conversation message={message}/>
        <Button size="sm" variant="outline" disabled={!message.replyTo || !!draft} onClick={() => openDraft("reply")}><Reply className="size-4" aria-hidden="true" /> Reply</Button>
        <Button size="sm" variant="outline" disabled={!message.body || message.clipped || !!draft} onClick={() => openDraft("forward")}><Forward className="size-4" aria-hidden="true" /> Forward</Button>
        {message.contactId && <Button size="sm" variant="ghost" asChild>
          <DashboardLink href={`/dashboard/contacts/${message.contactId}`}><UserRound className="size-4" aria-hidden="true" /> Open contact</DashboardLink>
        </Button>}
      </div>
      {message.workSourceKey && <SalesReplyWork sourceKey={message.workSourceKey} />}
      {sent && <p role="status" className="mb-4 rounded-md bg-emerald-600/10 p-3 text-sm text-foreground">Mailforge accepted the email. It’s recorded in Sent emails.</p>}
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
  const work=useNativeMailboxWorkFilters();
  const [search, setSearch] = useUrlParam("salesSearch", "", raw => raw.length <= 160 ? raw : undefined, { history: "replace" });
  const [selected, setSelected] = useUrlParam("salesMessage", "", raw => messageIdPattern.test(raw) ? raw : undefined);
  const [folder, setFolder] = useUrlParam<"inbox" | "junk">("salesFolder", "inbox", raw => raw === "junk" || raw === "inbox" ? raw : undefined);
  const [category,setCategory] = useUrlParam<Category>("salesCategory","inbox",raw=>raw==="all"?"mail":Object.hasOwn(categories,raw)?raw as Category:undefined);
  // Warm-up mail stays out unless it is asked for: its own category, or the shared "Warm-up email: Included" filter on All mail.
  const requestCategory = category==="mail" && work.value.warmup ? "all" : category;
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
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
  const pages = inbox.data?.pages ?? [];
  const items = pages.flatMap(page => page.items);

  const open = selected ? message.data : undefined;
  const context = items.find(item => item.id === selected)?.context;
  const record = !open ? null : context ? <NativeMessageRecordContext context={context} /> : open.contactId ? <InboxRecordPanel contactId={open.contactId} /> : <NativeMessageRecordContext />;
  const filtered = !!search || work.active || category !== "inbox";

  return (
    <section className="crm-page crm-inbox-workspace flex flex-col !pt-2" aria-labelledby="sales-inbox-heading">
      <div className={cn("!mb-2 !block shrink-0", selected && "max-lg:!hidden")}>
        <PageTitle id="sales-inbox-heading" className="sr-only">Sales inbox</PageTitle>
        <ConversationFilterBar value={work.value} onChange={value=>{setSelected("");work.set(value);}} search={search} onSearch={value=>{setSelected("");setSearch(value);}} searchLabel="Search sender or subject" salesMailbox
          source={{value:folder,options:{inbox:"Main mailbox",junk:"Junk"},onChange:value=>chooseFolder(value as "inbox"|"junk")}}/>
        <div className="flex min-h-9 items-center gap-x-3 gap-y-1">
          {pages[0]?.account && <p className="hidden break-all text-xs sm:block text-muted-foreground">{pages[0].account}</p>}
          <p role="status" className="text-xs text-muted-foreground">
            {tracking.data ? pollStates[tracking.data.state] : tracking.isError ? "Reply tracking status unavailable" : "Checking reply tracking…"}
            {tracking.data?.lastSuccessAt && <> · last sync {formatAge(tracking.data.lastSuccessAt)} ago</>}
          </p>
          <Button variant="ghost" className="ml-auto min-h-11 min-w-11 px-2 md:min-h-9" disabled={inbox.isFetching} onClick={() => void inbox.refetch()}>
            <RefreshCw className={cn("size-4 sm:mr-1.5", inbox.isFetching && "motion-safe:animate-spin")} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Refresh</span>
          </Button>
        </div>
        <div role="group" aria-label="Message categories" className="flex gap-1 overflow-x-auto">
          {(Object.keys(categories) as Category[]).map(key => <Button key={key} size="sm" variant={category===key?"secondary":"ghost"}
            aria-pressed={category===key} className="min-h-11 shrink-0 md:min-h-8" onClick={()=>{setSelected("");setCategory(key);}}>
            {key==="inbox" && folder==="junk" ? "Unsorted and replies" : categories[key]}
          </Button>)}
        </div>
      </div>
      <InboxPanes open={!!selected} record={record} list={<div className="min-h-0 min-w-0 flex-1 overflow-y-auto" aria-label="Sales messages" role="region">
          {inbox.isPending ? <CrmDataState state="loading" message="Loading Sales messages…" />
            : inbox.isError && !pages.length ? <CrmDataState state="unavailable" message="The Sales inbox could not be loaded." onRetry={() => void inbox.refetch()} />
            : !items.length ? <CrmDataState state={inbox.hasNextPage ? "pending" : filtered ? "no-match" : "empty"} message={inbox.hasNextPage ? "No matches in recent mail. Load more to look further back." : filtered ? "No messages match these filters." : "No messages in this mailbox."} />
            : (
              <ul className="divide-y" aria-label="Sales inbox messages">
                {items.map(item => (
                  <li key={item.id}>
                    <button type="button" aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}
                      className={cn("w-full min-w-0 border-l-2 border-transparent px-3 py-3 text-left hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", selected === item.id && "border-primary bg-primary/5")}>
                      <span className="flex justify-between gap-2">
                        <span className={cn("min-w-0 truncate text-sm", item.unread && "font-semibold")}>
                          {item.unread && <span className="mr-1.5 inline-block size-2 rounded-full bg-primary"><span className="sr-only">Unread </span></span>}
                          {item.fromName || item.from || "Unknown sender"}
                          {drafts[item.id]?.body.trim() && <span className="ml-1.5 text-xs text-primary">Draft</span>}
                        </span>
                        {item.receivedAt && <time dateTime={item.receivedAt} title={formatBusinessDateTime(item.receivedAt)} className="shrink-0 text-xs text-muted-foreground">{formatAge(item.receivedAt)} ago</time>}
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">{item.subject || "(No subject)"}</span>
                      <MessageType delivery={item.delivery} kind={item.kind} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {inbox.hasNextPage && <div className="border-t p-2"><Button variant="outline" className="min-h-11 w-full" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchingNextPage ? "Loading…" : inbox.isFetchNextPageError ? "Retry" : "Load more"}</Button></div>}
        </div>}
        reader={selected ? (
          message.isPending ? <div className="p-4"><CrmDataState state="loading" message="Opening message…" /></div>
            : message.isError || !message.data ? <div className="p-4"><Button variant="ghost" className={cn("min-h-11", backOnly)} onClick={() => setSelected("")}><ArrowLeft className="size-4" aria-hidden="true" /> Back to messages</Button>
              <CrmDataState state="unavailable" message="This message could not be opened." onRetry={() => void message.refetch()} /></div>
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
        ) : <div className="flex flex-1 flex-col items-center justify-center gap-2 p-5 text-sm text-muted-foreground"><Mail className="size-6 text-primary" aria-hidden="true" />Select a message to read it.</div>} />
    </section>
  );
}
