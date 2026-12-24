import { Link as DashboardLink } from "wouter";
import { useState, useRef, useEffect, useCallback } from "react";
import { useSearch, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Send, Loader2, Bot, User, Briefcase, Headphones, ClipboardCheck, Megaphone, DollarSign, Shield, BarChart3, Tag, X, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { apiRequest, protectedScope } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useContacts } from "@/hooks/use-contacts";
import { useContextualContact } from "@/hooks/use-contextual-contact";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { safeParams } from "@/lib/crm-destination-state";
import { CrmPage, CrmPageHeader, CrmDataState } from "@/components/crm/CrmPresentation";
import type { Contact } from "@shared/schema";
import { ADVISOR_INDUSTRIES, normalizeAdvisorIndustry, type AdvisorReference } from "@shared/sales-advisor-guidance";

interface Message {
  role: "user" | "assistant";
  content: string;
  references?: AdvisorReference[];
}

const departments = [
  { id: "sales", label: "Sales", icon: Briefcase, description: "Pipeline, follow-ups, offer paths" },
  { id: "support", label: "Support", icon: Headphones, description: "Tickets, troubleshooting, macros" },
  { id: "onboarding", label: "Onboarding", icon: ClipboardCheck, description: "Checklists, go-live, setup" },
  { id: "marketing", label: "Marketing", icon: Megaphone, description: "Content, campaigns, copy" },
  { id: "finance", label: "Finance", icon: DollarSign, description: "Reconciliation, commissions" },
  { id: "compliance", label: "Compliance", icon: Shield, description: "Review copy, disclaimers" },
  { id: "executive", label: "Executive", icon: BarChart3, description: "KPIs, bottlenecks, strategy" },
];

const VERTICALS = ADVISOR_INDUSTRIES.map(([slug, label]) => ({ slug, label }));

const SALES_CALL_PROMPTS = [
  ["Call opener", "Give me a short call opener and one discovery question."],
  ["Contract objection", "The merchant says they’re locked into a contract. What should I say?"],
  ["Secure statement request", "Give me a short line to ask for a statement and include the secure upload link."],
  ["POS compatibility", "What should I verify if the merchant wants to keep their current POS?"],
  ["Fleet-card verification", "What should I ask about fleet cards before promising support?"],
  ["CRM next step", "A merchant sent their statement. What CRM stage and review task should I use?"],
  ["Effective-rate calculator", "How do I calculate the effective rate?"],
] as const;

const VERTICAL_SUGGESTIONS: Record<string, [string, string][]> = {
  med_spa: [
    ["Handle Amex objection", "A med spa prospect says they process a lot of Amex and are worried about losing it. How do I handle this?"],
    ["Draft follow-up email", "Draft a follow-up email for a med spa owner who uploaded their statement showing 3.2% effective rate."],
  ],
  dental: [
    ["Split payment concern", "A dental office asks if we can handle split insurance + patient payments. What do I say?"],
    ["Draft follow-up email", "Draft a follow-up email for a dental practice processing $80K/month at 3.5% effective rate."],
  ],
  auto_repair: [
    ["Cash Discount pitch", "Draft a cash discount program pitch for an auto repair shop owner who uses Square."],
    ["Fleet card question", "An auto shop asks if we handle fleet cards (WEX, Voyager). How do I respond?"],
  ],
  salon: [
    ["Tip adjustment concern", "A salon owner is worried about how tip adjustments work on our terminal. What should I tell them?"],
    ["Square comparison", "A salon doing $18K/month uses Square. Draft a comparison showing the savings."],
  ],
  gym: [
    ["Recurring billing pitch", "A gym owner wants to move membership billing from Mindbody's processor. How do I pitch this?"],
    ["Chargeback concern", "A gym owner says they get chargebacks from cancelled memberships. How do I address this?"],
  ],
  hotel: [
    ["Lodging interchange", "A hotel owner says their rates are fine. How do I explain lodging interchange and why they might be misclassified?"],
    ["Pre-auth question", "A hotel asks about pre-authorization for incidental holds. What should I explain?"],
  ],
  landscaping: [
    ["Seasonal volume concern", "A landscaping company worries their seasonal volume swings will flag their account. How do I reassure them?"],
    ["Mobile payment pitch", "Draft an email for a landscaping company that currently uses checks and wants to accept cards in the field."],
  ],
  construction: [
    ["Large ticket processing", "A construction company asks about processing $50K+ draw invoices by card. What do I tell them?"],
    ["ACH vs card pitch", "A GC wants to know if ACH is better than card for large progress billings. What's the recommendation?"],
  ],
  legal: [
    ["IOLTA compliance question", "A law firm partner asks if card processing violates bar rules for their trust account. How do I respond?"],
    ["Retainer billing pitch", "Draft an email to a law firm about accepting card payments for retainers with full IOLTA compliance."],
  ],
};

