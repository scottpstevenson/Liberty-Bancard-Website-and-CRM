import { useState, useRef, useEffect, useCallback } from "react";
import { Bot, Send, X, ThumbsUp, ThumbsDown, Loader2, ChevronRight, PhoneCall, ExternalLink, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { cn } from "@/lib/utils";
import type { AdvisorReference } from "@shared/sales-advisor-guidance";
import { getCsrfToken } from "@/lib/queryClient";

interface Source {
  title: string;
  sourceId: number;
  chunkId: number;
  relevance: number;
}

interface Message {
  id: number;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  references?: AdvisorReference[];
  lowConfidence?: boolean;
  handoffSuggested?: boolean;
  rating?: "thumbs_up" | "thumbs_down";
}

async function apiPost(path: string, body: unknown) {
  const csrfToken = await getCsrfToken();
  const res = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(csrfToken ? { "x-csrf-token": csrfToken } : {}) },
    credentials: "include",
    body: JSON.stringify(body),
  });
  return res.json();
}

const SUGGESTIONS = [
  "Show me The 5-Minute Comparison Call Script",
  "How do I handle a chargeback?",
  "What are the onboarding steps for a new merchant?",
  "Explain the 0% processing program",
  "Draft a follow-up email for a statement review lead",
  "What docs are required for merchant application?",
];

