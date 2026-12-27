import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest, parseApiRequestError, queryClient } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { plural } from "@shared/crm-format";
import {
  NEW_REQUEST_REJECT_LABELS, NEW_REQUEST_REJECT_REASONS, type CompanySuggestion, type NewRequestCompanyChoice, type NewRequestDecision,
  type NewRequestPreview, type NewRequestPreviewPage, type NewRequestRejectReason, type NewRequestRow,
} from "@shared/new-requests";

export const NEW_REQUESTS_PATH = "/api/crm/new-requests";
const STAFF_PAGE = 25;
const AFFECTED = [NEW_REQUESTS_PATH, "/api/admin/meta-feedback/", "/api/deals", "/api/contacts", "/api/companies", "/api/lead-ops/inbound-requests", "/api/intake-center", "/api/crm/original-request", "/api/tasks"];
const MATCH_LABEL: Record<CompanySuggestion["match"], string> = { linked: "already linked", name: "same name", website: "same website" };
const selectClass = "block min-h-11 w-full rounded-md border bg-background px-3 text-base md:min-h-9 md:text-sm";

/** A decision moves a lead between several lists, so each of them reads again. */
export const refreshRequestLists = () => queryClient.invalidateQueries({
  predicate: (query) => typeof query.queryKey[0] === "string" && AFFECTED.some((path) => (query.queryKey[0] as string).startsWith(path)),
});
export const requestName = (row: Pick<NewRequestRow, "businessName" | "contactName" | "shortRef">) => row.businessName ?? row.contactName ?? `Request ${row.shortRef}`;
const errorText = (error: unknown, fallback: string) => (error instanceof Error ? parseApiRequestError(error.message).reason : undefined) ?? fallback;

/** One command key per request for as long as the form is open, so pressing the button again can never decide twice. */
function useCommandKeys() {
  const keys = useRef(new Map<string, string>());
  return (id: string) => {
    if (!keys.current.has(id)) keys.current.set(id, crypto.randomUUID());
    return keys.current.get(id)!;
  };
}

type Staff = { id: string; name: string; email: string; role: string };
function OwnerPicker({ value, onChange }: { value: string; onChange: (email: string, name?: string) => void }) {
  const id = useId();
  const [search, setSearch] = useState("");
  const [settled, setSettled] = useState("");
  useEffect(() => { const timer = setTimeout(() => setSettled(search.trim()), 250); return () => clearTimeout(timer); }, [search]);
  const staff = useCrmQuery<Staff[]>({
    queryKey: ["/api/records/staff", settled, "owner"],
    queryFn: async ({ signal }) => (await apiRequest("GET", `/api/records/staff?${new URLSearchParams({ q: settled })}`, undefined, undefined, signal)).json(),
  });
  const people = staff.data ?? [];
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Owner</Label>
      {(settled || people.length >= STAFF_PAGE) && <Input aria-label="Search staff" placeholder="Search staff by name or email" maxLength={100} value={search} onChange={(event) => setSearch(event.target.value)} />}
      <select id={id} required className={selectClass} value={value} onChange={(event) => onChange(event.target.value, people.find((person) => person.email === event.target.value)?.name)} data-testid="select-new-request-owner">
        <option value="">{staff.isLoading ? "Loading staff…" : "Choose an owner"}</option>
        {value && !people.some((person) => person.email === value) && <option value={value}>{value}</option>}
        {people.map((person) => <option key={person.id} value={person.email}>{person.name && person.name !== person.email ? `${person.name} (${person.email})` : person.email}</option>)}
      </select>
      {staff.isError && <p role="alert" className="text-sm text-destructive">Staff could not be loaded. <button type="button" className="underline" onClick={() => void staff.refetch()}>Try again</button></p>}
    </div>
  );
}

const choiceKey = (company: CompanySuggestion) => `existing:${company.id}`;
/** Starting point only: an exact match is offered first, a new company second, and nothing is assumed for probable spam. */
function firstChoice(item: NewRequestPreview): string {
  if (item.companies.some((company) => company.match === "linked")) return "none";
  const named = item.companies.filter((company) => company.match === "name");
  if (named.length === 1) return choiceKey(named[0]);
  return item.companies.length || !item.row?.businessName || item.row.likelySpam ? "none" : "create";
}

function CompanyPicker({ item, value, newName, onChange, onName }: {
  item: NewRequestPreview; value: string; newName: string; onChange: (value: string) => void; onName: (value: string) => void;
}) {
  const id = useId();
  const linked = item.companies.find((company) => company.match === "linked");
  if (linked) return <p className="text-sm">Company: <span className="font-medium">{linked.name}</span> (already linked)</p>;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>Company</Label>
      <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
        {item.companies.map((company) => <option key={company.id} value={choiceKey(company)}>Link to {company.name} ({MATCH_LABEL[company.match]})</option>)}
        <option value="create">Create a new company</option>
        <option value="none">Do not link a company now</option>
      </select>
      {value === "create" && <Input aria-label="New company name" required minLength={2} maxLength={200} value={newName} onChange={(event) => onName(event.target.value)} />}
    </div>
  );
}

