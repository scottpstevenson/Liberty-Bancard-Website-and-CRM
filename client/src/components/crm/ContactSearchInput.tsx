import React, {useEffect, useRef, useState} from "react";
import {useLocation} from "wouter";
import {Input} from "@/components/ui/input";
import {destinationUrl} from "@/lib/crm-destination-state";

// Keep the draft local so each keystroke does not render the contact table and
// every row action. The URL remains authoritative once the debounce commits.
export function ContactSearchInput({searchTerm, peoplePath, search}: {
  searchTerm: string;
  peoplePath: string;
  search: string;
}) {
  const [, setLocation] = useLocation();
  const [searchDraft, setSearchTerm] = useState(searchTerm);
  const latestSearch = useRef(search);
  latestSearch.current = search;
  useEffect(() => { setSearchTerm(searchTerm); }, [searchTerm]);
  useEffect(() => {
    if (searchDraft === searchTerm) return;
    const timeout = setTimeout(() => {
      const next = new URLSearchParams(latestSearch.current);
      if (searchDraft) next.set("search", searchDraft); else next.delete("search");
      next.delete("offset");
      setLocation(destinationUrl(peoplePath, next, window.location.hash), { replace: true });
    }, 250);
    // Back or Forward can revisit the same committed term under different filters.
    // Discard the pending draft even when the term itself did not change.
    const onHistoryChange = () => {
      clearTimeout(timeout);
      setSearchTerm(new URLSearchParams(window.location.search).get("search") ?? "");
    };
    window.addEventListener("popstate", onHistoryChange);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("popstate", onHistoryChange);
    };
  }, [searchDraft, searchTerm, peoplePath, setLocation]);
  return <Input
    aria-label="Search contacts" placeholder="Search contacts…"
    className="pl-9"
    value={searchDraft}
    onChange={event => setSearchTerm(event.target.value)}
    data-testid="input-search-contacts"
  />;
}
