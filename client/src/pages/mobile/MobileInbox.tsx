import { useState, useEffect, useRef } from "react";
import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { apiRequest } from "@/lib/queryClient";
import { Search, MessageSquare, Send, ChevronLeft, AlertTriangle, Mail } from "lucide-react";
import { formatAge } from "@shared/crm-format";
import { formatBusinessDateTime } from "@shared/business-time";
import { plainLabel } from "@/lib/plain-label";
import { Textarea } from "@/components/ui/textarea";
import { MobileHeader } from "./mobile-parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMessageDraft } from "@/hooks/use-message-draft";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import type { DraftContext } from "@/hooks/use-message-draft";
import { useAuth } from "@/hooks/use-auth";
import { Link, useLocation, useSearch } from "wouter";
import { buildInboxWorkspaceHref, inboxWorkspaceState, inboxChannels } from "@/lib/crm-destination-state";
import { protectedContextToken } from "@/lib/queryClient";
import { decodeInboxSourceItem, decodeInboxSourcePage, inboxRowOpenState, type InboxSourceItem, type InboxSourcePage } from "@/lib/inbox-source";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { plainPreview } from "@/lib/mail-format";
import { INBOX_FEED_REFRESH_MS, inboxFeedRefreshInterval, inboxForegroundRefresh, selectedFeedStamp } from "@/lib/inbox-refresh";
import SentEmail from "../dashboard/SentEmail";
import SalesInbox from "../dashboard/SalesInbox";

const timeAgo = (ts: string | null | undefined) => ts ? `${formatAge(ts).toLowerCase()} ago` : "";
const CHANNEL_LABEL: Record<string, string> = { all: "All channels", email: "Email", sms: "Text", ghl_chat: "GoHighLevel chat", site: "Website chat", voicemail: "Voicemail", call: "Call" };
const channelLabel = (channel: string) => CHANNEL_LABEL[channel] ?? plainLabel(channel);
const SOURCE_STATUS: Record<string, string> = { ok: "Up to date", incomplete: "Partly loaded", failed: "Did not respond", not_configured: "Not connected" };

function stripHtml(html: string): string {
  return plainPreview(html?.replace(/<[^>]*>/g, "") ?? "").trim();
}

const AVATAR_COLORS = [
  "bg-blue-500", "bg-purple-500", "bg-green-500", "bg-orange-500",
  "bg-pink-500", "bg-teal-500", "bg-indigo-500", "bg-red-500",
];
function avatarColor(name: string): string {
  let hash = 0;
  for (const c of name) hash = (hash * 31 + c.charCodeAt(0)) % AVATAR_COLORS.length;
  return AVATAR_COLORS[Math.abs(hash)];
}
function getInitials(name: string): string {
  return name.trim().split(" ").map((p) => p[0] || "").slice(0, 2).join("").toUpperCase();
}

type InboxItem = InboxSourceItem;