export function InternalSidebarChat({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [status, setStatus] = useState<"idle" | "ready" | "unavailable">("idle");
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const scrollToBottom = useCallback(() => {
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth" }), 50);
  }, []);

  // Initialize session
  useEffect(() => {
    if (collapsed) return;
    (async () => {
      try {
        // Check readiness
        const ready = await fetch("/api/assistant/readiness").then(r => r.json());
        setStatus(ready.status ?? "unavailable");

        // Create session
        const csrfToken = await getCsrfToken();
        const data = await fetch("/api/assistant/session", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...(csrfToken ? { "x-csrf-token": csrfToken } : {}) },
          credentials: "include",
          body: JSON.stringify({ sessionId: sessionId ?? undefined }),
        }).then(r => r.json());

        if (data.sessionId) setSessionId(data.sessionId);
      } catch { setStatus("unavailable"); }
    })();
  }, [collapsed]);

  useEffect(() => { scrollToBottom(); }, [messages, scrollToBottom]);

  const sendMessage = useCallback(async (text: string) => {
    if (!text.trim() || loading || !sessionId) return;
    const userMsg: Message = { id: Date.now(), role: "user", content: text.trim() };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const data = await apiPost("/api/assistant/chat", { sessionId, message: text.trim() });
      if (data.error) {
        setMessages(prev => [...prev, {
          id: Date.now() + 1, role: "assistant", content: data.error, lowConfidence: true,
        }]);
      } else {
        setMessages(prev => [...prev, {
          id: data.messageId ?? Date.now() + 1,
          role: "assistant",
          content: data.answer,
          sources: data.sources ?? [],
          references: data.references ?? [],
          lowConfidence: data.lowConfidence ?? false,
          handoffSuggested: data.handoffSuggested ?? false,
        }]);
      }
    } catch {
      setMessages(prev => [...prev, {
        id: Date.now() + 1, role: "assistant",
        content: "The question did not go through. Try again.",
        lowConfidence: true,
      }]);
    } finally {
      setLoading(false);
      scrollToBottom();
    }
  }, [loading, sessionId, scrollToBottom]);

  const handleFeedback = useCallback(async (msgId: number, rating: "thumbs_up" | "thumbs_down") => {
    if (!sessionId) return;
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, rating } : m));
    try {
      await apiPost("/api/assistant/feedback", { messageId: msgId, sessionId, rating });
    } catch { /* non-critical */ }
  }, [sessionId]);

  const clearChat = useCallback(() => {
    setMessages([]);
    setSessionId(null);
    // Will re-create session on next message
    (async () => {
      const csrfToken = await getCsrfToken();
      const data = await fetch("/api/assistant/session", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(csrfToken ? { "x-csrf-token": csrfToken } : {}) },
        credentials: "include",
        body: JSON.stringify({}),
      }).then(r => r.json());
      if (data.sessionId) setSessionId(data.sessionId);
    })();
  }, []);

  if (collapsed) {
    return (
      <button
        onClick={onToggle}
        className="fixed right-0 top-1/2 -translate-y-1/2 z-40 flex items-center gap-1.5 bg-primary text-primary-foreground px-2 py-4 rounded-l-lg shadow-lg hover:bg-primary/90 transition-colors text-xs font-medium writing-mode-vertical"
        aria-label="Open AI Assistant"
        data-testid="button-internal-chat-open"
        style={{ writingMode: "vertical-rl", textOrientation: "mixed" }}
      >
        <Bot className="w-4 h-4" />
        <span>AI</span>
      </button>
    );
  }

  return (
    <aside
      className="flex flex-col border-l border-border bg-background shrink-0
                 fixed inset-0 z-50 w-full
                 md:absolute md:inset-y-0 md:left-auto md:right-0 md:z-30 md:w-96 md:shadow-xl
                 lg:relative lg:inset-auto lg:z-auto lg:h-full lg:w-80 lg:shadow-none"
      data-testid="internal-sidebar-chat"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-border bg-primary/5 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-primary flex items-center justify-center">
            <Bot className="w-4 h-4 text-primary-foreground" />
          </div>
          <div>
            <p className="text-sm font-semibold">Liberty AI</p>
            <div className="flex items-center gap-1">
              <span className={cn(
                "w-1.5 h-1.5 rounded-full",
                status === "ready" ? "bg-emerald-500" : status === "unavailable" ? "bg-red-400" : "bg-amber-400"
              )} />
              <span className="text-xs text-muted-foreground">
                {status === "ready" ? "Ready" : status === "unavailable" ? "Not available" : "Connecting…"}
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button size="icon" variant="ghost" className="h-11 w-11 lg:h-9 lg:w-9" disabled={messages.length === 0} onClick={() => setClearing(true)} aria-label="Clear conversation" data-testid="button-internal-chat-clear">
            <RefreshCw className="w-3.5 h-3.5" />
          </Button>
          <Button size="icon" variant="ghost" className="h-11 w-11 lg:h-9 lg:w-9" onClick={onToggle} aria-label="Close AI assistant" data-testid="button-internal-chat-close">
            <X className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-3 space-y-3">
          {messages.length === 0 && (
            <div className="space-y-2">
              <p className="py-2 text-center text-sm text-muted-foreground">
                Ask about products, onboarding, compliance or sales.
              </p>
              <div className="space-y-1.5">
                {SUGGESTIONS.map((s, i) => (
                  <button
                    key={i}
                    onClick={() => sendMessage(s)}
                    className="min-h-11 w-full text-left text-sm px-2.5 py-1.5 rounded-md border border-border hover:bg-muted transition-colors flex items-center gap-1.5"
                    data-testid={`button-suggestion-${i}`}
                  >
                    <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={`${msg.id}-${i}`} className={cn("flex flex-col gap-1", msg.role === "user" && "items-end")}>
              <div className={cn(
                "rounded-xl px-3 py-2 text-sm max-w-[90%] whitespace-pre-wrap break-words leading-relaxed",
                msg.role === "user"
                  ? "bg-primary text-primary-foreground rounded-br-sm"
                  : "bg-muted border border-border/50 rounded-bl-sm"
              )} data-testid={`msg-internal-${i}`}>
                {msg.content}
                {!!msg.references?.length && (
                  <ul className="mt-2 space-y-1 border-t pt-2">
                    {msg.references.map(ref => (
                      <li key={ref.href}>
                        <a className="font-medium text-primary underline underline-offset-2" href={ref.href} target="_blank" rel="noreferrer">{ref.title}</a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {msg.role === "assistant" && msg.sources && msg.sources.length > 0 && (
                <div className="flex flex-wrap gap-1 max-w-[90%]">
                  {msg.sources.slice(0, 3).map((s, si) => (
                    <span key={si} className="rounded border px-1.5 py-0.5 text-xs text-muted-foreground">
                      {s.title}
                    </span>
                  ))}
                </div>
              )}

              {msg.role === "assistant" && msg.lowConfidence && (
                <p className="max-w-[90%] text-xs text-amber-700 dark:text-amber-400">
                  This answer may be wrong. Check it with a person before you use it.
                </p>
              )}

              {msg.role === "assistant" && msg.handoffSuggested && (
                <a
                  href="mailto:support@libertybancard.com"
                  className="inline-flex min-h-11 items-center gap-1 text-sm text-primary underline underline-offset-2 lg:min-h-0"
                  data-testid={`link-handoff-${i}`}
                >
                  <PhoneCall className="w-3 h-3" /> Contact support
                </a>
              )}

              {msg.role === "assistant" && msg.id > 0 && (
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleFeedback(msg.id, "thumbs_up")}
                    className={cn("flex h-11 w-11 items-center justify-center rounded hover:bg-muted transition-colors lg:h-8 lg:w-8", msg.rating === "thumbs_up" && "text-emerald-600")}
                    aria-label="Good answer" aria-pressed={msg.rating === "thumbs_up"}
                    data-testid={`button-thumbsup-${i}`}
                  >
                    <ThumbsUp className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleFeedback(msg.id, "thumbs_down")}
                    className={cn("flex h-11 w-11 items-center justify-center rounded hover:bg-muted transition-colors lg:h-8 lg:w-8", msg.rating === "thumbs_down" && "text-red-500")}
                    aria-label="Bad answer" aria-pressed={msg.rating === "thumbs_down"}
                    data-testid={`button-thumbsdown-${i}`}
                  >
                    <ThumbsDown className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex gap-2 items-center">
              <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                <Bot className="w-3 h-3 text-primary-foreground" />
              </div>
              <div className="bg-muted border border-border/50 rounded-xl rounded-bl-sm px-3 py-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>
      </ScrollArea>

      {/* Input */}
      <div className="p-2 border-t border-border shrink-0">
        <div className="flex gap-1.5 items-end">
          <Textarea
            ref={inputRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(input); } }}
            placeholder={status === "unavailable" ? "Not available right now" : "Ask a question"}
            aria-label="Question for Liberty AI"
            className="flex-1 resize-none text-base min-h-11 max-h-[100px] lg:text-sm"
            rows={1}
            disabled={loading || status === "unavailable"}
            data-testid="input-internal-chat"
          />
          <Button
            size="icon"
            className="h-11 w-11 shrink-0"
            onClick={() => sendMessage(input)}
            disabled={loading || !input.trim() || status === "unavailable"}
            aria-label="Send message"
            data-testid="button-internal-chat-send"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
          </Button>
        </div>
        <p className="mt-1 text-center text-xs text-muted-foreground">
          AI can be wrong, so check its answers. It never sends anything.
        </p>
      </div>
      <ConfirmDialog open={clearing} title="Clear this conversation?" description="It is removed from the screen and cannot be brought back." confirmLabel="Clear"
        onConfirm={() => { setClearing(false); clearChat(); }} onClose={() => setClearing(false)} testId="dialog-internal-chat-clear" />
    </aside>
  );
}
