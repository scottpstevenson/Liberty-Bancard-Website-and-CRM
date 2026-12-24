import type { Dispatch, SetStateAction } from "react";
import type { Contact } from "@shared/schema";
import { formatBusinessDate } from "@shared/crm-format";
import { Panel, textLink } from "./shared";

interface Props {
  contact: Contact;
  proxycurlConfigured: boolean;
  showLinkedinHistory: boolean;
  setShowLinkedinHistory: Dispatch<SetStateAction<boolean>>;
  enrichLinkedInMutation: { mutate: () => void; isPending: boolean };
}
type Lookup = { enrichedAt: string; fieldsUpdated?: string[]; connectionCount?: number; lastActivityDate?: string; title?: string; companyName?: string; activitySummary?: string | null };

/** "companyName" and "linkedin_title" as words. */
const fieldWords = (field: string) => field.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase().replace(/^linkedin /, "");
const factsOf = (lookup: Lookup) => [
  [lookup.title, lookup.companyName].filter(Boolean).join(" at "),
  typeof lookup.connectionCount === "number" ? `${lookup.connectionCount.toLocaleString("en-US")} connections` : "",
  lookup.lastActivityDate ? `last active ${lookup.lastActivityDate}` : "",
].filter(Boolean).join(", ");

/** Their profile link, and what earlier lookups found. New lookups are retired, so nothing here offers one. */
export function LinkedinEnrichmentSection({ contact, showLinkedinHistory, setShowLinkedinHistory }: Props) {
  if (!contact.linkedinUrl) return null;
  const extra = contact as Contact & { linkedinEnrichmentLog?: Lookup[] | null; linkedinEnrichedAt?: string | null };
  const lookups = extra.linkedinEnrichmentLog ?? [], latest = lookups[0], facts = latest ? factsOf(latest) : "";
  const safeLink = /^https?:\/\//i.test(contact.linkedinUrl) ? contact.linkedinUrl : null;
  return (
    <Panel title="LinkedIn" testId="section-linkedin-enrichment">
      {safeLink ? <a href={safeLink} target="_blank" rel="noopener noreferrer" className={`inline-flex min-h-11 items-center text-sm font-medium ${textLink}`} data-testid="link-linkedin-url">Open their LinkedIn profile</a>
        : <p className="break-all text-sm" data-testid="link-linkedin-url">{contact.linkedinUrl}</p>}
      {facts && <p className="break-words text-sm" data-testid="text-linkedin-title">{facts.charAt(0).toUpperCase() + facts.slice(1)}</p>}
      {latest?.activitySummary && <p className="mt-1 max-w-[70ch] break-words text-sm" data-testid="text-linkedin-activity-summary">{latest.activitySummary}</p>}
      <p className="mt-1 text-sm text-muted-foreground" data-testid={extra.linkedinEnrichedAt ? "badge-linkedin-enriched" : "badge-linkedin-never-enriched"}>
        {extra.linkedinEnrichedAt ? `Details last looked up ${formatBusinessDate(extra.linkedinEnrichedAt)}. ` : "We have not looked up any details from it. "}Automatic lookups are no longer available.</p>
      {lookups.length > 0 && <details className="mt-2 border-t text-sm" open={showLinkedinHistory} onToggle={event => { const open = event.currentTarget.open; if (open !== showLinkedinHistory) setShowLinkedinHistory(open); }}>
        <summary className="cursor-pointer py-3 font-medium" data-testid="button-toggle-linkedin-history">Earlier lookups ({lookups.length})</summary>
        <ul className="divide-y" data-testid="section-linkedin-history-list">{lookups.map((lookup, index) => <li key={index} className="space-y-1 py-3" data-testid={`card-linkedin-history-${index}`}>
          <p className="font-medium" data-testid={`text-linkedin-history-date-${index}`}>{formatBusinessDate(lookup.enrichedAt)}</p>
          {factsOf(lookup) && <p className="break-words">{factsOf(lookup)}</p>}
          <p className="break-words text-muted-foreground" data-testid={`text-linkedin-history-fields-${index}`}>{lookup.fieldsUpdated?.length ? `Filled in: ${lookup.fieldsUpdated.map(fieldWords).join(", ")}` : "Nothing new to fill in"}</p>
        </li>)}</ul>
      </details>}
    </Panel>
  );
}