function ThreadView({ item, onBack }: { item: InboxItem; onBack: () => void }) {
  const outbound=useOutboundPauseObservation();
  const [reply, setReply] = useState("");
  const draftChannel = item.channel as DraftContext["channel"];
  const draft = useMessageDraft(
    { contextType: "inbox", contextId: item.id, channel: draftChannel },
    !!item.contactId && item.channel !== "voicemail",
    loaded => setReply(loaded.body),
  );

  const { data: fullItem, isLoading, isError, refetch } = useQuery<InboxItem>({
    queryKey: ["/api/inbox/items", item.id],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/inbox/items/${encodeURIComponent(item.id)}`, undefined, undefined, signal);
      return decodeInboxSourceItem(await res.json(), item.id);
    },
    staleTime: 30000,
  });

  const body = typeof fullItem?.body==="string" ? stripHtml(fullItem.body) : null;
  const siteId=fullItem?.channel==="site" ? /^live_chat:local::session:([1-9]\d*)$/.exec(fullItem.id)?.[1] : undefined;
  const siteMessages=useQuery<{messages:Array<{id:number;content:string;senderType:string;createdAt:string}>}>({
    queryKey:["/api/live-chat/sessions",siteId,"messages"],
    enabled:!!siteId,
    queryFn:async({signal})=>{
      const response=await apiRequest("GET",`/api/live-chat/sessions/${siteId}/messages`,undefined,undefined,signal);
      const value=await response.json();
      if(!Array.isArray(value.messages) || value.messages.some((message:any)=>!Number.isSafeInteger(message.id)||typeof message.content!=="string"))
        throw new Error("The chat could not be read.");
      return value;
    },
    // A live site conversation changes while it is open; foreground-only, same cadence as the feed.
    refetchInterval:INBOX_FEED_REFRESH_MS,
    refetchOnWindowFocus:true,
    refetchIntervalInBackground:false,
  });
  const name = item.contactName || item.companyName || "Unknown sender";
  const color = avatarColor(name);
  const initials = getInitials(name);

  return (
    <div className="flex flex-col h-full">
      <MobileHeader title={name} back="Inbox" onBack={onBack}>
        <p className="line-clamp-2 text-sm text-muted-foreground">{item.subject || "No subject"}</p>
      </MobileHeader>

      <div className="flex-1 overflow-y-auto px-4 py-4">
        {siteId && <section aria-label="Website chat" className="space-y-3 mb-4">
          {siteMessages.isLoading ? <p role="status">Loading the chat…</p>
            : siteMessages.isError ? <p role="alert">The chat could not be loaded. <Button variant="outline" onClick={()=>void siteMessages.refetch()}>Try again</Button></p>
            : siteMessages.data?.messages.length===0 ? <p>No messages in this chat yet.</p>
            : siteMessages.data?.messages.map(message=><article key={message.id} className="rounded-xl border p-3 whitespace-pre-wrap">
              <p className="text-xs text-muted-foreground">{plainLabel(message.senderType)}, {formatBusinessDateTime(message.createdAt)}</p>
              <p className="text-sm">{message.content}</p>
            </article>)}
        </section>}
        {isLoading ? (
          <div className="space-y-3" role="status" aria-label="Loading message">
            <div className="h-24 animate-pulse rounded-2xl bg-muted" />
            <div className="h-14 animate-pulse rounded-2xl bg-muted" />
          </div>
        ) : isError ? (
          <div className="rounded-xl border p-4 text-sm" role="alert">
            <AlertTriangle className="mb-2 h-5 w-5 text-destructive" />
            <p>This message could not be loaded.</p>
            <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Try again</Button>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-800 rounded-2xl p-4 border border-gray-100 dark:border-gray-700">
            <div className="flex items-center gap-2 mb-3">
              <div className={`w-8 h-8 rounded-full ${color} flex items-center justify-center shrink-0`}>
                <span className="text-white text-xs font-semibold">{initials}</span>
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-gray-900 dark:text-white">{name}</div>
                <div className="text-xs text-gray-400">{timeAgo(item.receivedAt || item.createdAt)}</div>
              </div>
            </div>
            <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">
              {body===null ? "The full message was not saved, so only the preview in the list is available." :
                body || "This message is empty."}
            </p>
          </div>
        )}
      </div>

      {item.contactId && (
        <div
          className="border-t bg-background px-4 py-3"
        >
          <Textarea
            aria-label="Draft a reply"
            data-testid="input-inbox-reply"
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder="Draft a reply"
            rows={3}
          />
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button variant="outline" disabled={!reply.trim() || !draft.ready || draft.loading || draft.save.isPending}
              onClick={() => draft.save.mutate({ subject: item.subject || "Re: Your inquiry", body: reply })}>
              {draft.save.isPending ? "Saving…" : "Save draft"}
            </Button>
            <Button disabled aria-disabled="true" data-crm-paused="true" data-testid="button-send-reply"
               title={outbound.reason}><Send className="mr-1 h-4 w-4" />Send paused</Button>
          </div>
        </div>
      )}
      {item.channel !== "voicemail" && <div className="px-4 pb-2 text-xs text-muted-foreground" role="status" data-crm-paused="true">
         {outbound.reason} {draft.error ? `Draft issue: ${draft.error}` : draft.savedAt ? `Draft saved ${timeAgo(draft.savedAt)}` : "Your draft is kept only when you save it."}
        {draft.error && <button type="button" disabled={draft.loading || draft.save.isPending}
          className="ml-2 min-h-11 underline" onClick={() => draft.ready
            ? draft.retrySave({ subject: item.subject || "Re: Your inquiry", body: reply })
            : draft.reopen()}>
          {draft.ready ? "Retry draft save" : "Open the saved draft again"}
        </button>}
      </div>}
    </div>
  );
}

export default function MobileInbox() {
  const { user } = useAuth();
  const search = useSearch();
  const canViewSent = user?.role === "admin" || user?.role === "manager";
  const view = new URLSearchParams(search).get("view");
  const sales = user?.role === "admin" && view === "sales";
  if (sales || (canViewSent && view === "sent")) {
    return <>
      <Link href="/mobile/inbox" className="flex min-h-16 items-center gap-1 px-4 pr-20 text-sm font-medium text-primary" style={{ paddingTop: "env(safe-area-inset-top)" }}>
        <ChevronLeft className="size-4" aria-hidden="true" /> Inbox
      </Link>
      {sales ? <SalesInbox /> : <SentEmail />}
    </>;
  }
  return <MobileContactInbox />;
}

function MobileContactInbox() {
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const locationSearch = useSearch();
  const workspace = inboxWorkspaceState(locationSearch);
  const { search, filter, channel } = workspace;
  const changeWorkspace = (patch: Parameters<typeof buildInboxWorkspaceHref>[1], replace = false) =>
    navigate(buildInboxWorkspaceHref(window.location.href, patch), { replace });
  useEffect(() => {
    if (new URLSearchParams(locationSearch).has("tab") && workspace.issues.length === 0) {
      navigate(buildInboxWorkspaceHref(window.location.href, workspace), { replace: true });
    }
  }, [locationSearch, navigate]);
  const { data, isLoading, isError, refetch, hasNextPage, fetchNextPage, isFetchingNextPage, isFetchNextPageError } =
    useCrmInfiniteQuery<InboxSourcePage, Error, InfiniteData<InboxSourcePage>, QueryKey, string | null>({
    queryKey: ["/api/inbox/items", { channel, filter, limit: 30 }],
    initialPageParam: null,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ channel, filter, limit: "30" });
      if (pageParam) params.set("cursor", pageParam);
      const res = await apiRequest("GET", `/api/inbox/items?${params.toString()}`, undefined, undefined, signal);
      return decodeInboxSourcePage(await res.json());
    },
    getNextPageParam: lastPage => lastPage.nextCursor || undefined,
    staleTime: 1000 * 30,
    // Foreground-only refresh, bounded by page count (see lib/inbox-refresh.ts); staleTime alone never polls.
    refetchInterval: query => inboxFeedRefreshInterval(query.state.data?.pages.length),
    ...inboxForegroundRefresh,
  });

  const selected = useQuery({
    queryKey: ["/api/inbox/items", workspace.thread],
    enabled: !!workspace.thread && workspace.issues.length === 0,
    staleTime: 30000,
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", `/api/inbox/items/${encodeURIComponent(workspace.thread)}`, undefined, undefined, signal);
      return decodeInboxSourceItem(await response.json(), workspace.thread);
    },
  });
  const pages = data?.pages ?? [];
  const items = pages.flatMap(page => page.items);
  const lastPage = pages.at(-1);
  const degraded = pages.some(page => !page.complete || page.sourceStatus?.some(source => source.status === "failed"));
  const unreadCount = items.filter((i) => i.isRead === false).length;
  // Refetch the open conversation once when the feed's view of its contact changes (new reply, read state), not on a timer.
  // The conversation view keeps its own draft state, so a refetch never discards typing.
  const feedStamp = selectedFeedStamp(items, selected.data?.contactId);
  const lastFeedStamp = useRef<string | null>(null);
  useEffect(() => {
    if (!workspace.thread || !selected.data) { lastFeedStamp.current = null; return; }
    if (lastFeedStamp.current !== null && lastFeedStamp.current !== feedStamp) void selected.refetch();
    lastFeedStamp.current = feedStamp;
  }, [feedStamp, workspace.thread, selected.data?.id]);
  const filtered = items.filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.contactName?.toLowerCase().includes(q) ||
      item.subject?.toLowerCase().includes(q) ||
      item.preview?.toLowerCase().includes(q)
      || item.companyName?.toLowerCase().includes(q)
    );
  });

  if (workspace.thread && workspace.issues.length === 0) {
    const back = () => changeWorkspace({ thread: "" });
    if (selected.isError) return <div className="p-4 space-y-3">
      <Button variant="outline" onClick={back}>Back to inbox</Button>
      <CrmDataState state="unavailable"
        message="This message may have been removed, or you may not have access to it."
        onRetry={() => void selected.refetch()} />
    </div>;
    if (!selected.data) return <div className="p-4 space-y-3">
      <Button variant="outline" onClick={back}>Back to inbox</Button>
      <CrmDataState state="loading" message="Loading message" />
    </div>;
    return <ThreadView key={`${user?.id}:${protectedContextToken()}:${selected.data.id}:${selected.data.channel}`}
      item={selected.data} onBack={back} />;
  }

  return (
    <div className="flex flex-col h-full">
      <MobileHeader title="Inbox" action={unreadCount > 0 ? <span className="text-sm text-muted-foreground">{unreadCount}{hasNextPage ? "+" : ""} unread</span> : undefined}>
        <div className="mt-2 flex gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input data-testid="input-search-inbox" type="search" value={search} onChange={(e) => changeWorkspace({ search: e.target.value, thread: "" }, true)}
              placeholder="Search" aria-label="Search the messages loaded so far" className="pl-9" />
          </div>
          <select aria-label="Message channel" value={channel} onChange={event => changeWorkspace({ channel: event.target.value as typeof channel, thread: "" })}
            className="min-h-11 w-36 rounded-md border bg-background px-2 text-base">
            {inboxChannels.map(value => <option key={value} value={value}>{channelLabel(value)}</option>)}
          </select>
        </div>
        <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Inbox filters">
          {(["all", "unread", "needs_reply"] as const).map(value => <button key={value} type="button"
            aria-pressed={filter === value} onClick={() => changeWorkspace({ filter: value, thread: "" })}
            className={`min-h-11 rounded-md text-sm font-medium ${filter === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>
            {value === "all" ? "All" : value === "unread" ? "Unread" : "Needs reply"}
          </button>)}
        </div>
        {(user?.role === "admin" || user?.role === "manager") && <div className="flex gap-5">
          {user.role === "admin" && <Link href="/mobile/inbox?view=sales" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"><Mail className="size-4" aria-hidden="true" /> Sales inbox</Link>}
          <Link href="/mobile/inbox?view=sent" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary"><Send className="size-4" aria-hidden="true" /> Sent emails</Link>
        </div>}
        {workspace.issues.map((issue, index) => <p key={index} role="status" className="mt-2 text-sm">{issue.reason}</p>)}
        {degraded && <details className="text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center" role="status">Some messages could not be loaded</summary>
          <ul>{lastPage?.sourceStatus.map(source => <li key={source.source}>{plainLabel(source.source)}: {source.truncated && source.status === "ok" ? "Partly loaded" : SOURCE_STATUS[source.status] ?? source.status}</li>)}</ul>
          <Button variant="outline" className="mt-2" onClick={() => void refetch()}>Try again</Button>
        </details>}
      </MobileHeader>

      <div className="flex-1 overflow-y-auto">
        {isLoading ? (
          <div className="space-y-3 p-4" role="status" aria-label="Loading inbox">
            {[1, 2, 3].map(index => <div key={index} className="h-20 animate-pulse rounded-xl bg-muted" />)}
          </div>
        ) : isError ? (
          <div className="mx-4 my-8 rounded-xl border p-4 text-center" role="alert">
            <AlertTriangle className="mx-auto mb-2 h-6 w-6 text-destructive" />
            <p className="text-sm">Your inbox could not be loaded.</p>
            <Button variant="outline" className="mt-3" onClick={() => void refetch()}>Try again</Button>
          </div>
        ) : degraded && filtered.length === 0 ? (
          <div className="py-12 px-4 text-center text-sm text-muted-foreground">Some messages could not be loaded, so there may be more.</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 px-4">
            <MessageSquare className="w-12 h-12 mx-auto mb-3 text-gray-300 dark:text-gray-600" />
            <p className="text-gray-500 dark:text-gray-400 text-sm">
               {search ? hasNextPage ? "No loaded messages match. Load more to search older ones." : "No loaded messages match your search." : filter === "unread" ? "No unread messages." : filter === "needs_reply" ? "Nothing is waiting for a reply." : "Your inbox is empty."}
            </p>
          </div>
        ) : (
          <div className="bg-white dark:bg-gray-800 divide-y divide-gray-100 dark:divide-gray-700">
            {filtered.map((item) => {
              const name = item.contactName || item.companyName || "Unknown sender";
              const color = avatarColor(name);
              const initials = getInitials(name);
              const openState = inboxRowOpenState(item);
              return (
                <button
                  type="button"
                  key={item.id}
                  data-testid={`inbox-item-${item.id}`}
                  data-open-state={openState.openable ? "openable" : "unmapped"}
                  aria-disabled={!openState.openable}
                  aria-describedby={openState.openable ? undefined : `inbox-unmapped-${item.id}`}
                  onClick={openState.openable ? () => changeWorkspace({ thread: item.id }) : undefined}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left active:bg-gray-50 dark:active:bg-gray-700 ${
                    !item.isRead ? "bg-blue-50/50 dark:bg-blue-900/10" : ""
                  } ${openState.openable ? "" : "cursor-not-allowed opacity-80"}`}
                >
                  <div className={`w-9 h-9 rounded-full ${color} flex items-center justify-center shrink-0 mt-0.5`}>
                    <span className="text-white text-xs font-semibold">{initials}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm truncate ${!item.isRead
                        ? "font-semibold text-gray-900 dark:text-white"
                        : "font-medium text-gray-700 dark:text-gray-300"}`}>
                        {name}
                      </span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {timeAgo(item.receivedAt || item.updatedAt || item.createdAt)}
                      </span>
                    </div>
                    <div className={`text-xs truncate mt-0.5 ${!item.isRead
                      ? "text-gray-800 dark:text-gray-200" : "text-gray-500 dark:text-gray-400"}`}>
                      {item.subject || "No subject"}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                      {item.channel && <span className="shrink-0">{channelLabel(item.channel)}</span>}
                      {item.companyName && <span className="truncate">{item.companyName}</span>}
                    </div>
                    {!openState.openable && (
                      <div id={`inbox-unmapped-${item.id}`} data-testid={`inbox-unmapped-${item.id}`}
                        className="mt-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                        Not linked to a contact, so it cannot be opened here
                      </div>
                    )}
                    {item.preview && (
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        {stripHtml(item.preview).slice(0, 80)}
                      </div>
                    )}
                  </div>
                  {!item.isRead && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary"><span className="sr-only">Unread</span></span>}
                </button>
              );
            })}
          </div>
        )}
        {(hasNextPage || isFetchNextPageError) && <div className="p-4">
          {isFetchNextPageError && <p className="mb-2 text-xs text-destructive" role="alert">More messages could not be loaded.</p>}
          <Button className="w-full" variant="outline" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
            {isFetchingNextPage ? "Loading…" : isFetchNextPageError ? "Try again" : "Load more"}
          </Button>
        </div>}
        {!isLoading && filtered.length > 0 && <p className="px-4 pb-4 text-center text-xs text-muted-foreground">
          {filtered.length} {filtered.length === 1 ? "message" : "messages"} loaded
        </p>}
      </div>
    </div>
  );
}
