import { Link as DashboardLink } from "wouter";
import {StoredInboxScope} from '@/components/communications/StoredInboxScope';
/**
 * CommsHub — one Inbox for every inbound channel.
 *
 * CRM inbox layout: message list, open message, and the linked record beside it. Phones and tablets show one pane at a
 * time with a Back button; the linked record opens from the message header there.
 */
import { useState, useEffect, useRef } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Mail, MessageSquare, Phone, Voicemail, Globe, RefreshCw, Loader2, AlertTriangle, Search, Send, ArrowLeft, CheckCircle2, Link2, Volume2, User, Inbox, Info } from "lucide-react";
import { apiRequest, protectedContextToken } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { INBOX_FEED_REFRESH_MS, inboxForegroundRefresh, selectedFeedStamp } from "@/lib/inbox-refresh";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { format, formatDistanceToNow } from "date-fns";
import { useMessageDraft } from "@/hooks/use-message-draft";
import { PageTitle } from "@/components/ui/page-header";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { decodeInboxSourceItem, decodeInboxSourcePage, inboxRowOpenState } from "@/lib/inbox-source";
import { buildInboxWorkspaceHref, inboxWorkspaceState } from "@/lib/crm-destination-state";
import { InternalConversationWork } from "@/components/communications/InternalConversationWork";
import { ConversationFilterBar, useConversationSourceFilters } from "@/components/communications/ConversationSourceFilters";
import { InboxRecordPanel, UnknownSenderPanel } from "@/components/communications/InboxRecordPanel";
import { MailboxReadStatus, type MailboxStatus } from "@/components/communications/MailboxReadStatus";
import { backOnly, InboxPanes, RecordSheet } from "@/components/communications/InboxPanes";
import { conversationFilterParams, encodeConversationFilter, type ConversationFilter } from "@/lib/conversation-source-filter";
import { inboxSourceLabel, inboxSourceLabels } from "@/lib/inbox-source-labels";
import { readSource } from "@/lib/communication-queue";
import { formatAge, formatBusinessDateTime, formatPhone, plural } from "@shared/crm-format";
import { UnifiedConversationQueue } from "@/components/communications/UnifiedConversationQueue";
import SentEmail from "./SentEmail";
import SalesInbox from "./SalesInbox";
import ScottGmail from "./ScottGmail";
import { SCOTT_GMAIL_ADDRESS } from "@shared/scott-gmail";

// ─── Types ─────────────────────────────────────────────────────────────────────

type ChannelType = "all" | "email" | "sms" | "ghl_chat" | "voicemail" | "site";
type SmartFilter = "all" | "unread" | "needs_reply";

interface InboxItem {
  id: string;
  contactId: number | null;
  contactName: string;
  companyName: string;
  channel: "email" | "sms" | "ghl_chat" | "voicemail" | "site";
  direction: "inbound";
  body: string;
  subject?: string;
  preview?: string;
  receivedAt: string;
  intentLabel: string | null;
  confidence: number | null;
  isRead: boolean | null;
  detailAccess?: "authorized_read" | "unlinked_email_read" | "unlinked_chat_read" | "unlinked_message_read" | "unmapped_contact";
  senderName?: string | null;
  senderAddress?: string | null;
  version?: number | null;
  hasRecording?: boolean;
  durationSeconds?: number | null;
  assignedTo?: string | null;
  aiIntent?: string | null;
  phone?: string;
  ghlConversationId?: string;
  voicemailDuration?: number | null;
  voicemailUrl?: string | null;
  transcript?: string | null;
  liveChatSessionId?: string | null;
  liveChatStatus?: string | null;
  pageUrl?: string | null;
}

interface ThreadEvent {
  id: string;
  direction: "inbound" | "outbound";
  channel: string;
  provider: string | null;
  body: string | null;
  subject: string | null;
  status: string;
  intent?: string | null;
  confidence?: number | null;
  createdAt: string;
  metadata?: Record<string, any> | null;
}

// ─── Channel metadata ───────────────────────────────────────────────────────

const CHANNEL_META: Record<string, { label: string; icon: React.ReactNode; color: string; pillColor: string }> = {
  email: {
    label: "Email",
    icon: <Mail className="w-3.5 h-3.5" />,
    color: "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-400",
    pillColor: "bg-blue-500",
  },
  sms: {
    label: "SMS",
    icon: <Phone className="w-3.5 h-3.5" />,
    color: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
    pillColor: "bg-green-500",
  },
  ghl_chat: {
    label: "Web chat",
    icon: <MessageSquare className="w-3.5 h-3.5" />,
    color: "bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-400",
    pillColor: "bg-purple-500",
  },
  voicemail: {
    label: "Voicemail",
    icon: <Voicemail className="w-3.5 h-3.5" />,
    color: "bg-orange-100 text-orange-800 dark:bg-orange-900/30 dark:text-orange-400",
    pillColor: "bg-orange-500",
  },
  site: {
    label: "Website chat",
    icon: <Globe className="w-3.5 h-3.5" />,
    color: "bg-teal-100 text-teal-800 dark:bg-teal-900/30 dark:text-teal-400",
    pillColor: "bg-teal-500",
  },
};

