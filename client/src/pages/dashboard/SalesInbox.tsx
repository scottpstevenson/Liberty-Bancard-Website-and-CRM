import { Link as DashboardLink } from "wouter";
import {NativeMailboxWorkFilters,useNativeMailboxWorkFilters} from '@/components/communications/NativeMailboxWorkFilters';
import { DeliveryEvidence, reportLabel, type Evidence } from "./DeliveryEvidence";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { PageTitle } from "@/components/ui/page-header";
import { useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowUpRight, CircleAlert, Forward, Inbox, Maximize2, Mail, RefreshCw, Reply, Search, Send, UserRound } from "lucide-react";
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
const fullDate = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "numeric",
  timeZone: "America/New_York", timeZoneName: "short",
});
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "America/New_York" });
const messageIdPattern = /^(?:j:[A-Za-z0-9_-]{1,512}:)?\d{1,20}:[1-9]\d{0,9}$/;
const pollStates = {
  current: "Reply tracking current", stale: "Reply tracking needs attention",
  catching_up: "Checking for replies", error: "Reply tracking interrupted", disconnected: "Mailbox disconnected",
} as const;

const categories = {
  inbox: "Inbox", prospect: "Prospect replies", bounce: "Bounces", auto_reply: "Auto-replies",
  warmup: "Warm-up", other: "Other mail", all: "All mail",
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
                {m.receivedAt && <time className="text-xs text-muted-foreground">{fullDate.format(new Date(m.receivedAt))}</time>}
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

function MessageReader({ message, back, draft, setDraft }: {
  message: Message; back: () => void; draft: Draft | null; setDraft: Dispatch<SetStateAction<Draft | null>>;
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
      <div className="flex flex-wrap items-center gap-2"><MessageType delivery={message.delivery} kind={message.kind} />
        {message.receivedAt && <time dateTime={message.receivedAt} className="text-xs text-muted-foreground">{fullDate.format(new Date(message.receivedAt))}</time>}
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
  const work=useNativeMailboxWorkFilters('sales');
  const [search, setSearch] = useUrlParam("salesSearch", "", raw => raw.length <= 160 ? raw : undefined, { history: "replace" });
  const [draftSearch, setDraftSearch] = useState(search);
  const [selected, setSelected] = useUrlParam("salesMessage", "", raw => messageIdPattern.test(raw) ? raw : undefined);
  const [folder, setFolder] = useUrlParam<"inbox" | "junk">("salesFolder", "inbox", raw => raw === "junk" || raw === "inbox" ? raw : undefined);
  const [category,setCategory] = useUrlParam<Category>("salesCategory","inbox",raw=>Object.hasOwn(categories,raw)?raw as Category:undefined);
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
    setCategory(value==="junk" ? "all" : "inbox");
  };

  useEffect(() => setDraftSearch(search), [search]);

  const inbox = useCrmInfiniteQuery<Page>({
    queryKey: [inboxKey, "list", search, folder, category,work.value],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ search, folder, category,...work.params });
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

  return (
    <section className="mx-auto max-w-[100rem] px-4 py-6 md:px-6 md:py-8" aria-labelledby="sales-inbox-heading">
      <header className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Inbox className="size-5" aria-hidden="true" /></span>
          <div>
            <PageTitle id="sales-inbox-heading" className="text-2xl font-semibold tracking-tight">Sales inbox</PageTitle>
            {pages[0]?.account && <p className="break-words text-sm text-muted-foreground">{pages[0].account}</p>}
            <p role="status" className="mt-1 text-xs text-muted-foreground">
              {tracking.data ? pollStates[tracking.data.state] : tracking.isError ? "Reply tracking status unavailable" : "Checking reply tracking…"}
              {tracking.data?.lastSuccessAt && <> · {fullDate.format(new Date(tracking.data.lastSuccessAt))}</>}
            </p>
          </div>
        </div>
        <Button size="sm" variant="outline" disabled={inbox.isFetching} onClick={() => void inbox.refetch()}>
          <RefreshCw className="size-4" aria-hidden="true" /> Refresh
        </Button>
      </header>
      <NativeMailboxWorkFilters value={work.value} onChange={value=>{setSelected("");work.set(value);}}/>
      <div role="group" aria-label="Message categories" className={cn("mb-4 flex flex-wrap gap-1 rounded-xl border bg-card p-1.5", selected && "hidden md:flex")}>
        {(Object.keys(categories) as Category[]).map(key => <Button key={key} size="sm" variant={category===key?"default":"ghost"}
          aria-pressed={category===key} className="min-h-10" onClick={()=>{setSelected("");setCategory(key);}}>
          {key==="inbox" && folder==="junk" ? "Unsorted & replies" : categories[key]}
        </Button>)}
      </div>
      <div className="min-h-[27rem] overflow-hidden rounded-xl border bg-card shadow-sm md:grid md:grid-cols-[minmax(18rem,30%)_minmax(0,1fr)]">
        <div className={cn("min-w-0 md:block md:border-r", selected && "hidden")} aria-label="Sales messages">
          <div className="flex gap-1 border-b bg-muted/40 p-2" aria-label="Sales mailbox folders" role="group">
            {(["inbox", "junk"] as const).map(value => <Button key={value} variant={folder === value ? "default" : "ghost"}
              size="sm" className="min-h-11 flex-1" aria-pressed={folder === value} onClick={() => chooseFolder(value)}>
              {value === "inbox" ? "Main mailbox" : "Junk"}
            </Button>)}
          </div>
          <form role="search" aria-label="Search Sales inbox" className="flex gap-2 border-b p-3" onSubmit={event => { event.preventDefault(); setSelected(""); setSearch(draftSearch.trim()); }}>
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <Input aria-label="Search by sender or subject" type="search" value={draftSearch} maxLength={160}
                onChange={event => { setDraftSearch(event.target.value); if (!event.target.value) setSearch(""); }}
                placeholder="Sender or subject" className="min-h-11 pl-9" />
            </div>
            <Button variant="outline" size="sm" className="min-h-11" type="submit">Search</Button>
          </form>
          {inbox.isPending ? <CrmDataState state="loading" message="Loading Sales messages…" />
            : inbox.isError && !pages.length ? <CrmDataState state="unavailable" message="The Sales inbox could not be loaded." onRetry={() => void inbox.refetch()} />
            : !items.length ? <CrmDataState state="empty" message={inbox.hasNextPage ? "No matches in recent mail. Load more to check older messages." : "No matching messages in this folder."} />
            : (
              <ul className="divide-y" aria-label="Sales inbox messages">
                {items.map(item => (
                  <li key={item.id}>
                    <button type="button" aria-current={selected === item.id ? "true" : undefined} onClick={() => setSelected(item.id)}
                      className={cn("w-full min-w-0 border-l-2 border-transparent px-3 py-3 text-left hover:bg-muted/50", selected === item.id && "border-primary bg-primary/5")}>
                      <span className="flex justify-between gap-2">
                        <span className={cn("min-w-0 truncate text-sm", item.unread && "font-semibold")}>
                          {item.unread && <span className="mr-1.5 inline-block size-2 rounded-full bg-primary"><span className="sr-only">Unread </span></span>}
                          {item.fromName || item.from || "Unknown sender"}
                          {drafts[item.id]?.body.trim() && <span className="ml-1.5 text-xs text-primary">Draft</span>}
                        </span>
                        {item.receivedAt && <time dateTime={item.receivedAt} className="shrink-0 text-xs text-muted-foreground">{shortDate.format(new Date(item.receivedAt))}</time>}
                      </span>
                      <span className="mt-0.5 block truncate text-sm text-muted-foreground">{item.subject || "(No subject)"}</span>
                      <MessageType delivery={item.delivery} kind={item.kind} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          {inbox.hasNextPage && <div className="border-t p-3"><Button size="sm" variant="outline" disabled={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>{inbox.isFetchingNextPage ? "Loading…" : inbox.isFetchNextPageError ? "Retry" : "Load more"}</Button></div>}
        </div>
        {selected ? (
          message.isPending ? <CrmDataState state="loading" message="Opening message…" />
            : message.isError || !message.data ? <div className="p-4"><Button variant="ghost" className="md:hidden" onClick={() => setSelected("")}><ArrowLeft className="size-4" aria-hidden="true" /> Sales inbox</Button>
              <CrmDataState state="unavailable" message="This message could not be opened." onRetry={() => void message.refetch()} /></div>
            : <MessageReader key={message.data.id} message={message.data} back={() => setSelected("")}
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
        ) : <div className="hidden min-h-[27rem] place-content-center justify-items-center gap-2 p-5 text-sm text-muted-foreground md:grid"><Mail className="size-6 text-primary" aria-hidden="true" />Select a message to read it.</div>}
      </div>
    </section>
  );
}