const ApprovalFooter = ({ onCancel, busy, disabled, label, destructive = false }: { onCancel?: () => void; busy: boolean; disabled: boolean; label: string; destructive?: boolean }) => (
  <div className="flex shrink-0 justify-end gap-2 border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
    {onCancel && <Button type="button" variant="outline" className="min-h-11 md:min-h-9" disabled={busy} onClick={onCancel}>Cancel</Button>}
    <Button type="submit" variant={destructive ? "destructive" : "default"} className="min-h-11 md:min-h-9" disabled={disabled || busy} data-testid="button-new-request-confirm">{busy ? "Saving…" : label}</Button>
  </div>
);

/** Preview, owner and company for one request or a reviewed selection. Each request is its own approval on the server. */
export function ApproveRequestsForm({ ids, onDone, onCancel }: { ids: readonly string[]; onDone: (message: string) => void; onCancel?: () => void }) {
  const preview = useCrmQuery<NewRequestPreviewPage>({
    queryKey: [`${NEW_REQUESTS_PATH}/preview`, ids.join(",")], staleTime: 0, refetchOnWindowFocus: false,
    queryFn: async ({ signal }) => (await apiRequest("POST", `${NEW_REQUESTS_PATH}/preview`, { ids }, undefined, signal)).json(),
  });
  const [chosenOwner, setOwner] = useState<string | null>(null);
  const [ownerName, setOwnerName] = useState<string | undefined>();
  const [sharing,setSharing] = useState<Record<string,boolean>>({});
  const [choices, setChoices] = useState<Record<string, string>>({});
  const [names, setNames] = useState<Record<string, string>>({});
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [approved, setApproved] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const commandKey = useCommandKeys();
  if (preview.isLoading) return <div className="space-y-3 p-5" role="status" aria-label="Loading requests"><Skeleton className="h-10" /><Skeleton className="h-24" /></div>;
  if (preview.isError || !preview.data) return <div className="space-y-3 p-5" role="alert"><p className="text-sm">These requests could not be loaded.</p><Button variant="outline" onClick={() => void preview.refetch()}>Try again</Button></div>;

  const items = preview.data.items;
  const ready = items.filter((item) => item.row && !item.blocked && !approved.has(item.requestId));
  const recordedOwners = [...new Set(items.map((item) => item.row?.owner).filter((owner): owner is string => !!owner))];
  const owner = chosenOwner ?? (recordedOwners.length === 1 ? recordedOwners[0] : preview.data.defaultOwnerEmail) ?? "";
  const choiceOf = (item: NewRequestPreview) => choices[item.requestId] ?? firstChoice(item);
  const nameOf = (item: NewRequestPreview) => names[item.requestId] ?? item.row?.businessName ?? "";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const failed: Record<string, string> = {}, done = new Set(approved), created = new Map<string, number>();
    for (const item of ready) {
      const choice = choiceOf(item), legalName = nameOf(item).trim(), sameName = legalName.toLowerCase();
      // Two requests from one new business in the same selection share the company the first one created.
      const company: NewRequestCompanyChoice = choice === "none" ? { mode: "none" }
        : choice === "create" ? (created.has(sameName) ? { mode: "existing", companyId: created.get(sameName)! } : { mode: "create", legalName })
          : { mode: "existing", companyId: Number(choice.split(":")[1]) };
      try {
        const response = await apiRequest("POST", `${NEW_REQUESTS_PATH}/${item.requestId}/approve`, { ownerEmail: owner, ...(item.row?.canShareMeta && sharing[item.requestId] ? {metaSharing:true} : {}), idempotencyKey: commandKey(item.requestId), expectedVersion: item.row!.version, company });
        const decision = await response.json() as NewRequestDecision;
        if (company.mode === "create" && decision.companyId) created.set(sameName, decision.companyId);
        done.add(item.requestId);
      } catch (error) { failed[item.requestId] = errorText(error, "This request could not be approved. Try again."); }
    }
    setBusy(false); setApproved(done); setFailures(failed);
    void refreshRequestLists();
    if (!Object.keys(failed).length) onDone(`${plural(done.size, "request")} approved and assigned to ${ownerName || owner}. ${done.size === 1 ? "Its deal is" : "Their deals are"} now in the Pipeline.`);
  };

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void submit(event)} data-testid="form-approve-requests">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <OwnerPicker value={owner} onChange={(email, name) => { setOwner(email); setOwnerName(name); }} />
        <ul className="divide-y rounded-md border">
          {items.map((item) => (
            <li key={item.requestId} className="space-y-2 p-3 text-sm">
              <div>
                <p className="break-words font-medium">{item.row ? requestName(item.row) : "Request no longer waiting"}</p>
                {item.row && <p className="break-words text-muted-foreground">{[item.row.businessName ? item.row.contactName : null, item.row.email].filter(Boolean).join(" · ")}</p>}
              </div>
              {item.row?.likelySpam && <p className="text-amber-800 dark:text-amber-300">Possible spam: {item.row.spamReasons.join(". ")}.</p>}
              {approved.has(item.requestId) ? <p className="text-emerald-700 dark:text-emerald-400">Approved.</p>
                : item.blocked ? <p className="text-amber-800 dark:text-amber-300">{item.blocked}</p> : (
                  <>
                    <ul className="list-disc space-y-0.5 pl-5">{item.changes.map((change) => <li key={change}>{change}</li>)}</ul>
                    {item.row?.canShareMeta && <label className="flex items-start gap-3 border-y py-3">
                      <input type="checkbox" className="mt-1 size-4 shrink-0" disabled={busy} checked={!!sharing[item.requestId]}
                        onChange={e=>{const checked=e.target.checked;setSharing(prev=>({...prev,[item.requestId]:checked}));}}/>
                      <span><strong>Automatically report future outcomes to Meta</strong><br/>
                        I verified permission to share this lead’s Meta ID, outcome and time when we speak with them or mark the deal qualified. Optional.</span>
                    </label>}
                    <CompanyPicker item={item} value={choiceOf(item)} newName={nameOf(item)}
                      onChange={(value) => setChoices((current) => ({ ...current, [item.requestId]: value }))}
                      onName={(value) => setNames((current) => ({ ...current, [item.requestId]: value }))} />
                  </>
                )}
              {failures[item.requestId] && <p role="alert" className="text-destructive">{failures[item.requestId]}</p>}
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">Approving sends nothing. If website follow-up emails are turned on, this contact can then receive them.</p>
      </div>
      <ApprovalFooter onCancel={onCancel} busy={busy} disabled={!ready.length || !owner} label={ready.length > 1 ? `Approve and assign ${ready.length}` : "Approve and assign"} />
    </form>
  );
}

export function RejectRequestsForm({ rows, onDone, onCancel }: { rows: readonly NewRequestRow[]; onDone: (message: string) => void; onCancel?: () => void }) {
  const name = useId();
  const [reason, setReason] = useState<NewRequestRejectReason | "">(rows.every((row) => row.possibleTest) ? "test" : rows.every((row) => row.likelySpam) ? "spam" : "");
  const [failures, setFailures] = useState<Record<string, string>>({});
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const commandKey = useCommandKeys();
  const open = rows.filter((row) => !closed.has(row.requestId));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    const failed: Record<string, string> = {}, done = new Set(closed);
    for (const row of open) {
      try {
        await apiRequest("POST", `${NEW_REQUESTS_PATH}/${row.requestId}/reject`, { reason, idempotencyKey: commandKey(row.requestId), expectedVersion: row.version });
        done.add(row.requestId);
      } catch (error) { failed[row.requestId] = errorText(error, "This request could not be rejected. Try again."); }
    }
    setBusy(false); setClosed(done); setFailures(failed);
    void refreshRequestLists();
    if (!Object.keys(failed).length) onDone(`${plural(done.size, "request")} rejected. Nothing was deleted; find ${done.size === 1 ? "it" : "them"} under Rejected.`);
  };
  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => void submit(event)} data-testid="form-reject-requests">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
        <p className="break-words">{rows.length === 1 ? requestName(rows[0]) : `${rows.length} requests: ${rows.map(requestName).join(", ")}`}</p>
        <fieldset className="space-y-1"><legend className="mb-1 font-medium">Why is it not a lead?</legend>
          {NEW_REQUEST_REJECT_REASONS.map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-3 md:min-h-8"><input type="radio" className="h-4 w-4" name={name} required value={value} checked={reason === value} onChange={() => setReason(value)} />{NEW_REQUEST_REJECT_LABELS[value]}</label>
          ))}
        </fieldset>
        <p className="text-muted-foreground">The request, contact and deal are kept, and the follow-up task is closed. A staff test also moves its records out of the customer lists.</p>
        {rows.filter((row) => failures[row.requestId]).map((row) => <p key={row.requestId} role="alert" className="text-destructive">{requestName(row)}: {failures[row.requestId]}</p>)}
      </div>
      <ApprovalFooter onCancel={onCancel} busy={busy} disabled={!reason || !open.length} label={open.length > 1 ? `Reject ${open.length}` : "Reject request"} destructive />
    </form>
  );
}
