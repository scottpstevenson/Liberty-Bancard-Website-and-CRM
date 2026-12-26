import { MobilePanel } from "@/components/crm/MobileWorkspace";
import {companyOrigin} from "@/lib/company-return";
import {actorIdentity} from "@/lib/queryClient";
import { readDeadline } from "@/lib/read-deadline";
import { ApiRequestError, describeReadError } from "@/lib/api-error";
import { useState, useEffect, useRef } from "react"
import { libertyNavigation } from "@/lib/liberty-navigation";
import { useAuth } from "@/hooks/use-auth";
import { useLocation } from "wouter"
import { Input } from "@/components/ui/input"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { MapPin, MessageSquare, CreditCard, Building2, Search, Users, TrendingUp, Ticket, ClipboardList, Target, Loader2, SlidersHorizontal, X, Inbox, ArrowLeft, UserPlus } from "lucide-react"

interface SearchResult {
  type: string;
  id: number|string;
  title: string;
  subtitle: string;
  href: string;
}

interface AdvancedResults {
  contacts: any[];
  deals: any[];
  tickets: any[];
  tasks: any[];
}

const typeIcons: Record<string, typeof Users> = {
  company: Building2,
  location: MapPin,
  conversation: MessageSquare,
  mid: CreditCard,
  contact: Users,
  deal: TrendingUp,
  ticket: Ticket,
  task: ClipboardList,
  prospect: Target,
  request: Inbox,
};

