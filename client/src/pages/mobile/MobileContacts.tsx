import { contactReach } from "@shared/contact-reach";
import { formatAge, formatPhone, plural } from "@shared/crm-format";
import { useState, useEffect } from "react";
import type { InfiniteData, QueryKey } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Search, Phone, MessageSquare, Plus, User } from "lucide-react";
import { trackPhoneCallClick } from "@/lib/analytics";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useContactsFacets } from "@/hooks/use-contacts";
import { useCrmInfiniteQuery } from "@/hooks/use-crm-infinite-query";
import { ContactCreateDrawer } from "@/components/crm/ContactCreateDrawer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileHeader, contactName } from "./mobile-parts";

type ContactPage = { data: any[] };
const PAGE_SIZE = 50;

/** The first page, kept on this phone for the person who read it, so the list still opens with no connection. */
const cacheKey = (actorId: string) => `mobile_contacts_cache_${actorId}`;
function getCached(actorId: string): ContactPage | null {
  try { return JSON.parse(localStorage.getItem(cacheKey(actorId)) || "null"); } catch { return null; }
}
function setCached(actorId: string, data: ContactPage) {
  // The old copy had no owner, so the next person to sign in on this phone could see it.
  try { localStorage.removeItem("mobile_contacts_cache"); localStorage.setItem(cacheKey(actorId), JSON.stringify(data)); } catch {}
}

function getInitials(first: string, last: string): string {
  return `${first?.[0] || ""}${last?.[0] || ""}`.toUpperCase();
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

export default function MobileContacts() {
  const [, setLocation] = useLocation();
  const { user } = useAuth();
  const [typed, setTyped] = useState("");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSearch(typed.trim()), 300); return () => clearTimeout(timer); }, [typed]);

  // The same people the desktop list and Home count. The search runs on the server, so it finds contacts that are not on screen yet.
  const list = useCrmInfiniteQuery<ContactPage, Error, InfiniteData<ContactPage>, QueryKey, number>({
    queryKey: ["/api/contacts", { mobileList: true, search }],
    initialPageParam: 0,
    queryFn: async ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String(pageParam), recordClass: "production", ...(search ? { search } : {}) });
      const page = await (await apiRequest("GET", `/api/contacts?${params}`, undefined, undefined, signal)).json();
      if (!Array.isArray(page?.data)) throw new Error("The contact list could not be read.");
      return page;
    },
    getNextPageParam: (last, pages) => last.data.length === PAGE_SIZE ? pages.length * PAGE_SIZE : undefined,
    staleTime: 60_000,
    retry: false,
  });
  const actorId = user?.id ?? "";
  const first = list.data?.pages[0];
  useEffect(() => { if (first && !search && actorId) setCached(actorId, first); }, [first, search, actorId]);
  const saved = !list.data && list.isError && !search && actorId ? getCached(actorId) : null;
  const contacts = list.data?.pages.flatMap((page) => page.data) ?? saved?.data ?? null;
  const total = useContactsFacets({ recordClass: "production", search: search || undefined }).data?.total;

  return (
    <div>
      <MobileHeader title="Contacts" action={<>
        {total !== undefined && <span className="text-sm text-muted-foreground" data-testid="text-contact-count">{search ? plural(total, "match", "matches") : total.toLocaleString("en-US")}</span>}
        <Button type="button" size="icon" className="h-11 w-11" aria-label="Add contact" data-testid="button-create-contact" onClick={() => setShowCreate(true)}><Plus className="h-4 w-4" aria-hidden="true" /></Button>
      </>}>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
          <Input data-testid="input-search-contacts" type="search" aria-label="Search contacts" className="pl-9" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Name, company, phone or email" />
        </div>
      </MobileHeader>

      {list.isError && (
        <p className="mx-4 mt-3 rounded-lg border p-3 text-sm" role="alert">
          {saved ? "No connection. Showing the contacts last saved on this phone." : "Contacts could not be loaded."}
          <button type="button" className="ml-2 min-h-11 font-medium underline" onClick={() => void list.refetch()}>Try again</button>
        </p>
      )}
      {contacts === null ? !list.isError && (
        <div className="space-y-2 p-4" role="status" aria-label="Loading contacts">{[1, 2, 3, 4, 5].map((n) => <div key={n} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div>
      ) : contacts.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <User className="mx-auto mb-3 h-10 w-10 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground" role="status">{search ? `No contact you can open matches "${search}".` : "You have no contacts yet. Add the first one, or ask a manager to assign some to you."}</p>
          {!search && <Button type="button" className="mt-4 min-h-11" onClick={() => setShowCreate(true)}>Add contact</Button>}
        </div>
      ) : (
        <ul className="divide-y bg-card">
          {contacts.map((contact: any) => {
            const name = contactName(contact);
            const detail = [contact.companyName !== name && contact.companyName, contact.companyName ? null : contact.email || (contact.phone && formatPhone(contact.phone))].filter(Boolean).join(", ");
            return (
              <li key={contact.id} data-testid={`card-contact-${contact.id}`} className="flex items-center gap-2 px-4 py-2">
                <button type="button" className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setLocation(`/mobile/contacts/${contact.id}`)}>
                  <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white ${avatarColor(`${contact.firstName}${contact.lastName}`)}`}>{getInitials(contact.firstName, contact.lastName) || name[0]?.toUpperCase()}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{name}</span>
                    {detail && <span className="block truncate text-xs text-muted-foreground">{detail}</span>}
                    <span className="block truncate text-xs text-muted-foreground">{[contact.status, contact.lastContactedAt ? `Contacted ${formatAge(contact.lastContactedAt).toLowerCase()} ago` : "Not contacted yet"].filter(Boolean).join(", ")}</span>
                    {contact.doNotContact && <span className="block text-xs font-medium text-destructive">Do not contact</span>}
                  </span>
                </button>
                {contact.phone && !contactReach(contact).call && (
                  <a aria-label={`Call ${name}`} data-testid={`link-call-${contact.id}`} href={`tel:${contact.phone}`} onClick={() => trackPhoneCallClick({ contactId: contact.id, sourcePage: "/mobile/contacts" })}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-primary active:bg-muted"><Phone className="h-4 w-4" aria-hidden="true" /></a>
                )}
                {contact.phone && !contactReach(contact).text && (
                  <a aria-label={`Text ${name}`} data-testid={`link-sms-${contact.id}`} href={`sms:${contact.phone}`}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border text-primary active:bg-muted"><MessageSquare className="h-4 w-4" aria-hidden="true" /></a>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {list.hasNextPage && contacts && (
        <div className="p-4"><Button type="button" variant="outline" className="min-h-11 w-full" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()} data-testid="button-more-contacts">
          {list.isFetchingNextPage ? "Loading…" : total === undefined ? "Show more" : `Show more (${contacts.length} of ${total.toLocaleString("en-US")})`}</Button></div>
      )}

      <ContactCreateDrawer open={showCreate} onOpenChange={setShowCreate} onCreated={({ id }) => setLocation(`/mobile/contacts/${id}`)} />
    </div>
  );
}
