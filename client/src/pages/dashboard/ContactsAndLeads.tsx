import { Link, useLocation, useSearch, Redirect } from "wouter";
import { useEffect, useState } from "react";

import { useAuth } from "@/hooks/use-auth";
import { DirectoryPanel } from "@/components/crm/Directory";
import { useCompanySearch } from "@/hooks/use-company-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function Companies(){
  const [query,setQuery]=useState("");
  const result=useCompanySearch({enabled:true,query});
  return <section className="space-y-4">
    <div className="flex flex-wrap justify-between gap-3"><h1>Companies</h1>
    <Input type="search" aria-label="Search companies" className="max-w-sm" placeholder="Legal name or DBA" maxLength={100}
      value={query} onChange={event=>setQuery(event.target.value)}/></div>
    {result.status==="error"?<div role="alert">Company search unavailable. <Button onClick={result.retry}>Retry</Button></div>:
    result.status!=="ready"?<p role="status">Finding companies…</p>:<>
      <p role="status">{result.total===0?"No matching companies":result.total+" companies"}</p>
      <div className="divide-y rounded-lg border bg-card">{result.items.map(item=>
        <Link className="flex min-h-12 items-center justify-between gap-4 px-4 hover:bg-muted" key={item.id} href={"/dashboard/companies/"+item.id}>
          <strong>{item.legalName}</strong><span className="text-sm text-muted-foreground">{item.dba} · #{item.id}</span></Link>)}</div>
      {result.hasMore&&<Button variant="outline" disabled={result.loadingMore} onClick={result.loadMore}>{result.moreError?"Retry loading":"Load more"}</Button>}
    </>}
  </section>;
}

import ContactsPage from "./Contacts";
import LeadsPage from "./Leads";
import { destinationUrl, safeParams, safeContextKeys, peopleHubState } from "@/lib/crm-destination-state";

/**
 * Contacts & Leads — unified tabbed view
 * Tab "people"  → existing Contacts page
 * Tab "leads"   → revenue leads
 *
 * URL: /dashboard/contacts-leads?tab=people|leads
 * /dashboard/contacts redirects here with the correct tab pre-selected.
 * Prospect staging/import now lives under Lead Ops → Source Prospects
 * (/dashboard/lead-ops?tab=prospects); any deep link to the old
 * "prospect-staging" tab here is redirected there (see App.tsx).
 */
export default function ContactsAndLeads() {
  const search = useSearch();
  const [, navigate] = useLocation();

  const {user}=useAuth();
  const state = peopleHubState(search);

  // The old "prospect-staging" deep link now lives under Lead Ops → Source
  // Prospects; redirect explicitly instead of silently falling back to People (#1957).
  const tab = state.value;
  useEffect(() => {
    const params=new URLSearchParams(search);
    if(!state.issues.length && params.getAll("tab").length>1){
      params.set("tab",tab);
      navigate(destinationUrl("/dashboard/contacts-leads",params,window.location.hash),{replace:true});
    }
  },[search,tab,navigate,state.issues.length]);

  // All hooks run on both entrances; same-component history transitions cannot
  // change the hook count or mount People before resolving the staging alias.
  if (tab === "prospect-staging") {
    const next = safeParams(search, [...safeContextKeys, "search", "source", "page"]);
    next.set("tab", "prospects");
    return <Redirect to={destinationUrl("/dashboard/lead-ops", next, window.location.hash)} />;
  }

  if(tab==="directory") return user?.role==="admin" ? <DirectoryPanel/> : <p role="alert">Administrator access required.</p>;
  if(tab==="companies") return <Companies/>;
  if(tab==="leads") return <LeadsPage/>;
  return <>{state.issues[0] && <p role="status">{state.issues[0].reason}</p>}<ContactsPage/></>;
}
