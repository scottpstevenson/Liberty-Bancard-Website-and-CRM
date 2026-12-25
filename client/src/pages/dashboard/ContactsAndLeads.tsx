import { Link, useLocation, useSearch, Redirect } from "wouter";
import { useEffect, useState } from "react";

import { useAuth } from "@/hooks/use-auth";
import { DirectoryPanel } from "@/components/crm/Directory";
import { useCompanySearch } from "@/hooks/use-company-search";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import CompanyDirectory from "./CompanyDirectory";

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

  if(tab==="directory") return user?.role==="admin" ? <DirectoryPanel/> : <p role="status" className="p-4 text-sm">Only an administrator can open the Directory. Contacts and Companies show the records you work with.</p>;
  if(tab==="companies") return <CompanyDirectory/>;
  if(tab==="leads") return <LeadsPage/>;
  return <>{state.issues[0] && <p role="status">{state.issues[0].reason}</p>}<ContactsPage/></>;
}
