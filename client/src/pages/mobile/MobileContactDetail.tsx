import {ContactProfileEditor} from "@/components/crm/ContactProfileEditor";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { parseLocalEntityId } from "@/lib/crm-destination-state";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useLocation, useParams, useSearch } from "wouter";
import { trackPhoneCallClick } from "@/lib/analytics";
import { EmailLink, PhoneLink, stopped } from "@/components/crm/ReachLinks";
import { useAuth } from "@/hooks/use-auth";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { formatMoney, plural } from "@shared/crm-format";
import { formatBusinessDateTime } from "@shared/business-time";
import { plainLabel } from "@/lib/plain-label";
import { getApiErrorMessage } from "@/lib/ghlTruth";
import {
  Phone, MessageSquare, Mail, Building, MapPin,
  Zap, Loader2, Activity, Edit2,
  DollarSign, Hash, Globe, ListOrdered,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import MobileQuickLog, { CALL_OUTCOMES, callOutcomeTestId } from "./MobileQuickLog";
import { ChoiceList, MobileHeader, MobileSheet } from "./mobile-parts";
import { PersonAvatar } from "@/components/crm/PersonAvatar";
import { Badge } from "@/components/ui/badge";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";

// ─── Enroll Sequence Bottom Sheet ────────────────────────────────────────────

function EnrollSequenceSheet({
  open,
  onClose,
  contactId,
}: {
  open: boolean;
  onClose: () => void;
  contactId: number;
}) {
  const { toast } = useToast();
  const [enrollingId, setEnrollingId] = useState<number | null>(null);

  // All sequences
  const { data: allSequences, isLoading: loadingSeqs, isError: seqError, refetch: refetchSeqs } = useQuery<any[]>({
    queryKey: ["/api/sequences"],
    queryFn: async ({signal}) => {
      const res = await fetch("/api/sequences", { credentials: "include", signal });
      if (!res.ok) throw new Error("Failed to load sequences");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid sequence response");
      return data;
    },
    enabled: open,
    staleTime: 60000,
  });

  // Contact's current enrollments
  const { data: enrollments, isLoading: loadingEnrollments, isError: enrollmentError, refetch: retryEnrollments } = useQuery<any[]>({
    queryKey: ["/api/contacts", contactId, "enrollments"],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/${contactId}/enrollments`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Enrollment history unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid enrollment history response");
      return data;
    },
    enabled: open && !!contactId,
    staleTime: 30000,
  });

  const enrollMutation = useMutation({
    mutationFn: async (sequenceId: number) => {
      setEnrollingId(sequenceId);
      const res = await apiRequest("POST", "/api/sequence-enrollments", {
        sequenceId,
        contactId,
        status: "active",
        nextActionAt: new Date().toISOString(),
        currentStep: 0,
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.message || "Enrollment failed");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "enrollments"] });
      toast({ title: "Added to the email series" });
      onClose();
    },
    onError: (err: Error) => {
      setEnrollingId(null);
      toast({ title: "Not added to the email series", description: getApiErrorMessage(err, "Try again."), variant: "destructive" });
    },
  });

  const loading = loadingSeqs || loadingEnrollments;

  // Active enrollments' sequence IDs (active or paused = already enrolled)
  const enrolledIds = new Set(
    (enrollments || [])
      .filter((e: any) => e.status === "active" || e.status === "paused")
      .map((e: any) => e.sequenceId)
  );

  // Only show active sequences not already enrolled
  const activeSequences = (allSequences || []).filter(
    (s: any) => s.status === "active" && !enrolledIds.has(s.id)
  );

  return (
    <MobileSheet open={open} onClose={onClose} title="Add to an email series" description="Active series this contact is not in yet." testId="mobile-dialog-enroll">
      {loading ? (
        <div className="space-y-2" role="status" aria-label="Loading email series">{[1, 2, 3].map((n) => <div key={n} className="h-14 animate-pulse rounded-md bg-muted" />)}</div>
      ) : seqError || enrollmentError ? (
        <p className="text-sm" role="alert">Email series could not be loaded. <button type="button" onClick={() => { void refetchSeqs(); void retryEnrollments(); }} className="min-h-11 font-medium underline">Try again</button></p>
      ) : activeSequences.length === 0 ? (
        <p className="text-sm text-muted-foreground" role="status">
          {(allSequences || []).some((s: any) => s.status === "active") ? "This contact is already in every active series." : "No email series is active. An admin or manager can turn one on in Sequences."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {activeSequences.map((seq: any) => (
            <li key={seq.id} className="flex items-center gap-3 px-3 py-2">
              <span className="min-w-0 flex-1 text-sm"><span className="line-clamp-2 block font-medium">{seq.name}</span>
                {seq.totalSteps > 0 && <span className="block text-xs text-muted-foreground">{plural(seq.totalSteps, "step")}</span>}</span>
              <Button type="button" className="min-h-11 shrink-0" data-testid={`button-enroll-sequence-${seq.id}`} disabled={enrollMutation.isPending} aria-label={`Add to ${seq.name}`} onClick={() => enrollMutation.mutate(seq.id)}>
                {enrollMutation.isPending && enrollingId === seq.id ? "Adding…" : "Add"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </MobileSheet>
  );
}

// ─── Main Page ───────────────────────────────────────────────────────────────

export default function MobileContactDetail() {
  const params=useParams<{id:string}>();
  const [,navigate]=useLocation();
  if(!parseLocalEntityId("contactId",params.id ?? ""))return <div role="alert" className="p-4">
    This contact link is not valid. <button className="min-h-11 underline" onClick={()=>navigate("/mobile/contacts")}>Back to contacts</button>
  </div>;
  return <MobileContactRecord key={params.id}/>;
}

function MobileContactRecord() {
  const { user } = useAuth();
  // The server lets only managers and administrators read or start an email series.
  const seesSeries = user?.role === "admin" || user?.role === "manager";
  const outbound=useOutboundPauseObservation();
  const params = useParams<{ id: string }>();
  const [, setLocation] = useLocation();
  // Goes back to the list the person came from.
  const parent = new URLSearchParams(useSearch()).get("from") === "merchants"
    ? { label: "My merchants", href: "/mobile/merchants" } : { label: "Contacts", href: "/mobile/contacts" };
  const [quickLogOpen, setQuickLogOpen] = useState(false);
  const [logCallOpen, setLogCallOpen] = useState(false);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [selectedOutcome, setSelectedOutcome] = useState<(typeof CALL_OUTCOMES)[number]["value"] | "">("");
  const [callError, setCallError] = useState("");
  const { toast } = useToast();
  const [callNotes, setCallNotes] = useState("");
  const [editing, setEditing] = useState(false);

  const contactId = Number(params.id);

  const { data: contact, isLoading, isError:contactError, error, refetch:retryContact } = useQuery<any>({
    queryKey: ["/api/contacts", contactId],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/${contactId}`, { credentials: "include", signal });
      if (!res.ok) throw new Error(`Contact unavailable (${res.status})`);
      const data=await res.json();
      if(!data || data.id!==contactId)throw new Error("Invalid contact response");
      return data;
    },
    enabled: !!contactId,
  });

  const { data: activity, isError:activityError, refetch:retryActivity } = useQuery<any[]>({
    queryKey: ["/api/contacts", contactId, "activity"],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/${contactId}/activity`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Activity unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid activity response");
      return data;
    },
    enabled: !!contact,
  });

  const { data: deals, isError:dealsError, refetch:retryDeals } = useQuery<any[]>({
    queryKey: ["/api/contacts", contactId, "deals"],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/${contactId}/deals`, { credentials: "include", signal });
      if (!res.ok) throw new Error("Linked deals unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid linked-deal response");
      return data;
    },
    enabled: !!contact,
  });

  const { data: enrollments, isError: enrollmentError, refetch: retryEnrollments } = useQuery<any[]>({
    queryKey: ["/api/contacts", contactId, "enrollments"],
    queryFn: async ({signal}) => {
      const res = await fetch(`/api/contacts/${contactId}/enrollments`, { credentials: "include",signal });
      if (!res.ok) throw new Error("Enrollment history unavailable");
      const data=await res.json();
      if(!Array.isArray(data))throw new Error("Invalid enrollment history response");
      return data;
    },
    enabled: !!contactId && seesSeries,
  });

  const logCallMutation = useMutation({
    mutationFn: async (data: { outcome: string; notes: string }) => {
      const res = await apiRequest("POST", "/api/call-logs", {
        contactId,
        direction: "outbound",
        outcome: data.outcome,
        summary: data.notes || undefined,
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/contacts", contactId, "activity"] });
      closeLogCall();
      toast({ title: "Call logged" });
    },
    onError: (err: Error) => setCallError(getApiErrorMessage(err, "The call was not logged. Check your connection, then try again.")),
  });
  function closeLogCall() { setLogCallOpen(false); setSelectedOutcome(""); setCallNotes(""); setCallError(""); }

  function startEdit(){setEditing(true)}

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if(contactError)return <div role="alert" className="p-4 pr-20">
    <p className="flex min-h-11 items-center">{error.message.includes("(404)")?"Contact not found":error.message.includes("(403)")?"You cannot open this contact":"This contact could not be loaded"}</p>
    <div className="flex flex-wrap gap-x-5">
      <button className="min-h-11 underline" onClick={()=>void retryContact()}>Try again</button>
      <button className="min-h-11 underline" onClick={()=>setLocation(parent.href)}>Back to {parent.label}</button>
    </div>
  </div>;
  if (!contact) {
    return (
      <div className="p-4 text-center text-muted-foreground">
        <p>Contact not found</p>
        <button onClick={() => setLocation(parent.href)} className="min-h-11 mt-2 underline">Back to {parent.label}</button>
      </div>
    );
  }

  const name = `${contact.firstName || ""} ${contact.lastName || ""}`.trim() || contact.companyName || "Name not recorded";
  const may = stopped(contact, outbound);

  // Count active sequence enrollments
  const activeEnrollmentCount = (enrollments || []).filter(
    (e: any) => e.status === "active" || e.status === "paused"
  ).length;

  return (
    <div className="pb-4">
      <ContactProfileEditor contact={contact} open={editing} onOpenChange={setEditing}/>
      <MobileHeader title="Contact" back={parent.label} onBack={() => setLocation(parent.href)} action={
        <Button type="button" variant="outline" className="min-h-11" data-testid="button-edit-contact" onClick={startEdit}><Edit2 className="h-4 w-4" aria-hidden="true" />Edit</Button>} />
      <div className="border-b bg-card px-4 py-4">
        <div className="flex items-center gap-3">
          <PersonAvatar name={name} />
          <div className="min-w-0">
            <h2 className="break-words text-lg font-semibold" data-testid="text-contact-name">{name}</h2>
            {contact.companyName && contact.companyName !== name && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Building className="h-3.5 w-3.5 shrink-0" aria-hidden="true" /><span className="truncate">{contact.companyName}</span></p>}
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {contact.status && <Badge variant="outline">{contact.status}</Badge>}
              {enrollmentError && <span role="alert" className="text-sm">Email series could not be loaded.
                <button type="button" className="min-h-11 px-3 underline" onClick={() => void retryEnrollments()}>Try again</button></span>}
              {!enrollmentError && activeEnrollmentCount > 0 && <Badge variant="outline" data-testid="chip-active-sequences">In {activeEnrollmentCount} email series</Badge>}
            </div>
          </div>
        </div>

        {may.reasons.length > 0 && <p className="mt-3 text-sm font-medium text-destructive" data-testid="contact-reach-stops">{may.reasons.join(". ")}</p>}
        {outbound.blocked && (contact.phone || contact.email) && <p className="mt-3 text-sm text-muted-foreground" data-testid="contact-pause-reason">Call, text and email are off here. {outbound.reason}</p>}
        {(
          <div className="flex gap-2 mt-4">
            {contact.phone && (
              <a data-testid="link-call-contact" href={may.call.blocked ? undefined : `tel:${contact.phone}`}
                aria-disabled={may.call.blocked} title={may.call.reason}
                onClick={event=>{if(may.call.blocked){event.preventDefault();return;}trackPhoneCallClick({ contactId: contact.id, sourcePage: "/mobile/contacts/" + contact.id });}}
                className="flex-1 min-h-11 aria-disabled:opacity-60 rounded-lg bg-primary text-primary-foreground flex items-center justify-center gap-2 font-semibold text-sm">
                <Phone className="w-4 h-4" />Call
              </a>
            )}
            {contact.phone && (
              <a data-testid="link-sms-contact" href={may.text.blocked ? undefined : `sms:${contact.phone}`}
                aria-disabled={may.text.blocked} title={may.text.reason}
                className="flex-1 min-h-11 aria-disabled:opacity-60 rounded-lg border bg-card flex items-center justify-center gap-2 font-semibold text-sm active:bg-muted">
                <MessageSquare className="w-4 h-4" />Text
              </a>
            )}
            {contact.email && (
              <a data-testid="link-email-contact" href={may.email.blocked ? undefined : `mailto:${contact.email}`}
                aria-disabled={may.email.blocked} title={may.email.reason}
                className="flex-1 min-h-11 aria-disabled:opacity-60 rounded-lg border bg-card flex items-center justify-center gap-2 font-semibold text-sm active:bg-muted">
                <Mail className="w-4 h-4" />Email
              </a>
            )}
          </div>
        )}
      </div>

      <div className="px-4 mt-4 space-y-3">
        {/* Edit form */}
        {(
          <>
            {/* Contact Info */}
            <div className="bg-card rounded-lg border border-border p-4">
              <h3 className="text-sm font-semibold text-foreground mb-3">Contact details</h3>
              <div className="space-y-2">
                {contact.phone && (
                  <div className="flex items-center gap-2 text-sm">
                    <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span data-testid="text-contact-phone"><PhoneLink phone={contact.phone} person={contact} /></span>
                  </div>
                )}
                {contact.email && (
                  <div className="flex items-center gap-2 text-sm">
                    <Mail className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="min-w-0" data-testid="text-contact-email"><EmailLink email={contact.email} person={contact} /></span>
                  </div>
                )}
                {contact.vertical && (
                  <div className="flex items-center gap-2 text-sm">
                    <Hash className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-foreground">{contact.vertical}</span>
                  </div>
                )}
                {(contact.city || contact.state) && (
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-foreground">{[contact.city, contact.state].filter(Boolean).join(", ")}</span>
                  </div>
                )}
                {contact.monthlyVolume && (
                  <div className="flex items-center gap-2 text-sm">
                    <DollarSign className="w-4 h-4 text-muted-foreground shrink-0" />
                    <span className="text-foreground">Monthly volume: {/^[\d.,]+$/.test(String(contact.monthlyVolume)) ? formatMoney(contact.monthlyVolume) : contact.monthlyVolume}</span>
                  </div>
                )}
                {contact.website && (
                  <div className="flex items-center gap-2 text-sm">
                    <Globe className="w-4 h-4 text-muted-foreground shrink-0" />
                    <a href={contact.website} target="_blank" rel="noopener noreferrer" className="flex min-h-11 min-w-0 items-center text-primary underline"><span className="truncate">{contact.website.replace(/^https?:\/\//, "")}</span></a>
                  </div>
                )}
              </div>
            </div>

            {/* Deals */}
            {(activityError || dealsError) && <div role="alert" className="p-4 text-sm">
              {activityError && <p>Recent activity could not be loaded. <button className="min-h-11 underline" onClick={()=>void retryActivity()}>Try again</button></p>}
              {dealsError && <p>Deals could not be loaded. <button className="min-h-11 underline" onClick={()=>void retryDeals()}>Try again</button></p>}
            </div>}
            {deals && deals.length > 0 && (
              <div className="bg-card rounded-lg border border-border p-4" data-testid="card-deals">
                <h3 className="text-sm font-semibold text-foreground mb-3">Deals ({deals.length})</h3>
                <div className="space-y-2">
                  {deals.slice(0, 5).map((deal: any) => (
                    <div key={deal.id} className="flex items-center justify-between py-1">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-foreground truncate">
                          {deal.name || deal.linkedCompanyName || deal.companyName || name}
                        </div>
                        <div className="text-xs text-muted-foreground">{deal.stage}</div>
                      </div>
                      {deal.totalVolume && (
                        <span className="text-xs font-medium text-muted-foreground ml-2 shrink-0">{formatMoney(deal.totalVolume)}</span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Quick actions */}
            <div className="grid grid-cols-2 gap-3">
              <button
                data-testid="button-log-call"
                onClick={() => setLogCallOpen(true)}
                className="bg-card border border-border rounded-lg p-4 flex flex-col items-center gap-2 active:scale-95 transition-transform"
              >
                <Phone className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="text-xs font-medium text-foreground">Log call</span>
              </button>
              <button
                data-testid="button-quick-log-contact"
                onClick={() => setQuickLogOpen(true)}
                className="bg-card border border-border rounded-lg p-4 flex flex-col items-center gap-2 active:scale-95 transition-transform"
              >
                <Zap className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="text-xs font-medium text-foreground">Quick log</span>
              </button>
              {seesSeries && <button
                data-testid="button-enroll-sequence"
                disabled={may.email.blocked}
                title={may.email.reason}
                onClick={() => setEnrollOpen(true)}
                className="disabled:opacity-60 col-span-2 bg-card border border-border rounded-lg p-4 flex items-center justify-center gap-3 active:scale-95 transition-transform"
              >
                <ListOrdered className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <div className="text-left">
                  <div className="text-xs font-medium text-foreground">Add to an email series</div>
                  {enrollmentError&&<span role="status" className="text-xs">Email series could not be loaded</span>}
                  {!enrollmentError&&activeEnrollmentCount > 0 && (
                    <div className="text-xs text-muted-foreground">
                      Already in {activeEnrollmentCount}
                    </div>
                  )}
                </div>
              </button>}
            </div>

            {/* Recent Activity */}
            {(activity || []).length > 0 && (
              <div className="bg-card rounded-lg border border-border p-4" data-testid="card-activity">
                <h3 className="text-sm font-semibold text-foreground mb-3">Recent activity</h3>
                <div className="space-y-3">
                  {(activity || []).slice(0, 5).map((event: any) => (
                    <div key={event.id} className="flex items-start gap-2">
                      <div className="w-7 h-7 bg-muted rounded-full flex items-center justify-center shrink-0 mt-0.5">
                        {event.type === "call" ? <Phone className="w-3 h-3 text-muted-foreground" /> : <Activity className="w-3 h-3 text-muted-foreground" />}
                      </div>
                      <div>
                        <div className="text-xs font-medium text-foreground">
                          {event.type === "call" ? `Call: ${CALL_OUTCOMES.find((o) => o.value === event.details?.outcome)?.label || event.details?.outcome || "logged"}` :
                           event.type === "note" ? "Note added" :
                           plainLabel(event.action, "Activity")}
                        </div>
                        <div className="text-xs text-muted-foreground">{formatBusinessDateTime(event.createdAt)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      <MobileSheet open={logCallOpen} onClose={closeLogCall} title="Log a call" description={`With ${name}`} dirty={!!selectedOutcome || !!callNotes.trim()}
        busy={logCallMutation.isPending} busyLabel="Logging…" error={callError} saveLabel="Log call" saveDisabled={!selectedOutcome} saveTestId="button-submit-call-log" testId="mobile-dialog-log-call"
        onSave={() => { setCallError(""); logCallMutation.mutate({ outcome: selectedOutcome, notes: callNotes }); }}>
        <ChoiceList label="How did it go?" value={selectedOutcome} onChange={setSelectedOutcome} options={CALL_OUTCOMES} testId={callOutcomeTestId} />
        <div className="space-y-1.5">
          <Label htmlFor="contact-call-notes">Notes (optional)</Label>
          <Textarea id="contact-call-notes" data-testid="input-call-notes" value={callNotes} onChange={(e) => setCallNotes(e.target.value)} rows={3} />
        </div>
      </MobileSheet>

      <MobileQuickLog open={quickLogOpen} onClose={() => setQuickLogOpen(false)} preselectedContactId={contactId} />

      {/* Enroll Sequence Sheet */}
      <EnrollSequenceSheet
        open={enrollOpen}
        onClose={() => setEnrollOpen(false)}
        contactId={contactId}
      />
    </div>
  );
}