const typeLabels: Record<string, string> = {
  tool: "Tools", "shared record": "Shared with me", company: "Companies", contact: "People", deal: "Deals", request: "Requests",
  ticket: "Tickets", task: "Tasks", prospect: "Leads", location: "Locations", conversation: "Conversations", mid: "MIDs",
  contacts: "People", deals: "Deals", tickets: "Tickets", tasks: "Tasks",
};

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export default function UniversalSearch() {
  const [, setLocation] = useLocation();
  const {user}=useAuth();
  const searchActor=JSON.stringify([actorIdentity(user),user?.authEpoch]);
  const [query, setQuery] = useState("");
  const [searchRefresh,setSearchRefresh]=useState(0);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchFailed, setSearchFailed] = useState<string | null>(null);
  /** Types with more matches than shown, and the one type opened with "See all". */
  const [moreTypes, setMoreTypes] = useState<string[]>([]);
  const [onlyType, setOnlyType] = useState<string | null>(null);
  const [close, setClose] = useState(false);
  const [coverageNote, setCoverageNote] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // #239 — Recent searches persisted in localStorage
  const RECENT_KEY = "lb_recent_searches:"+(user?.id??"anonymous");
  const MAX_RECENT = 8;
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; }
  });
  const saveRecentSearch = (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || trimmed.length < 2 || /^\d{8,}$/.test(trimmed)) return;
    // Written straight away: opening a result replaces this header before a state update would run.
    const next = [trimmed, ...recentSearches.filter(s => s !== trimmed)].slice(0, MAX_RECENT);
    try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch {}
    setRecentSearches(next);
  };
  const clearRecentSearches = () => {
    setRecentSearches([]);
    try { localStorage.removeItem(RECENT_KEY); } catch {}
  };
  const [advancedResults, setAdvancedResults] = useState<AdvancedResults | null>(null);
  const [advancedLoading, setAdvancedLoading] = useState(false);
  const [advancedProblem, setAdvancedProblem] = useState<string | null>(null);
  const [advancedShown, setAdvancedShown] = useState<string | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const advancedTrigger = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const advancedAbortRef=useRef<AbortController|null>(null);
  const listboxId = "search-results-listbox";

  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [tags, setTags] = useState("");
  const [entityType, setEntityType] = useState("all");

  useEffect(()=>{
    abortRef.current?.abort();advancedAbortRef.current?.abort();
    setResults([]);setAdvancedResults(null);setIsOpen(false);setSelectedIndex(-1);setAdvancedLoading(false);
    try{setRecentSearches(JSON.parse(localStorage.getItem(RECENT_KEY)||"[]"))}catch{setRecentSearches([])}
  },[searchActor]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    setResults([]);setIsOpen(false);setSelectedIndex(-1);setCoverageNote(null);setIsLoading(false);setSearchFailed(null);setMoreTypes([]);
    if (showAdvanced) return;
    if (!query.trim()) {
      setResults([]);
      setIsOpen(false);
      setSelectedIndex(-1);
      return;
    }

    const timer = setTimeout(async () => {
      if (abortRef.current) {
        abortRef.current.abort();
      }
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}${onlyType ? `&type=${encodeURIComponent(onlyType)}` : ""}`, {
          signal: readDeadline(controller.signal, 10_000),
          credentials: "include",
        });
        if (!response.ok) throw new ApiRequestError(response.status, await response.text());
        const data = await response.json();
        if (controller.signal.aborted) return;
        setSearchFailed(null);
        setClose(data.close === true);
        setMoreTypes(Array.isArray(data.more) ? data.more : []);
        setCoverageNote(typeof data.coverage?.note === "string" ? data.coverage.note : null);
        if (controller.signal.aborted) return;
        const tools=onlyType?[]:libertyNavigation(user?.role??"").flatMap(a=>a.items.map(item=>({...item,area:a.name})))
          .filter(item=>(item.area+" "+item.label).toLowerCase().includes(query.trim().toLowerCase())).slice(0,5)
          .map((item,index)=>({id:-1-index,type:"tool",title:item.label,subtitle:item.area,href:item.href}));
        setResults([...tools,...(data.results || [])]);
        setSelectedIndex(-1);
        setIsOpen(true);
      } catch (err: unknown) {
        if (!controller.signal.aborted) {
          // A failed search is not "no results": say so.
          setResults([]);
          setSearchFailed(describeReadError(err, "Search").message);
          setIsOpen(true);
        }
      } finally {
        if(!controller.signal.aborted)setIsLoading(false);
      }
    }, onlyType ? 0 : 300);

    return () => {clearTimeout(timer);abortRef.current?.abort()};
  }, [query, showAdvanced,searchActor,searchRefresh,onlyType]);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        abortRef.current?.abort();setResults([]);setSelectedIndex(-1);
        setIsOpen(false);
        if (!showAdvanced) setShowAdvanced(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showAdvanced]);

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      abortRef.current?.abort();setResults([]);
      setIsOpen(false);
      setShowAdvanced(false);
      setSelectedIndex(-1);
      return;
    }

    if (!isOpen || flatResults.length === 0 || showAdvanced) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setSelectedIndex(prev => Math.min(prev + 1, flatResults.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setSelectedIndex(prev => Math.max(prev - 1, -1));
    } else if (e.key === "Enter" && selectedIndex >= 0) {
      e.preventDefault();
      const result = flatResults[selectedIndex];
      handleResultClick(result.href);
    }
  }

  function handleResultClick(href: string, state: Record<string, unknown> = {}) {
    // #239 — persist the search query as a recent search
    saveRecentSearch(query);
    setIsOpen(false);
    setShowAdvanced(false);
    setQuery("");
    setSelectedIndex(-1);
    setOnlyType(null);
    setLocation(href, href.startsWith("/dashboard/companies/") ? {state:companyOrigin()} : {state});
  }

  async function handleAdvancedSearch() {
    advancedAbortRef.current?.abort();
    if (dateFrom && dateTo && dateTo < dateFrom) {
      setAdvancedLoading(false);setAdvancedResults(null);
      setAdvancedProblem("Created to is earlier than Created from. Change one of the dates.");
      return;
    }
    const controller=new AbortController();advancedAbortRef.current=controller;
    setAdvancedLoading(true);setAdvancedProblem(null);setAdvancedShown(null);
    try {
      const params = new URLSearchParams();
      if (query) params.set("q", query);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);
      if (assignedTo) params.set("assignedTo", assignedTo);
      if (tags) params.set("tags", tags);
      if (entityType && entityType !== "all") params.set("entityType", entityType);

      const res = await fetch(`/api/search/advanced?${params.toString()}`, { credentials: "include",signal:readDeadline(controller.signal, 10_000) });
      if (!res.ok) throw new ApiRequestError(res.status, await res.text());
      const data = await res.json();
      if(!controller.signal.aborted)setAdvancedResults(data);
    } catch (error) {
      if(!controller.signal.aborted){setAdvancedResults(null);setAdvancedProblem(describeReadError(error,"Search").message);}
    } finally {
      if(!controller.signal.aborted)setAdvancedLoading(false);
    }
  }

  /** Closing keeps the filters and results, so opening it again continues where the person stopped. */
  function closeAdvanced() {
    setShowAdvanced(false);
  }

  function clearAdvanced() {
    advancedAbortRef.current?.abort();setAdvancedLoading(false);setAdvancedProblem(null);
    setDateFrom("");
    setDateTo("");
    setAssignedTo("");
    setTags("");
    setEntityType("all");
    setAdvancedResults(null);
  }

  function getAdvancedResultHref(type: string, item: any): string {
    switch (type) {
      case "contacts": return `/dashboard/contacts/${item.id}`;
      case "deals": return `/dashboard/pipeline?id=${item.id}`;
      case "tickets": return `/dashboard/support-hub?tab=tickets&id=${item.id}`;
      case "tasks": return `/dashboard/tasks-appointments?tab=tasks&taskId=${item.id}`;
      default: return "/dashboard";
    }
  }

  function getAdvancedResultTitle(type: string, item: any): string {
    switch (type) {
      case "contacts": return [item.firstName, item.lastName].filter(Boolean).join(" ") || item.companyName || item.email || "Unnamed contact";
      case "deals": return `${item.name || item.business || `Deal #${item.id}`}${item.stage ? `, ${item.stage}` : ""}`;
      case "tickets": return item.subject;
      case "tasks": return item.title;
      default: return `#${item.id}`;
    }
  }

  const grouped = results.reduce<Record<string, SearchResult[]>>((acc, item) => {
    if (!acc[item.type]) acc[item.type] = [];
    acc[item.type].push(item);
    return acc;
  }, {});

  const flatResults = Object.values(grouped).flat();

  const totalAdvancedResults = advancedResults
    ? (advancedResults.contacts?.length || 0) + (advancedResults.deals?.length || 0) + (advancedResults.tickets?.length || 0) + (advancedResults.tasks?.length || 0)
    : 0;

  const advancedTypeIcons: Record<string, typeof Users> = {
    contacts: Users,
    deals: TrendingUp,
    tickets: Ticket,
    tasks: ClipboardList,
  };

  const activeFilters = [dateFrom, dateTo, assignedTo, tags, entityType === "all" ? "" : entityType].filter((value) => value.trim()).length;

  const shortcutHint = isMac ? "⌘K" : "Ctrl+K";

  return (
    <div ref={containerRef} className="relative min-w-0 max-w-[42vw] sm:max-w-sm" onKeyDown={handleKeyDown}>
      <div className="relative flex items-center gap-1 min-w-0">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input
            ref={inputRef}
            data-testid="input-universal-search"
            placeholder="Search the CRM…"
            value={query}
            onChange={(e) => {setOnlyType(null);setQuery(e.target.value)}}
            onFocus={()=>{if(query.trim())setSearchRefresh(value=>value+1);else setIsOpen(true)}}
            className="pl-8 pr-14 min-w-0"
            aria-label="Search people, companies, deals, requests, messages and work"
            aria-autocomplete="list"
            aria-controls={isOpen && !showAdvanced ? listboxId : undefined}
            aria-activedescendant={selectedIndex >= 0 ? `search-result-item-${selectedIndex}` : undefined}
            aria-expanded={isOpen && !showAdvanced}
            role="combobox"
          />
          {isLoading && (
            <Loader2 className="absolute right-8 top-1/2 -translate-y-1/2 w-4 h-4 animate-spin text-muted-foreground" />
          )}
          {!isLoading && (
            <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground/60 pointer-events-none hidden sm:block">
              {shortcutHint}
            </span>
          )}
        </div>
        <Button
          variant={showAdvanced ? "default" : "ghost"}
          size="icon"
          aria-label={activeFilters ? `Advanced search, ${activeFilters} ${activeFilters === 1 ? "filter" : "filters"} set` : "Advanced search"}
          onClick={() => { setShowAdvanced(!showAdvanced); setIsOpen(false); }}
          ref={advancedTrigger} aria-expanded={showAdvanced} data-testid="button-advanced-search"
        >
          <SlidersHorizontal className="w-4 h-4" />
        </Button>
      </div>

      {showAdvanced && (
        <MobilePanel trigger={advancedTrigger} title="Advanced search" close={closeAdvanced}>
        <Card
          data-testid="panel-advanced-search"
          className="absolute top-full left-0 right-0 mt-1 z-50 p-4 space-y-3"
          style={{ minWidth: 0 }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="mr-auto text-sm font-medium">Advanced search</span>
            {activeFilters > 0 && <Button variant="ghost" size="sm" className="min-h-11 md:min-h-9" onClick={clearAdvanced} data-testid="button-clear-advanced">Clear filters</Button>}
            <Button variant="ghost" size="icon" aria-label="Close advanced search" onClick={closeAdvanced} data-testid="button-close-advanced">
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="advanced-date-from" className="text-xs">Created from</Label>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                id="advanced-date-from" data-testid="input-advanced-date-from"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="advanced-date-to" className="text-xs">Created to</Label>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                id="advanced-date-to" data-testid="input-advanced-date-to"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="advanced-assigned-to" className="text-xs">Owner</Label>
            <Input
              placeholder="Name or email"
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              id="advanced-assigned-to" data-testid="input-advanced-assigned-to"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="advanced-tags" className="text-xs">Tags, separated by commas</Label>
            <Input
              placeholder="e.g. vip, high-value"
              value={tags}
              onChange={(e) => setTags(e.target.value)}
              id="advanced-tags" data-testid="input-advanced-tags"
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="advanced-entity-type" className="text-xs">Type</Label>
            <Select value={entityType} onValueChange={setEntityType}>
              <SelectTrigger id="advanced-entity-type" data-testid="select-advanced-entity-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="z-[110]">
                <SelectItem value="all">All types</SelectItem>
                <SelectItem value="contact">People</SelectItem>
                <SelectItem value="deal">Deals</SelectItem>
                <SelectItem value="ticket">Tickets</SelectItem>
                <SelectItem value="task">Tasks</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            className="w-full gap-2"
            onClick={handleAdvancedSearch}
            disabled={advancedLoading}
            data-testid="button-run-advanced-search"
          >
            {advancedLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            Search
          </Button>

          {advancedProblem && <p role="alert" className="border-t pt-3 text-sm" data-testid="text-advanced-problem">{advancedProblem}</p>}

          {advancedResults && (
            <div className="border-t pt-3 max-h-60 overflow-auto" data-testid="advanced-search-results">
              {totalAdvancedResults === 0 ? (
                <div className="text-sm text-muted-foreground text-center py-4" data-testid="text-no-advanced-results">
                  Nothing matches these filters.
                </div>
              ) : (
                Object.entries(advancedResults).map(([type, items]) => {
                  if (!items || items.length === 0) return null;
                  const Icon = advancedTypeIcons[type] || Search;
                  return (
                    <div key={type} data-testid={`advanced-results-group-${type}`}>
                      <div className="px-1 py-1.5 text-xs font-medium text-muted-foreground">
                        {typeLabels[type] ?? type} ({items.length === 50 ? "first 50" : items.length})
                      </div>
                      {items.slice(0, advancedShown === type ? undefined : 10).map((item: any) => (
                        <button
                          key={`${type}-${item.id}`}
                          data-testid={`advanced-result-${type}-${item.id}`}
                          onClick={() => handleResultClick(getAdvancedResultHref(type, item))}
                          className="w-full flex min-h-11 items-center gap-3 px-1 py-1.5 text-left hover-elevate rounded-md md:min-h-0"
                        >
                          <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{getAdvancedResultTitle(type, item)}</div><div className="text-xs text-muted-foreground line-clamp-2" title={item.preview?.summary}>{item.preview?.summary}</div>
                          </div>
                        </button>
                      ))}
                      {items.length > 10 && advancedShown !== type && (
                        <Button variant="ghost" size="sm" className="min-h-11 w-full md:min-h-9" onClick={() => setAdvancedShown(type)} data-testid={`button-advanced-see-all-${type}`}>See all {items.length}</Button>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </Card>
        </MobilePanel>
      )}

      {/* #239 — Show recent searches when query is empty and input is focused */}
      {isOpen && !showAdvanced && !query.trim() && recentSearches.length > 0 && (
        <Card
          data-testid="dropdown-recent-searches"
          className="absolute top-full left-0 right-0 mt-1 max-h-64 overflow-auto z-50"
        >
          <div className="py-1">
            <div className="flex items-center justify-between px-3 py-1.5">
              <span className="text-xs font-medium text-muted-foreground">Recent</span>
              <button
                className="-my-1.5 min-h-11 px-2 text-xs text-muted-foreground hover:text-foreground md:min-h-8"
                onClick={clearRecentSearches}
                data-testid="button-clear-recent-searches"
              >
                Clear
              </button>
            </div>
            {recentSearches.map((q) => (
              <button
                key={q}
                data-testid={`recent-search-${q.replace(/\s+/g, "-")}`}
                onClick={() => { setQuery(q); setIsOpen(true); }}
                className="w-full flex min-h-11 items-center gap-3 px-3 py-2 text-left hover:bg-muted md:min-h-9"
              >
                <Search className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                <span className="text-sm truncate">{q}</span>
              </button>
            ))}
          </div>
        </Card>
      )}

      {isOpen && !showAdvanced && query.trim() && (
        <Card
          data-testid="dropdown-search-results"
          className="absolute top-full left-0 right-0 mt-1 max-h-[min(32rem,70vh)] overflow-auto z-50"
          id={listboxId}
          role="listbox"
          aria-label="Search results"
        >
          {onlyType && (
            <Button variant="ghost" size="sm" className="min-h-11 w-full justify-start gap-2 md:min-h-9" onClick={() => setOnlyType(null)} data-testid="button-search-back">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />All results
            </Button>
          )}
          {results.length === 0 ? (
            <div
              data-testid="text-no-results"
              className="p-4 text-sm text-muted-foreground text-center"
            >
              {searchFailed ?? "Nothing matches that search."}
              {!searchFailed && coverageNote && <span className="block mt-1 text-xs" data-testid="text-search-coverage">{coverageNote}</span>}
              {!searchFailed && !isLoading && ["admin", "manager", "agent"].includes(user?.role ?? "") && (
                <Button variant="outline" className="mt-3 min-h-11 max-w-full md:min-h-9" onClick={() => { const typed = query.trim(); handleResultClick("/dashboard/contacts-leads?tab=people&create=contact", { newContact: typed }); }} data-testid="button-search-add-contact">
                  <UserPlus className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="truncate">Add “{query.trim()}” as a contact</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="py-1">
              {close && <p className="px-3 py-2 text-sm" data-testid="text-search-close">Nothing matches exactly. These are close spellings.</p>}
              {(() => {
                let globalIndex = 0;
                return Object.entries(grouped).map(([type, items]) => (
                  <div key={type}>
                    <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground">
                      {typeLabels[type] ?? type}
                    </div>
                    {items.map((item) => {
                      const currentIndex = globalIndex++;
                      const isSelected = currentIndex === selectedIndex;
                      const Icon = typeIcons[item.type] || Search;
                      return (
                        <button
                          key={`${item.type}-${item.id}`}
                          id={`search-result-item-${currentIndex}`}
                          data-testid={`search-result-${item.type}-${item.id}`}
                          onClick={() => handleResultClick(item.href)}
                          className={`w-full flex items-center gap-3 px-3 py-2 text-left hover-elevate ${isSelected ? "bg-muted" : ""}`}
                          role="option"
                          aria-selected={isSelected}
                        >
                          <Icon className="w-4 h-4 shrink-0 text-muted-foreground" />
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{item.title}</div>
                            <div className="text-xs text-muted-foreground line-clamp-2" title={item.subtitle}>{item.subtitle}</div>
                          </div>
                        </button>
                      );
                    })}
                    {!onlyType && moreTypes.includes(type) && (
                      <Button variant="ghost" size="sm" className="min-h-11 w-full justify-start px-3 md:min-h-9" onClick={() => { setOnlyType(type); inputRef.current?.focus(); }} data-testid={`button-search-see-all-${type.replace(/\s+/g, "-")}`}>
                        See all {(typeLabels[type] ?? type).toLowerCase().replace("mids", "MIDs")}
                      </Button>
                    )}
                  </div>
                ));
              })()}
              {onlyType && moreTypes.length > 0 && coverageNote && <p className="px-3 py-2 text-xs text-muted-foreground" data-testid="text-search-coverage">{coverageNote}</p>}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