const INTENT_META: Record<string, { label: string; color: string }> = {
  interested: { label: "Interested", color: "bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200" },
  meeting_intent: { label: "Meeting", color: "bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200" },
  pricing_question: { label: "Pricing", color: "bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200" },
  call_me: { label: "Call requested", color: "bg-purple-100 text-purple-800 dark:bg-purple-900 dark:text-purple-200" },
  not_interested: { label: "Not interested", color: "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300" },
  stop: { label: "Opt-out", color: "bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200" },
  angry: { label: "Escalated tone", color: "bg-red-200 text-red-900 dark:bg-red-950 dark:text-red-100" },
  send_info: { label: "Information requested", color: "bg-cyan-100 text-cyan-800 dark:bg-cyan-900 dark:text-cyan-200" },
  booked: { label: "Booked", color: "bg-emerald-100 text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200" },
  unclear: { label: "Unclear", color: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400" },
};

// ─── Helpers ────────────────────────────────────────────────────────────────

function formatTime(dateStr: string): string {
  return dateStr && Number.isFinite(Date.parse(dateStr)) ? `${formatAge(dateStr)} ago` : "Time not recorded";
}

function formatDuration(seconds: number | null | undefined): string {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

const isUnlinked = (item: Pick<InboxItem, "detailAccess">) => item.detailAccess?.startsWith("unlinked_") === true;

// ─── Item Card ──────────────────────────────────────────────────────────────

function ItemCard({ item, selected, onClick }: { item: InboxItem; selected: boolean; onClick: () => void }) {
  const meta = CHANNEL_META[item.channel] || CHANNEL_META.email;
  const intentMeta = item.intentLabel ? INTENT_META[item.intentLabel] : null;
  const openState = inboxRowOpenState(item);

  return (
    <button
      className={cn(
        "w-full text-left px-4 py-3 border-b border-border/60 hover:bg-muted/60 transition-colors",
        selected && "bg-primary/10 shadow-[inset_3px_0_0_hsl(var(--primary))] hover:bg-primary/10",
        !item.isRead && "bg-primary/[0.03]",
        !openState.openable && "cursor-not-allowed opacity-80 hover:bg-transparent"
      )}
      onClick={openState.openable ? onClick : undefined}
      aria-disabled={!openState.openable}
      aria-describedby={openState.openable ? undefined : `inbox-unmapped-${item.id}`}
      data-open-state={openState.openable ? "openable" : "unmapped"}
      data-testid={`inbox-item-${item.id}`}
    >
      <div className="flex items-start gap-2.5">
        {/* Unread dot */}
        <div className="mt-1.5 shrink-0">
          {!item.isRead ? (
            <span className="flex h-2 w-2 rounded-full bg-primary" />
          ) : (
            <span className="flex h-2 w-2" />
          )}
        </div>

        <div className="flex-1 min-w-0">
          {/* Header row */}
          <div className="flex items-center justify-between gap-1 mb-0.5">
            <span className={cn("text-sm font-medium truncate", !item.isRead && "font-semibold")}>
              {item.contactName}
            </span>
            <time className="text-xs text-muted-foreground shrink-0 ml-1" dateTime={item.receivedAt} title={formatBusinessDateTime(item.receivedAt)}>{formatTime(item.receivedAt)}</time>
          </div>

          {/* Channel badge + company */}
          <div className="flex items-center gap-1.5 mb-1">
            <Badge className={cn("text-xs px-1.5 py-0 gap-0.5 font-normal", meta.color)}>
              {meta.icon}
              {meta.label}
            </Badge>
            {item.companyName && (
              <span className="text-xs text-muted-foreground truncate">{item.companyName}</span>
            )}
            {isUnlinked(item) && (
              <span className="text-xs text-muted-foreground">No CRM contact</span>
            )}
          </div>

          {!openState.openable && (
            <p id={`inbox-unmapped-${item.id}`} className="mb-1 text-xs font-medium text-amber-700 dark:text-amber-400"
              data-testid={`inbox-unmapped-${item.id}`}>
              Not linked to a contact. Cannot be opened here.
            </p>
          )}
          {/* Preview text */}
          {item.channel === "voicemail" ? (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Volume2 className="w-3 h-3 shrink-0" />
              <span className="truncate">
                Voicemail{item.durationSeconds ? ` · ${formatDuration(item.durationSeconds)}` : ""}
                {item.body ? ` · ${item.body.slice(0, 80)}` : ""}
              </span>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground truncate">
              {item.subject ? <><span className="text-foreground">{item.subject}</span> · </> : null}{item.preview || item.body}
            </p>
          )}

          {/* AI intent badge */}
          {intentMeta && (
            <div className="mt-1">
              <Badge className={cn("text-xs px-1.5 py-0 font-normal", intentMeta.color)}>
                {intentMeta.label}
              </Badge>
            </div>
          )}

          {/* Assigned to chip */}
          {item.assignedTo && (
            <div className="flex items-center gap-0.5 mt-0.5 text-xs text-muted-foreground">
              <User className="w-2.5 h-2.5" />
              {item.assignedTo}
            </div>
          )}
        </div>
      </div>
    </button>
  );
}

// ─── Thread Panel ───────────────────────────────────────────────────────────

function ThreadPanel({ item, onBack }: { item: InboxItem; onBack: () => void }) {
  const outbound=useOutboundPauseObservation();
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [replyText, setReplyText] = useState("");
  const [linkSearch, setLinkSearch] = useState("");
  const draftChannel = item.channel;
  const draft = useMessageDraft(
    { contextType: "inbox", contextId: item.id, channel: draftChannel },
    !!item.contactId && item.channel !== "voicemail",
    loaded => setReplyText(loaded.body),
  );
  const meta = CHANNEL_META[item.channel] || CHANNEL_META.email;

  // Fetch cross-channel thread (only when contactId available)
  const { data: threadData, isLoading: threadLoading, isError: threadError, refetch: retryThread } = useQuery<{
    contactId: number;
    timeline: ThreadEvent[];
    total: number;
  }>({
    queryKey: ["/api/inbox/contacts", item.contactId, "thread"],
      queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/inbox/contacts/${item.contactId}/thread`, undefined, undefined, signal);
      return res.json();
    },
    enabled: !!item.contactId,
    staleTime: 30000,
  });

  // For SMS threads, also fetch the GHL conversation
  const { data: smsThread, isLoading: smsLoading, isError: smsError, refetch: retrySms } = useQuery<{ messages: any[] }>({
    queryKey: ["/api/sms-inbox/thread", item.ghlConversationId],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/sms-inbox/thread/${item.ghlConversationId}`, undefined, undefined, signal);
      return res.json();
    },
    enabled: item.channel === "sms" && !!item.contactId && !!item.ghlConversationId,
    staleTime: 15000,
    refetchInterval: item.channel === "sms" ? 15000 : false,
  });

  // For live-chat, fetch messages
  const chatId = item.id.startsWith("chat-")
    ? parseInt(item.id.replace("chat-", ""), 10)
    : item.channel === "site"
      ? Number(item.id.match(/:(\d+)$/)?.[1]) || null
      : null;
  const { data: liveChatData, isLoading: liveChatLoading, isError: liveChatError, refetch: retryLiveChat } = useQuery<{ messages: any[]; chat: any }>({
    queryKey: ["/api/live-chat/sessions", chatId, "messages"],
    queryFn: async ({ signal }) => {
      const res = await apiRequest("GET", `/api/live-chat/sessions/${chatId}/messages`, undefined, undefined, signal);
      return res.json();
    },
    enabled: item.channel === "site" && !!chatId,
    staleTime: 10000,
    refetchInterval: item.channel === "site" ? 10000 : false,
  });

  const canLinkAnonymousChat = item.channel === "site" && !item.contactId && !!chatId && (user?.role === "admin" || user?.role === "manager");
  const contactSearch = useQuery<Array<{ id: number; firstName: string; lastName: string; email: string }>>({
    queryKey: ["/api/live-chat/contacts/search", linkSearch],
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", `/api/live-chat/contacts/search?q=${encodeURIComponent(linkSearch)}`, undefined, undefined, signal);
      const rows = await response.json();
      if (!Array.isArray(rows) || rows.some(row => !Number.isSafeInteger(row?.id) || row.id <= 0)) {
        throw new Error("Contact search returned an invalid result; no empty result is inferred.");
      }
      return rows;
    },
    enabled: canLinkAnonymousChat && linkSearch.trim().length >= 2,
  });
  const linkContactMutation = useMutation({
    onMutate: () => ({ context: protectedContextToken(), sourceId: item.id }),
    mutationFn: async (contactId: number) => {
      const response = await apiRequest("PATCH", `/api/live-chat/sessions/${chatId}`, { contactId });
      return response.json();
    },
    onSuccess: (_result, _contactId, submitted) => {
      if (submitted?.context !== protectedContextToken() ||
        submitted.sourceId !== inboxWorkspaceState(window.location.search).thread) return;
      toast({ title: "Chat linked to contact" });
      queryClient.invalidateQueries({ queryKey: ["/api/inbox/items"] });
      queryClient.invalidateQueries({ queryKey: ["/api/live-chat/sessions", chatId, "messages"] });
    },
    onError: (error: any, _contactId, submitted) => {
      if (submitted?.context === protectedContextToken() &&
        submitted.sourceId === inboxWorkspaceState(window.location.search).thread)
        toast({ title: "Could not link chat", description: error.message, variant: "destructive" });
    },
  });

  const canReply = !!item.contactId && item.channel !== "voicemail";

  return (
    <div className="flex h-full flex-col overflow-y-auto">
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-border shrink-0">
        <Button variant="ghost" className={cn("-ml-2 min-h-11 gap-1.5 px-2", backOnly)} onClick={onBack} aria-label="Back to messages" data-testid="button-inbox-back">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /><span className="hidden sm:inline">Messages</span>
        </Button>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm">{item.contactName}</span>
            <Badge className={cn("text-xs px-1.5 py-0 gap-0.5 font-normal", meta.color)}>
              {meta.icon}
              {meta.label}
            </Badge>
            {item.intentLabel && INTENT_META[item.intentLabel] && (
              <Badge className={cn("text-xs px-1.5 py-0 font-normal", INTENT_META[item.intentLabel].color)}>
                {INTENT_META[item.intentLabel].label}
              </Badge>
            )}
          </div>
          {item.phone && <p className="text-xs text-muted-foreground">{formatPhone(item.phone)}</p>}
          {item.companyName && <p className="text-xs text-muted-foreground">{item.companyName}</p>}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {(item.contactId || isUnlinked(item)) && <RecordSheet label={item.contactId ? "Record" : "Link sender"} title={item.contactName}><RecordAside item={item} /></RecordSheet>}
          {item.channel === "site" && item.liveChatStatus === "active" && (
            <Badge className="text-xs bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400">
              Active
            </Badge>
          )}
        </div>
      </div>

      {/* Voicemail card */}
      {item.channel === "voicemail" && (
        <div className="p-4 border-b border-border bg-orange-50/50 dark:bg-orange-950/20 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-orange-100 dark:bg-orange-900/30 flex items-center justify-center shrink-0">
              <Voicemail className="w-5 h-5 text-orange-600 dark:text-orange-400" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium">Voicemail from {item.contactName}</p>
              <p className="text-xs text-muted-foreground">
                {formatTime(item.receivedAt)}
                {item.durationSeconds ? ` · ${formatDuration(item.durationSeconds)}` : ""}
              </p>
            </div>
          </div>
          {item.body ? (
            <div className="mt-3 rounded-lg border border-border bg-background p-3">
              <p className="mb-1 text-xs font-medium text-muted-foreground">Transcript</p>
              <p className="text-sm leading-relaxed" data-testid="selected-source-message">{item.body}</p>
            </div>
          ) : <p className="mt-2 text-sm text-muted-foreground">No transcript was saved.</p>}
          {item.hasRecording && <p className="mt-2 text-xs text-muted-foreground">Listen to the recording in HighLevel.</p>}
        </div>
      )}

      {/* Thread / message history */}
      <ScrollArea className="min-h-[10rem] flex-1 p-4 [@container_(max-width:960px)]:min-h-0 [@container_(max-width:960px)]:flex-none">
        {/* SMS thread */}
        {item.channel === "sms" && (
          <>
            {item.body && !(smsThread?.messages || []).some((msg: any) => msg.body === item.body) && (
              <div className="mb-3 rounded-xl border bg-card p-3"><p className="mb-1 text-xs font-medium text-muted-foreground">Selected message · {formatBusinessDateTime(item.receivedAt)}</p>
                <p className="whitespace-pre-wrap break-words text-sm" data-testid="selected-source-message">{item.body}</p></div>
            )}
            {!item.contactId || !item.ghlConversationId ? null : smsLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : smsError ? (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2" role="alert"><p className="text-sm text-destructive">Earlier SMS messages could not be loaded.</p><Button variant="outline" className="min-h-11" onClick={() => void retrySms()}>Try again</Button></div>
            ) : (smsThread?.messages || []).length === 0 ? (
              item.body ? null : <p className="text-center text-sm text-muted-foreground py-6">No messages yet.</p>
            ) : (
              <div className="space-y-3">
                {(smsThread?.messages || []).map((msg: any) => {
                  const isOut = msg.direction === "outbound";
                  return (
                    <div key={msg.id} className={cn("flex", isOut ? "justify-end" : "justify-start")}>
                      <div className={cn(
                        "max-w-[75%] rounded-xl px-3 py-2 text-sm",
                        isOut ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                      )}>
                        <p>{msg.body}</p>
                        <p className={cn("text-xs mt-1", isOut ? "text-primary-foreground/70" : "text-muted-foreground")}>
                          {formatTime(msg.dateAdded)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Live chat thread */}
        {item.channel === "site" && (
          <>
            {liveChatLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : liveChatError ? (
              <div className="py-8 text-center" role="alert"><p className="text-sm text-destructive">This chat could not be loaded.</p><Button variant="outline" className="mt-3" onClick={() => void retryLiveChat()}>Retry history</Button></div>
            ) : (liveChatData?.messages || []).length === 0 ? (
              <p className="text-center text-sm text-muted-foreground py-6">No messages yet.</p>
            ) : (
              <div className="space-y-3">
                {(liveChatData?.messages || []).map((msg: any) => {
                  const isAgent = msg.senderType === "agent";
                  return (
                    <div key={msg.id} className={cn("flex gap-2 items-end", isAgent ? "flex-row-reverse" : "flex-row")}>
                      <div className={cn(
                        "w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold shrink-0",
                        isAgent ? "bg-foreground text-background" : "bg-sky-100 dark:bg-sky-900/30 text-sky-700 dark:text-sky-400"
                      )}>
                        {isAgent ? "A" : "V"}
                      </div>
                      <div className="max-w-[75%]">
                        <div className={cn(
                          "rounded-xl px-3 py-2 text-sm shadow-sm break-words",
                          isAgent ? "bg-foreground text-background rounded-br-sm" : "bg-muted text-foreground border border-border rounded-bl-sm"
                        )}>
                          {msg.content}
                        </div>
                        <p className={cn("text-xs text-muted-foreground mt-0.5", isAgent ? "text-right" : "text-left")}>
                          {msg.senderName || (isAgent ? "Agent" : "Visitor")} · {formatTime(msg.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

        {/* Cross-channel thread (email / ghl_chat / or when contactId is available) */}
        {(item.channel === "email" || item.channel === "ghl_chat") && (
          <>
            {!item.contactId ? (
              <div className="py-2">
              <p className="mb-3 text-xs text-muted-foreground">{item.channel === "email" ? "Email" : "Chat message"} from a sender without a CRM contact · {formatBusinessDateTime(item.receivedAt)}</p>
              {item.body ? <p className="whitespace-pre-wrap break-words text-left text-sm" data-testid="selected-source-message">{item.body}</p>
                : <p className="text-sm text-muted-foreground">{item.channel === "email" ? "No email text was saved." : "No message text was saved."}</p>}
              </div>
            ) : threadLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
              </div>
            ) : threadError ? (
              <div className="py-4">
                {item.body && <p className="mb-4 whitespace-pre-wrap break-words text-sm" data-testid="selected-source-message">{item.body}</p>}
                <div role="alert"><p className="text-sm text-destructive">Earlier messages couldn’t be loaded.</p><Button variant="outline" className="mt-3" onClick={() => void retryThread()}>Retry history</Button></div>
              </div>
            ) : (threadData?.timeline || []).length === 0 ? (
              <div className="text-center py-8">
                <Inbox className="w-8 h-8 mx-auto mb-2 text-muted-foreground/40" />
                {item.body ? <div className="min-w-0 text-left">
                  <p className="mb-2 text-xs text-muted-foreground">Selected message · no earlier messages saved</p>
                  <p className="whitespace-pre-wrap break-all text-sm" data-testid="selected-source-message">{item.body}</p>
                </div> : <p className="text-sm text-muted-foreground">No message text was saved.</p>}
              </div>
            ) : (
              <div className="space-y-3">
                {item.body && !threadData?.timeline.some(event => event.body === item.body) && (
                  <div className="rounded-xl border bg-card p-3">
                    <p className="mb-1 text-xs font-medium text-muted-foreground">Selected message</p>
                    <p className="whitespace-pre-wrap break-words text-sm" data-testid="selected-source-message">{item.body}</p>
                  </div>
                )}
                {(threadData?.timeline || []).map((event) => {
                  const isOut = event.direction === "outbound";
                  const chMeta = CHANNEL_META[event.channel as string] || CHANNEL_META.email;
                  return (
                    <div key={event.id} className={cn("flex", isOut ? "justify-end" : "justify-start")}>
                      <div className={cn(
                        "max-w-[80%] rounded-xl px-3 py-2.5 text-sm",
                        isOut ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"
                      )}>
                        <div className={cn("flex items-center gap-1.5 mb-1 text-xs", isOut ? "text-primary-foreground/70" : "text-muted-foreground")}>
                          <span>{chMeta.icon}</span>
                          <span className="capitalize">{event.channel.replace("_", " ")}</span>
                          {event.subject && <span>· {event.subject}</span>}
                        </div>
                        <p className="whitespace-pre-wrap break-words leading-relaxed">{event.body || "(no content)"}</p>
                        <p className={cn("text-xs mt-1.5", isOut ? "text-primary-foreground/70" : "text-muted-foreground")}>
                          {formatTime(event.createdAt)}
                          {event.intent && ` · ${event.intent}`}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}

      </ScrollArea>

      {item.contactId && <InternalConversationWork key={item.id} sourceKey={item.id}/>}
      {/* Reply input */}
      {canReply && (
        <div className="p-3 border-t border-border shrink-0">
          <p className="mb-1.5 text-xs text-muted-foreground"><span className="font-medium text-foreground">Reply by {item.channel === "email" ? "email" : item.channel === "sms" ? "SMS" : "chat"}.</span> The customer sees this text once it is sent.</p>
          <div className="mb-1.5 rounded-md px-2.5 py-1 text-xs" data-crm-paused="true" role="status">
            {outbound.reason.replace(/[.\s]*$/, ".")} Choose Save draft to keep your text.
          </div>
          <div className="flex gap-2">
            <Textarea
              rows={2}
              placeholder={
                item.channel === "sms" ? "Reply via SMS…"
                : item.channel === "site" ? "Reply to visitor…"
                : "Reply via email…"
              }
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              className="resize-none !min-h-[60px] text-base md:text-sm"
              aria-label={`Draft reply for ${CHANNEL_META[item.channel]?.label ?? item.channel}`}
              data-testid="thread-reply-input"
            />
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {draft.error ? `Draft issue: ${draft.error}` : draft.savedAt ? `Saved ${formatDistanceToNow(new Date(draft.savedAt), { addSuffix: true })}` : "Not sent · Enter adds a line"}
            </p>
            <Button variant="outline" className="min-h-11" disabled={!replyText.trim() || !draft.ready || draft.loading || draft.save.isPending}
              onClick={() => draft.save.mutate({ subject: item.subject || `Re: Your inquiry`, body: replyText })}
              data-testid="thread-save-draft">
              {draft.save.isPending ? "Saving…" : "Save draft"}
            </Button>
            <Button className="min-h-11" disabled aria-disabled="true" title={outbound.reason} data-crm-paused="true" data-testid="thread-reply-send">
              <Send className="w-4 h-4" /> Send paused
            </Button>
          </div>
          {draft.error && <Button variant="ghost" disabled={draft.loading || draft.save.isPending}
            className="mt-1 h-auto px-0 underline"
            onClick={() => draft.ready
              ? draft.retrySave({ subject: item.subject || "Re: Your inquiry", body: replyText })
              : draft.reopen()}>
            {draft.ready ? "Retry saving draft" : "Reopen saved draft"}
          </Button>}
        </div>
      )}

      {item.channel === "site" && (
        <div className="px-4 pb-3 shrink-0">
          <div className="flex gap-2 flex-wrap">
            {canLinkAnonymousChat && (
              <div className="w-full rounded-md border border-amber-200 bg-amber-50 p-3 space-y-2 dark:border-amber-800 dark:bg-amber-950/30" data-testid="live-chat-link-contact">
                <p className="text-xs font-medium text-amber-900 dark:text-amber-200">Link this anonymous chat before handing it to an agent.</p>
                <Input
                  value={linkSearch}
                  onChange={(event) => setLinkSearch(event.target.value)}
                  placeholder="Search contact name or email"
                  className="min-h-11 bg-background text-base md:text-sm"
                  data-testid="live-chat-contact-search"
                />
                {contactSearch.data?.map((contact) => (
                  <Button
                    key={contact.id}
                    variant="outline"
                    size="sm"
                    className="mr-1 min-h-11 text-sm"
                    onClick={() => linkContactMutation.mutate(contact.id)}
                    disabled={linkContactMutation.isPending}
                    data-testid={`live-chat-link-contact-${contact.id}`}
                  >
                    <Link2 className="mr-1 h-3 w-3" />
                    {contact.firstName} {contact.lastName} · {contact.email}
                  </Button>
                ))}
                {contactSearch.isError && <p role="alert" className="text-xs text-destructive">Contact search did not work. <button type="button" className="underline" onClick={() => void contactSearch.refetch()}>Retry</button></p>}
                {contactSearch.isLoading && <p role="status" className="text-xs text-muted-foreground">Searching…</p>}
              </div>
            )}
            {item.liveChatStatus === "active" && chatId && (
              <Button
                variant="outline"
                size="sm"
                className="min-h-11 text-sm gap-1"
                onClick={async () => {
                  try {
                    await apiRequest("PATCH", `/api/live-chat/sessions/${chatId}`, { status: "closed" });
                    toast({ title: "Chat closed" });
                    queryClient.invalidateQueries({ queryKey: ["/api/inbox/items"] });
                  } catch {
                    toast({ title: "The chat was not closed", variant: "destructive" });
                  }
                }}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Close chat
              </Button>
            )}
            {item.pageUrl && (
              <span className="text-xs text-muted-foreground flex items-center gap-1">
                <Globe className="w-3 h-3" />
                {item.pageUrl}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The record beside the message, or the link step when the sender is unknown. */
function RecordAside({ item }: { item: InboxItem }) {
  if (item.contactId) return <InboxRecordPanel contactId={item.contactId} />;
  if (isUnlinked(item)) return <UnknownSenderPanel key={item.id} sourceKey={item.id} version={item.version ?? null} sender={item.senderName ?? item.contactName} address={item.senderAddress ?? null} />;
  return <p className="text-sm text-muted-foreground">{item.channel === "site" ? "This website visitor is not linked to a contact." : "No contact is linked to this message."}</p>;
}

// ─── Main Component ─────────────────────────────────────────────────────────

const CHANNEL_SOURCE: Record<string, string> = { sms: "ghl_sms", ghl_chat: "ghl_chat", voicemail: "ghl_voicemail", site: "live_chat" };
const INBOX_SOURCES = { all: "All sources", email: "All email", ...inboxSourceLabels };
const MESSAGE_STATES = { all: "All messages", unread: "Unread", needs_reply: "Needs reply" };

export default function CommsHub() {
  const locationSearch = useSearch();
  const { user } = useAuth();
  const showSent = user?.role === "admin" || user?.role === "manager";
  const showSales = user?.role === "admin";
  const showGmail = showSales && user?.email?.toLowerCase() === SCOTT_GMAIL_ADDRESS;
  const params = new URLSearchParams(locationSearch);
  const requested = params.get("view");
  const crmSelected = requested === "inbox" || ["thread","channel","filter","search","tab"].some(key => params.has(key));
  const view = requested === "gmail" && showGmail ? "gmail" : requested === "sales" && showSales ? "sales" : requested === "sent" && showSent ? "sent" : crmSelected ? "inbox" : "queue";
  const mailboxTabs = useRef<HTMLElement>(null);
  useEffect(() => {
    const rail = mailboxTabs.current;
    const active = rail?.querySelector<HTMLElement>('[aria-current="page"]');
    if (rail && active) rail.scrollLeft += active.getBoundingClientRect().left - rail.getBoundingClientRect().left - (rail.clientWidth-active.offsetWidth)/2;
  }, [view]);
  // The shared filters follow the reader between tabs.
  const keep = params.get("crmQueue"), carry = (href: string) => keep ? `${href}${href.includes("?") ? "&" : "?"}${new URLSearchParams({ crmQueue: keep })}` : href;
  const tabs = [
    { view: "queue", label: "All conversations", icon: Inbox, href: "/dashboard/comms-hub" },
    { view: "inbox", label: "CRM inbox", icon: Inbox, href: "/dashboard/comms-hub?view=inbox" },
    ...(showGmail ? [{ view: "gmail", label: "Scott’s Gmail", icon: Mail, href: "/dashboard/comms-hub?view=gmail" }] : []),
    ...(showSales ? [{ view: "sales", label: "Sales inbox", icon: Mail, href: "/dashboard/comms-hub?view=sales" }] : []),
    { view: "sent", label: "Sent emails", icon: Send, href: "/dashboard/comms-hub?view=sent" },
  ];

  return (
    <>
      <nav ref={mailboxTabs} aria-label="Communications" className="mx-auto flex max-w-[100rem] overflow-x-auto gap-1 border-b px-2 md:px-6">
          {tabs.filter(tab => tab.view !== "sent" || showSent).map(tab => <Link key={tab.view} href={tab.view === "sent" ? tab.href : carry(tab.href)} aria-current={tab.view === view ? "page" : undefined}
            className={cn("inline-flex shrink-0 min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold", tab.view === view ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            <tab.icon className="size-4" aria-hidden="true" /> {tab.label}
          </Link>)}
      </nav>
      {view === "queue" ? <UnifiedConversationQueue /> : view === "sent" ? <SentEmail /> : view === "sales" ? <SalesInbox /> : view === "gmail" ? <ScottGmail /> : <ContactInbox />}
    </>
  );
}

function ContactInbox() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const [, navigate] = useLocation();
  const locationSearch = useSearch();
  const workspace = inboxWorkspaceState(locationSearch);
  const { filters } = useConversationSourceFilters();
  const [searchAll, setSearchAll] = useState("");
  /** One address change for the selection and the shared filters, so Back undoes both together. */
  const go = (patch: Partial<Pick<typeof workspace, "channel" | "filter" | "search" | "thread">>, options: { filters?: ConversationFilter; replace?: boolean } = {}) => {
    const url = new URL(buildInboxWorkspaceHref(window.location.href, patch), window.location.origin);
    const kept = encodeConversationFilter(options.filters ?? filters);
    if (kept) url.searchParams.set("crmQueue", kept); else url.searchParams.delete("crmQueue");
    navigate(`${url.pathname}${url.search}${url.hash}`, { replace: options.replace ?? false });
    window.dispatchEvent(new Event("liberty:urlparamchange"));
  };
  useEffect(() => {
    const legacy = new URLSearchParams(locationSearch).get("tab");
    if ((legacy === "messages" || legacy === "live-chat") && workspace.issues.length === 0) {
      navigate(buildInboxWorkspaceHref(window.location.href, {
        channel: workspace.channel, filter: workspace.filter,
        search: workspace.search, thread: workspace.thread,
      }), { replace: true });
    }
  }, [locationSearch, navigate]);
  const channelFilter = workspace.channel as ChannelType;
  const messageState = workspace.filter !== "all" ? workspace.filter as SmartFilter : filters.filter;
  const search = workspace.search;
  const wholeInbox = !!searchAll && searchAll === search.trim();
  const work = { ...filters, filter: messageState };
  const { data, isLoading, isError, isFetching, refetch, hasNextPage, isFetchingNextPage, fetchNextPage, isFetchNextPageError } = useCrmInfiniteQuery<{
    items: InboxItem[];
    knownFilteredCount: number;
    totalIsExact: boolean;
    resultScope: "all_sources_exhausted" | "partial_source_pages" | "retained_local_messages";
    complete: boolean;
    hasMoreKnown: boolean;
    sourceStatus: Array<Parameters<typeof readSource>[0] & { fetched: number; truncated: boolean }>;
    nextCursor: string | null;
  }>({
    queryKey: ["/api/inbox/items", { channel: channelFilter, limit: 60, work, q: wholeInbox ? searchAll : "" }],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const params = conversationFilterParams(work);
      params.set("channel", channelFilter);
      params.set("limit", "60");
      if (wholeInbox) params.set("q", searchAll);
      if (typeof pageParam === "string" && pageParam) params.set("cursor", pageParam);
      const res = await apiRequest("GET", `/api/inbox/items?${params.toString()}`, undefined, undefined, signal);
      const body = await res.json();
      decodeInboxSourcePage(body);
      return body;
    },
    getNextPageParam: lastPage => lastPage.nextCursor || undefined,
    refetchInterval: INBOX_FEED_REFRESH_MS,
    ...inboxForegroundRefresh,
    staleTime: 30000,
  });

  const pages = data?.pages ?? [];
  const allItems = pages.flatMap(page => page.items);
  const lastPage = pages.at(-1);
  // Sources whose latest answer was a failure. An empty list from one of these is "unavailable", never "no messages".
  const sources = (lastPage?.sourceStatus ?? []).map(readSource);
  const failedSources = Array.from(new Set(sources.filter(source => source.state === "unavailable").map(source => inboxSourceLabel(source.source))));
  const unconnectedSources = sources.filter(source => source.state === "not_connected");
  const historyLoading = sources.some(source => source.state === "loading");
  const inboxDegraded = failedSources.length > 0 || unconnectedSources.length > 0 || historyLoading;
  const statuses: MailboxStatus[] = sources.map(source => ({
    id: source.source, label: inboxSourceLabel(source.source), partial: false, failed: false,
    state: source.state === "unavailable" ? "Not available" : source.state === "not_connected" ? "Not connected" : "OK",
    loading: source.state === "loading" ? { percent: source.percent } : null,
    lastSyncAt: source.lastSyncAt, newestMessageAt: source.newestMessageAt, local: source.source === "email_audit" || source.source === "live_chat",
  }));

  // Typing filters the loaded messages at once; Search all looks through every saved message.
  const items = allItems.filter((item) => {
    if (!search.trim() || wholeInbox) return true;
    const q = search.toLowerCase().trim();
    return (
      (item.contactName || "").toLowerCase().includes(q) ||
      (item.companyName || "").toLowerCase().includes(q) ||
      (item.body || "").toLowerCase().includes(q) ||
      (item.subject || "").toLowerCase().includes(q) ||
      (item.preview || "").toLowerCase().includes(q) ||
      (item.phone || "").includes(q)
    );
  });

  const unreadCount = allItems.filter(i => i.isRead === false).length;
  const selectedSource = useQuery({
    queryKey: ["/api/inbox/items", workspace.thread],
    enabled: !!workspace.thread && workspace.issues.length === 0,
    staleTime: 30000,
    queryFn: async ({ signal }) => {
      const response = await apiRequest("GET", `/api/inbox/items/${encodeURIComponent(workspace.thread)}`, undefined, undefined, signal);
      return decodeInboxSourceItem(await response.json(), workspace.thread);
    },
  });
  const source = selectedSource.data;
  const loaded = allItems.find(item => item.id === workspace.thread);
  const text = (value: unknown) => typeof value === "string" ? value : undefined;
  // Loaded-only media/model hints may supplement this occurrence, but never
  // supply its current contact, channel, body or source identity.
  const selected: InboxItem | null = source ? {
    ...loaded, id: source.id, contactId: source.contactId,
    contactName: isUnlinked(source) ? text(source.senderName) ?? (loaded?.detailAccess === source.detailAccess ? loaded?.contactName : undefined) ?? "Unknown sender"
      : source.contactName || "Name not recorded",
    companyName: source.companyName || "", channel: source.channel,
    body: source.body ?? "", direction: "inbound", receivedAt: source.receivedAt || "",
    subject: source.subject ?? loaded?.subject, preview: source.preview ?? undefined,
    isRead: source.isRead, detailAccess: source.detailAccess, intentLabel: loaded?.intentLabel ?? null, confidence: loaded?.confidence ?? null,
    senderName: text(source.senderName) ?? null, senderAddress: text(source.senderAddress) ?? null, version: typeof source.version === "number" ? source.version : null,
    ghlConversationId: text(source.ghlConversationId),
    liveChatSessionId: text(source.liveChatSessionId),
    liveChatStatus: text(source.liveChatStatus),
    pageUrl: text(source.pageUrl),
  } : null;
  const showPanel = !!workspace.thread;
  // Refresh the open conversation once when the feed's view of its contact changes (new reply, read state) instead of on a
  // second timer. The conversation panel owns its draft, so refetching never clears typing or moves the selection.
  const feedStamp = selectedFeedStamp(allItems, selected?.contactId);
  const lastFeedStamp = useRef<string | null>(null);
  useEffect(() => {
    if (!workspace.thread || !selected) { lastFeedStamp.current = null; return; }
    if (lastFeedStamp.current !== null && lastFeedStamp.current !== feedStamp) {
      void selectedSource.refetch();
      if (selected.contactId) void queryClient.invalidateQueries({ queryKey: ["/api/inbox/contacts", selected.contactId, "thread"] });
    }
    lastFeedStamp.current = feedStamp;
  }, [feedStamp, workspace.thread, selected?.id]);

  const handleBack = () => go({ thread: "" });
  const sourceChoice = filters.source !== "all" ? filters.source : channelFilter === "email" ? "email" : CHANNEL_SOURCE[channelFilter] ?? "all";
  const chooseSource = (next: string) => next === "email"
    ? go({ channel: "email", thread: "" }, { filters: { ...filters, source: "all" } })
    : go({ channel: "all", thread: "" }, { filters: { ...filters, source: next as ConversationFilter["source"] } });

  return (
    <div className="crm-page crm-inbox-workspace flex flex-col !pt-2" data-testid="comms-hub">
      {/* One header row, then one filter row. On phones and tablets an open message takes the whole screen. */}
      <div className={cn("!mb-2 !block shrink-0", showPanel && "max-lg:!hidden")}>
        <PageTitle className="sr-only">Inbox</PageTitle>
        <ConversationFilterBar value={work} onChange={next => go({ filter: next.filter, thread: "" }, { filters: { ...next, filter: "all" } })}
          search={search} onSearch={value => { setSearchAll(""); go({ search: value, thread: "" }, { replace: true }); }} instantSearch searchLabel="Search loaded messages" searchTestId="input-search-inbox"
          source={{ value: sourceChoice, options: INBOX_SOURCES, onChange: chooseSource }}
          state={{ value: messageState, options: MESSAGE_STATES, onChange: next => go({ filter: next as SmartFilter, thread: "" }, { filters: { ...filters, filter: "all" } }) }} />
        <MailboxReadStatus sources={statuses} onRetry={() => void refetch()}
          lead={unreadCount > 0 ? <Badge variant="secondary" className="mt-3 text-xs md:mt-2" data-testid="badge-unread-count">{unreadCount} unread on page</Badge> : null}
          actions={<>
            <details className="liberty-inbox-sources min-w-0 text-sm open:order-last open:w-full">
              <summary className="flex min-h-11 min-w-11 cursor-pointer list-none items-center justify-center gap-1.5 text-muted-foreground hover:text-foreground md:min-h-9 [&::-webkit-details-marker]:hidden"><Info className="size-4" aria-hidden="true" /><span className="sr-only sm:not-sr-only">About this inbox</span></summary>
              {lastPage?.resultScope === "retained_local_messages" && <StoredInboxScope />}
              <p className="pb-2 text-sm text-muted-foreground" data-testid="text-site-scope">
                Website chat shows conversations visitors start in the chat box. Website forms and statement uploads are not chat messages. Review them in Intake or your review tasks.
                {(user?.role === "admin" || user?.role === "manager") && <> <DashboardLink className="underline" href="/dashboard/lead-ops?tab=pipeline" data-testid="link-site-scope-inbound-operations">Open Intake</DashboardLink></>}
              </p>
            </details>
            <Button variant="ghost" className="min-h-11 min-w-11 px-2 md:min-h-9 md:px-3" onClick={() => void refetch()} disabled={isFetching} data-testid="button-refresh-inbox">
              <RefreshCw className={cn("size-4 sm:mr-1.5", isFetching && "motion-safe:animate-spin")} aria-hidden="true" /><span className="sr-only sm:not-sr-only">Refresh</span>
            </Button>
          </>} />
        {failedSources.length > 0 && (
          <p className="text-sm text-destructive" role="alert" data-testid="inbox-failed-sources">
            Not available right now: {failedSources.join(", ")}. This is not an all-clear: messages may be missing.{" "}
            <button type="button" className="underline" onClick={() => void refetch()} data-testid="button-retry-failed-sources">Retry</button>
          </p>
        )}
        {unconnectedSources.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300" data-testid="inbox-partial-state">Not connected: {unconnectedSources.map(item => inboxSourceLabel(item.source)).join(", ")}.</p>}
        {workspace.issues?.map((issue, index) => <p key={`${issue.key}-${index}`} className="mt-1 text-xs text-amber-700 dark:text-amber-300" role="status">{issue.reason}</p>)}
      </div>

      <InboxPanes open={showPanel} list={<>
          <ScrollArea className="flex-1 min-h-0">
            {isLoading ? (
              <div className="flex items-center justify-center py-12" role="status">
                <Loader2 className="w-5 h-5 motion-safe:animate-spin text-muted-foreground" aria-hidden="true" /><span className="sr-only">Loading messages</span>
              </div>
            ) : isError ? (
              <div className="text-center py-8 px-4 text-sm text-muted-foreground" role="alert">
                <AlertTriangle className="w-5 h-5 text-yellow-500 mx-auto mb-2" aria-hidden="true" />
                <p>Messages could not be loaded.</p>
                <Button variant="outline" className="mt-3 min-h-11" onClick={() => void refetch()}>Try again</Button>
              </div>
            ) : items.length === 0 ? (
              <div className="text-center py-12 px-4">
                {inboxDegraded ? <AlertTriangle className="w-8 h-8 mx-auto mb-3 text-amber-500" aria-hidden="true" /> : <Inbox className="w-8 h-8 mx-auto mb-3 text-muted-foreground/40" aria-hidden="true" />}
                <p className="text-sm text-foreground">
                  {search ? wholeInbox ? "No saved messages match your search" : "No loaded messages match your search" : filters.sender === "unknown" ? "No messages from unknown senders" : "No messages in this view"}
                </p>
                {inboxDegraded && <p className="mt-1 text-sm text-muted-foreground">{failedSources.length > 0 ? `${failedSources.join(", ")} could not be loaded, so this may not be everything.` : historyLoading ? "Older messages are still loading, so this may not be everything." : "Some sources are not connected, so this may not be everything."}</p>}
                {search && !wholeInbox && <Button variant="outline" className="mt-3 min-h-11" onClick={() => setSearchAll(search.trim())} data-testid="button-search-all">Search all messages</Button>}
                {inboxDegraded && <Button variant="outline" className="mt-3 ml-2 min-h-11" onClick={() => void refetch()} data-testid="button-inbox-retry">Try again</Button>}
              </div>
            ) : (
              <div>
                {items.map((item) => (
                  <ItemCard key={item.id} item={item} selected={workspace.thread === item.id} onClick={() => go({ thread: item.id })} />
                ))}
              </div>
            )}
          </ScrollArea>

          {!isLoading && items.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 px-4 py-1.5 border-t border-border shrink-0">
              <p className="text-xs text-muted-foreground">
                {search ? `${plural(items.length, "match", "matches")}${wholeInbox ? "" : " in loaded messages"}` : `${items.length} of ${plural(lastPage?.knownFilteredCount ?? items.length, "message")}`}
              </p>
              {search && !wholeInbox && <button type="button" className="min-h-11 text-xs font-medium text-primary hover:underline md:min-h-8" onClick={() => setSearchAll(search.trim())} data-testid="button-search-all">Search all messages</button>}
            </div>
          )}
          {(hasNextPage || isFetchNextPageError) && <div className="border-t p-2 shrink-0">
            {isFetchNextPageError && <p role="alert" className="mb-2 text-xs text-destructive">More messages could not be loaded. Your list is unchanged.</p>}
            <Button className="w-full min-h-11" variant="outline" disabled={isFetchingNextPage} onClick={() => void fetchNextPage()}>
              {isFetchingNextPage ? "Loading messages…" : isFetchNextPageError ? "Retry loading more" : "Load more messages"}
            </Button>
          </div>}
        </>} reader={<>
          {workspace.thread && workspace.issues.length === 0 && selectedSource.isError ? (
            <div className="p-4">
              <CrmDataState state="unavailable"
                message="This message couldn’t be opened. Refresh the Inbox and try again."
                onRetry={() => void selectedSource.refetch()} />
              <Button variant="outline" className="mt-3 min-h-11" onClick={handleBack}>Back to messages</Button>
            </div>
          ) : workspace.thread && workspace.issues.length === 0 && !selected ? (
            <div className="p-4"><CrmDataState state="loading" message="Opening message…" /></div>
          ) : !selected ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <div className="text-center">
                <Inbox className="w-10 h-10 mx-auto mb-3 text-muted-foreground/30" aria-hidden="true" />
                <p className="text-sm text-muted-foreground font-medium">{workspace.thread ? "This message is not available to you." : "Select a message to read it"}</p>
                {workspace.thread && <Button variant="outline" className="mt-3 min-h-11" onClick={handleBack}>Back to messages</Button>}
              </div>
            </div>
          ) : (
            <ThreadPanel key={`${protectedContextToken()}:${selected.id}:${selected.channel}`} item={selected} onBack={handleBack} />
          )}
        </>} record={selected ? <RecordAside item={selected} /> : null} />
    </div>
  );
}