export default function Chat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [department, setDepartment] = useState("sales");
  const [vertical, setVertical] = useState<string>("");
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [contactSearch, setContactSearch] = useState("");
  const [selectedContactId, setSelectedContactId] = useState("");
  const [loadedFromContact, setLoadedFromContact] = useState<string | null>(null);
  const [clearSerial,setClearSerial]=useState(0);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const search = useSearch();
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const capability = useToolCapability("ai");
  const exactContact = useContextualContact(selectedContactId, "overview");
  const selectedContact = exactContact.data?.contact ?? null;
  const contextKey = JSON.stringify([protectedScope(user), selectedContactId, department, vertical,clearSerial]);
  const currentContext = useRef(contextKey);
  const advisorSession = useRef<{ context: string; id: string } | null>(null);
  currentContext.current = contextKey;
  useEffect(() => {
    advisorSession.current = null;
    setMessages([]); setInputValue(""); setIsLoading(false);
  }, [contextKey]);
  useEffect(() => {
    setSelectedContactId(safeParams(search, ["contactId"]).get("contactId") ?? "");
  }, [search]);
  useEffect(() => {
    const params = new URLSearchParams(search);
    const vParam = params.get("vertical");
    if (vParam) {
      const matched = normalizeAdvisorIndustry(vParam);
      if (matched) setVertical(matched);
    }
  }, [search]);

  const contactsQuery = useContacts({ limit: 50, offset: 0, search: contactSearch.trim() || undefined });
  const filteredContacts: Contact[] = contactSearch.trim().length >= 2 ? contactsQuery.data?.data ?? [] : [];

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    // An empty conversation has nothing to scroll to, and scrolling would hide the page heading.
    if (messages.length > 0) scrollToBottom();
  }, [messages]);

  const handleSend = async (prompt = inputValue) => {
    const text = prompt.trim();
    if (!text || isLoading || capability.blocked || (selectedContactId && !exactContact.isSuccess)) return;
    const submittedContext = contextKey;

    const userMessage: Message = { role: "user", content: text };
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInputValue("");
    setIsLoading(true);

    try {
      const res = await apiRequest("POST", "/api/ai/chat", {
        department,
        messages: [userMessage],
        sessionId: advisorSession.current?.context === submittedContext ? advisorSession.current.id : undefined,
        vertical: vertical || undefined,
        contactId: selectedContact?.id ?? undefined,
      });
      const data = await res.json();
      if (currentContext.current !== submittedContext) return;
      if (typeof data.sessionId === "string") advisorSession.current = { context: submittedContext, id: data.sessionId };
      if (data?.error) {
        setMessages(prev => [...prev, { role: "assistant", content: data.message || "The AI assistant is temporarily unavailable. Please try again later." }]);
      } else {
        setMessages(prev => [...prev, {
          role: "assistant",
          content: data.response || "No response generated.",
          references: data.references,
        }]);
      }
    } catch (err: any) {
      if (currentContext.current !== submittedContext) return;
      setMessages(prev => [
        ...prev,
        { role: "assistant", content: "Sorry, I encountered an error. Please try again." },
      ]);
    } finally {
      if (currentContext.current === submittedContext) setIsLoading(false);
    }
  };

  const handleClear = () => {
    setClearSerial(value=>value+1);setMessages([]);
  };

  const handleSelectContact = useCallback((contact: Contact) => {
    setSelectedContactId(String(contact.id));
    const params = safeParams(search, ["contactId", "vertical"]);
    params.set("contactId", String(contact.id));
    const mapped = normalizeAdvisorIndustry(contact.vertical);
    if (mapped) params.set("vertical", mapped);
    else params.delete("vertical");
    setVertical(mapped ?? "");
    setLocation(`/dashboard/chat?${params.toString()}`);
    if (mapped) {
      setLoadedFromContact(`${contact.firstName} ${contact.lastName}${contact.companyName ? ` — ${contact.companyName}` : ""}`);
    } else {
      setLoadedFromContact(`${contact.firstName} ${contact.lastName} (no matching vertical)`);
    }
    setContactPickerOpen(false);
    setContactSearch("");
  }, [search, setLocation]);

  const handleClearVertical = () => {
    setVertical("");
    setSelectedContactId("");
    setLocation("/dashboard/chat");
    setLoadedFromContact(null);
  };

  const activeDept = departments.find(d => d.id === department);
  const activeVertical = VERTICALS.find(v => v.slug === vertical);
  const verticalSuggestions = vertical ? (VERTICAL_SUGGESTIONS[vertical] || []) : [];

  return (
    <CrmPage className="min-w-0 flex flex-col" data-testid="chat-page">
      <div className="mb-4 flex items-center justify-between gap-4 flex-wrap">
        <CrmPageHeader title="AI Business Advisor" description="Department-specific guidance for Liberty Bancard operations." />
        <div className="flex items-center gap-2 flex-wrap">
          {departments.map((dept) => {
            const Icon = dept.icon;
            return (
              <Button
                key={dept.id}
                variant={department === dept.id ? "default" : "outline"}
                size="sm"
                onClick={() => setDepartment(dept.id)}
                data-testid={`button-dept-${dept.id}`}
              >
                <Icon className="w-4 h-4 mr-1" />
                {dept.label}
              </Button>
            );
          })}
        </div>
      </div>

      <div className="mb-3 flex items-start gap-3 flex-wrap">
        <div className="flex items-center gap-2 pt-1">
          <Tag className="w-4 h-4 text-muted-foreground flex-shrink-0" />
          <span className="text-sm text-muted-foreground whitespace-nowrap">Vertical context:</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select value={vertical} onValueChange={(v) => { setVertical(v); setLoadedFromContact(null); }}>
            <SelectTrigger className="w-44 h-8 text-sm" data-testid="trigger-vertical">
              <SelectValue placeholder="None (general)" />
            </SelectTrigger>
            <SelectContent>
              {VERTICALS.map(v => (
                <SelectItem key={v.slug} value={v.slug} data-testid={`option-vertical-${v.slug}`}>
                  {v.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Popover open={contactPickerOpen} onOpenChange={setContactPickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs text-muted-foreground"
                data-testid="button-load-from-contact"
              >
                <Search className="w-3.5 h-3.5" />
                Load from contact
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-0" align="start">
              <Command shouldFilter={false}>
                <CommandInput
                  placeholder="Search by name or company..."
                  value={contactSearch}
                  onValueChange={setContactSearch}
                  data-testid="input-contact-search"
                />
                <CommandList>
                  <CommandEmpty>
                    {contactsQuery.isError ? "Contact search unavailable — retry."
                      : contactsQuery.isFetching ? "Searching authorized contacts…"
                      : contactSearch.length < 2
                      ? "Type to search contacts..."
                      : "No contacts found."}
                  </CommandEmpty>
                  <CommandGroup>
                    {filteredContacts.map(c => {
                      const mapped = normalizeAdvisorIndustry(c.vertical);
                      return (
                        <CommandItem
                          key={c.id}
                           value={`contact:${c.id}`}
                          onSelect={() => handleSelectContact(c)}
                          data-testid={`contact-option-${c.id}`}
                        >
                          <div className="flex flex-col min-w-0">
                            <span className="font-medium text-sm truncate">{c.firstName} {c.lastName}</span>
                            {c.companyName && <span className="text-xs text-muted-foreground truncate">{c.companyName}</span>}
                            {mapped
                              ? <span className="text-xs text-primary">{VERTICALS.find(v => v.slug === mapped)?.label}</span>
                              : c.vertical
                                ? <span className="text-xs text-muted-foreground">{c.vertical} (no context match)</span>
                                : <span className="text-xs text-muted-foreground italic">no vertical tagged</span>
                            }
                          </div>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                </CommandList>
                {contactsQuery.isError && <Button onClick={() => contactsQuery.refetch()}>Retry search</Button>}
                {filteredContacts.length === 50 && <p className="p-2 text-xs">First 50 matches; refine your search.</p>}
              </Command>
            </PopoverContent>
          </Popover>

          {vertical && (
            <Button
              variant="ghost"
              size="sm"
              className="h-8 px-2 text-muted-foreground"
              onClick={handleClearVertical}
              aria-label="Clear vertical"
              data-testid="button-clear-vertical"
            >
              <X className="w-3.5 h-3.5" />
            </Button>
          )}

          {activeVertical && (
            <Badge variant="secondary" className="text-xs" data-testid="badge-active-vertical">
              {activeVertical.label} context active
              {selectedContact && <span className="ml-1 opacity-70">· {selectedContact.firstName} {selectedContact.lastName}{selectedContact.companyName ? ` — ${selectedContact.companyName}` : ""}</span>}
            </Badge>
          )}
        </div>
      </div>

      <Card className="flex-1 flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {activeDept && (
              <>
                <Badge variant="secondary" data-testid="badge-active-dept">
                  {activeDept.label} Advisor
                </Badge>
                <span className="text-xs text-muted-foreground">{activeDept.description}</span>
              </>
            )}
          </div>
          {messages.length > 0 && (
            <Button variant="ghost" size="sm" onClick={handleClear} data-testid="button-clear-chat">
              Clear
            </Button>
          )}
        </div>

        {department === "sales" && (
          <section className="border-b px-4 py-3" aria-label="Sales call guidance">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">Help during a call</p>
              <DashboardLink className="text-xs font-medium text-primary underline underline-offset-2" href="/dashboard/training?tab=scripts">View all scripts</DashboardLink>
            </div>
            <div className="flex flex-wrap gap-2">
              {SALES_CALL_PROMPTS.map(([label, prompt]) => (
                <Button
                  key={label}
                  variant="outline"
                  size="sm"
                  disabled={isLoading || capability.blocked || (!!selectedContactId && !exactContact.isSuccess)}
                  onClick={() => void handleSend(prompt)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </section>
        )}

        <ScrollArea className="flex-1 p-4">
          {messages.length === 0 && (
            <div className="h-full min-h-[300px] flex flex-col items-center justify-center text-center text-muted-foreground" data-testid="chat-empty-state">
              <div className="w-14 h-14 rounded-md bg-primary/10 flex items-center justify-center mb-4">
                <Bot className="w-7 h-7 text-primary" />
              </div>
              <p className="font-medium text-foreground mb-1">Ask me anything about Liberty Bancard operations</p>
              <p className="text-sm max-w-md">
                {activeVertical
                  ? `Using ${activeVertical.label} as the industry context.`
                  : `I can help with ${activeDept?.description.toLowerCase()}. Select a department above, choose a vertical for industry-specific advice, or load context from a tagged contact.`
                }
              </p>
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-2 max-w-lg">
                {verticalSuggestions.length > 0 ? (
                  verticalSuggestions.map(([label, prompt], i) => (
                    <Button
                      key={i}
                      variant="outline"
                      size="sm"
                      onClick={() => setInputValue(prompt)}
                      data-testid={`button-suggestion-${i + 1}`}
                    >
                      {label}
                    </Button>
                  ))
                ) : (
                  <>
                    {department === "sales" && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("Draft a follow-up email for a merchant who uploaded their statement yesterday")} data-testid="button-suggestion-1">Draft follow-up email</Button>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("What offer path should I recommend for a restaurant doing $30K monthly volume?")} data-testid="button-suggestion-2">Recommend offer path</Button>
                      </>
                    )}
                    {department === "support" && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("A merchant says their deposit amount doesn't match. What should I check?")} data-testid="button-suggestion-1">Deposit mismatch help</Button>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("How should I handle a chargeback dispute for a merchant?")} data-testid="button-suggestion-2">Chargeback guidance</Button>
                      </>
                    )}
                    {department === "onboarding" && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("Generate a go-live checklist for a new merchant with a Liberty Smart Terminal")} data-testid="button-suggestion-1">Go-live checklist</Button>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("What documents do I need for underwriting a medical practice?")} data-testid="button-suggestion-2">Underwriting docs</Button>
                      </>
                    )}
                    {department === "compliance" && (
                      <>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("Review this email draft for compliance issues: 'We guarantee you'll save 30% on processing fees immediately.'")} data-testid="button-suggestion-1">Review email copy</Button>
                        <Button variant="outline" size="sm" onClick={() => setInputValue("What disclaimer language do I need for a surcharge program?")} data-testid="button-suggestion-2">Surcharge disclaimers</Button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={cn("flex mb-4 gap-3", msg.role === "user" ? "justify-end" : "justify-start")} data-testid={`message-${msg.role}-${i}`}>
              {msg.role === "assistant" && (
                <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-1">
                  <Bot className="w-4 h-4 text-primary" />
                </div>
              )}
              <div className={cn(
                "max-w-[80%] rounded-md px-4 py-3 text-sm leading-relaxed",
                msg.role === "user"
                  ? "bg-primary text-primary-foreground"
                  : "bg-muted text-foreground"
              )}>
                <div className="whitespace-pre-wrap">{msg.content}</div>
                {!!msg.references?.length && (
                  <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-2">
                    {msg.references.map(({ title, href }) => (
                      <li key={href}>
                        <a className="font-medium text-primary underline underline-offset-4" href={href} target="_blank" rel="noopener noreferrer">
                          {title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              {msg.role === "user" && (
                <div className="w-8 h-8 rounded-md bg-accent/10 flex items-center justify-center flex-shrink-0 mt-1">
                  <User className="w-4 h-4 text-accent" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex mb-4 gap-3 justify-start" data-testid="chat-loading">
              <div className="w-8 h-8 rounded-md bg-primary/10 flex items-center justify-center flex-shrink-0 mt-1">
                <Bot className="w-4 h-4 text-primary" />
              </div>
              <div className="bg-muted rounded-md px-4 py-3 flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                Thinking...
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </ScrollArea>

        {selectedContactId && exactContact.isError && <CrmDataState state="unavailable" message="Selected contact unavailable or denied." onRetry={() => exactContact.refetch()} />}
        {capability.blocked && <p role="status" className="px-4 py-2 text-sm" data-testid="chat-capability-reason">{capability.reason}</p>}
        <div className="p-4 border-t flex items-center gap-2">
          <Input
            aria-label="Message for the advisor"
            value={inputValue}
            onChange={(e) => setInputValue(e.target.value)}
            placeholder={activeVertical ? `Ask the ${activeDept?.label || ''} advisor about ${activeVertical.label}...` : `Ask the ${activeDept?.label || ''} advisor...`}
            onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSend()}
            disabled={isLoading}
            className="flex-1"
            data-testid="input-chat-message"
          />
          <Button
            onClick={() => void handleSend()}
            size="icon"
            aria-label="Send message"
            disabled={!inputValue.trim() || isLoading || capability.blocked || (!!selectedContactId && !exactContact.isSuccess)}
            data-testid="button-send-message"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>

        <div className="px-4 pb-2">
          <p className="text-xs text-muted-foreground text-center">
            AI-generated guidance only. Eligibility, underwriting, card brand rules, and applicable laws apply. No savings claims without statement review. Not legal or tax advice.
          </p>
        </div>
      </Card>
    </CrmPage>
  );
}
