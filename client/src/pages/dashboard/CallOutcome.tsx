import { useState, useEffect, useRef } from "react";
import { Link, useSearch } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, protectedScope } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { toastError } from "@/lib/toast-helpers";
import { humanErrorMessage } from "@/lib/api-error";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import {
  Loader2, Mail, MessageSquare, Send, CheckCircle, Clock,
  FileText, ArrowRight, ChevronDown, ChevronUp
} from "lucide-react";
import type { CollateralPacket } from "@shared/schema";
import { computeSmsEligibility } from "@shared/sms-eligibility";
import { formatBusinessDate } from "@shared/crm-format";
import { SmsFollowUpSection } from "@/components/call-outcome/SmsFollowUpSection";
import { TaskPicker } from "@/components/work/TaskPicker";
import { useContextualContact } from "@/hooks/use-contextual-contact";
import { useOutboundPauseObservation } from "@/hooks/use-outbound-pause-observation";
import { useToolCapability } from "@/hooks/use-tool-capabilities";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { safeParams, taskSelectionHref } from "@/lib/crm-destination-state";
import { CrmPage, CrmPageHeader, CrmDataState } from "@/components/crm/CrmPresentation";

const OUTCOMES = [
  "Connected - Send Review Summary",
  "Connected - Needs Proposal",
  "Connected - Not a Fit",
  "Did Not Answer", // #571 — voicemail / ring no answer
  "No Show",
  "Not Now (Nurture)",
  "Closed Won",
  "Closed Lost",
] as const;

const OUTCOME_HELP: Record<string, string> = {
  "Connected - Send Review Summary": "They want to see the numbers.",
  "Connected - Needs Proposal": "They are ready for a pricing proposal.",
  "Connected - Not a Fit": "Not a match right now.",
  "Did Not Answer": "No answer, or you left a voicemail.",
  "No Show": "They missed a scheduled call.",
  "Not Now (Nurture)": "Interested, but the timing is not right.",
  "Closed Won": "They signed up.",
  "Closed Lost": "They went another way.",
};

const formSchema = z.object({
  contactId: z.string().min(1, "Choose a contact."),
  dealId: z.string(),
  outcome: z.string().min(1, "Choose what happened on the call."),
  notes: z.string().optional(),
  firefliesRecap: z.string().optional(),
  duration: z.string().optional(),
  nextFollowUpDate: z.string().optional(),
  interestedIn0Percent: z.boolean().default(false),
  needsTerminal: z.boolean().default(false),
  sendPacketNow: z.boolean().default(false),
  packetId: z.string().default("auto"),
});

type FormValues = z.infer<typeof formSchema>;

interface FollowUpDrafts {
  email: { subject: string; body: string };
  sms: { body: string };
  callSummary: string;
  nextSteps: string;
  sentiment: string;
  contactName: string;
  companyName: string;
}

export default function CallOutcome() {
  const { toast } = useToast();
  const { user } = useAuth();
  const search = useSearch();
  const initial = safeParams(search, ["contactId", "dealId"]);
  const [selectedContactId, setSelectedContactId] = useState(initial.get("contactId") ?? "");
  const pause = useOutboundPauseObservation();
  const generation = useToolCapability("followups");
  const [logging, setLogging] = useState(false);
  const logCommand = useRef<{key:string;payload:Record<string,unknown>;attempted:boolean} | null>(null);
  const logBusy = useRef(false);
  const [step, setStep] = useState<"log" | "review" | "sent">("log");
  const [drafts, setDrafts] = useState<FollowUpDrafts | null>(null);
  const [editEmailSubject, setEditEmailSubject] = useState("");
  const [editEmailBody, setEditEmailBody] = useState("");
  const [editSmsBody, setEditSmsBody] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [sendSms, setSendSms] = useState(true);
  const [showRecap, setShowRecap] = useState(false);
  const [sendResult, setSendResult] = useState<any>(null);

  const form = useForm<z.input<typeof formSchema>, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      contactId: initial.get("contactId") ?? "",
      dealId: initial.get("dealId") ?? "",
      outcome: "",
      notes: "",
      firefliesRecap: "",
      duration: "",
      nextFollowUpDate: "",
      interestedIn0Percent: false,
      needsTerminal: false,
      sendPacketNow: false,
      packetId: "auto",
    },
  });
  const selectedDealId = form.watch("dealId");
  const context = JSON.stringify([protectedScope(user), selectedContactId, selectedDealId]);
  const selection = useRef(context);
  selection.current = context;
  useEffect(() => {setStep("log");setDrafts(null);setSendResult(null);},[context]);
  const actorContext=JSON.stringify(protectedScope(user));
  useEffect(()=>{
    const target=safeParams(search,["contactId","dealId"]);
    const contactId=target.get("contactId") ?? "";
    form.reset({...form.formState.defaultValues,contactId,dealId:target.get("dealId") ?? ""});
    setSelectedContactId(contactId);logCommand.current=null;setEditEmailSubject("");setEditEmailBody("");setEditSmsBody("");
  },[actorContext,form]);

  const recordQuery = useContextualContact(selectedContactId);
  const selectedContact = recordQuery.data?.contact;
  const dealsLoading = !!selectedContactId && recordQuery.isLoading;

  const { data: collateralPackets } = useQuery<CollateralPacket[]>({
    queryKey: ["/api/collateral-packets"],
  });
  const activePackets = (collateralPackets || []).filter((p) => p.isActive !== false);

  const contactDeals = recordQuery.data?.deals?.filter(deal => !deal.archivedAt) ?? [];
  const validAssociation = recordQuery.isSuccess && contactDeals.some(deal => String(deal.id) === selectedDealId);
  // A call can be saved for a contact alone, as on the contact page. Drafts and sends still need one of the contact's own deals.
  const canLog = recordQuery.isSuccess && (selectedDealId === "" || validAssociation);
  const onlyDealId = contactDeals.length === 1 ? String(contactDeals[0].id) : "";
  useEffect(() => { if (onlyDealId && !form.getValues("dealId")) form.setValue("dealId", onlyDealId); }, [onlyDealId, selectedContactId, form]);
  useEffect(() => {
    const params = safeParams(search, ["contactId", "dealId"]);
    setSelectedContactId(params.get("contactId") ?? "");
    form.setValue("contactId", params.get("contactId") ?? "");
    form.setValue("dealId", params.get("dealId") ?? "");
  }, [search, form]);

  const generateMutation = useMutation({
    onMutate:()=>({context}),
    mutationFn: async (values: FormValues) => {
      if (generation.blocked || !validAssociation) throw new Error(generation.blocked ? generation.reason : "Choose one of this contact's deals.");
      const res = await apiRequest("POST", "/api/call-follow-ups/generate", {
        contactId: Number(values.contactId),
        dealId: values.dealId ? Number(values.dealId) : undefined,
        outcome: values.outcome,
        callNotes: values.notes || undefined,
        firefliesRecap: values.firefliesRecap || undefined,
        duration: values.duration ? Number(values.duration) : undefined,
      });
      return res.json();
    },
    onSuccess: (data: FollowUpDrafts,_variables,submitted) => {
      if(selection.current !== submitted?.context) return;
      setDrafts(data);
      setEditEmailSubject(data.email.subject);
      setEditEmailBody(data.email.body);
      setEditSmsBody(data.sms.body);
      setStep("review");
    },
    onError: (err: Error,_variables,submitted) => {
      if(selection.current !== submitted?.context) return;
      toastError(err, { title: "The drafts were not written" });
    },
  });

  const sendMutation = useMutation({
    onMutate:()=>({context}),
    mutationFn: async () => {
      if (pause.blocked || !validAssociation) throw new Error(pause.blocked ? pause.reason : "Choose one of this contact's deals.");
      const values = form.getValues();
      const res = await apiRequest("POST", "/api/call-follow-ups/send", {
        contactId: Number(values.contactId),
        dealId: values.dealId ? Number(values.dealId) : undefined,
        outcome: values.outcome,
        callNotes: values.notes || undefined,
        firefliesRecap: values.firefliesRecap || undefined,
        duration: values.duration ? Number(values.duration) : undefined,
        emailSubject: editEmailSubject,
        emailBody: editEmailBody,
        smsBody: editSmsBody,
        sendEmail,
        sendSms,
        callSummary: drafts?.callSummary || "",
        nextSteps: drafts?.nextSteps || "",
        sentiment: drafts?.sentiment || "neutral",
        nextFollowUpDate: values.nextFollowUpDate || undefined,
        interestedIn0Percent: values.interestedIn0Percent,
        needsTerminal: values.needsTerminal,
        sendPacketNow: values.sendPacketNow,
        packetId: values.sendPacketNow && values.packetId !== "auto" ? Number(values.packetId) : undefined,
      });
      return res.json();
    },
    onSuccess: (data,_variables,submitted) => {
      if(selection.current !== submitted?.context) return;
      setSendResult({ ...data, followUpOn: data.followUpTask ? form.getValues("nextFollowUpDate") : undefined });
      setStep("sent");
      invalidateWorkFacts();
      queryClient.invalidateQueries({ queryKey: ["/api/call-logs"] });
      const smsCaveat = data.smsResult && data.smsResult !== "sent" && data.smsMessage && data.smsMessage !== "Follow-up SMS was not requested."
        ? ` ${data.smsMessage}`
        : "";
      toast({
        title: "Call saved and follow-ups processed",
        description: `${data.newStage ? `The deal is now in ${data.newStage}.` : "The deal stage did not change."}${smsCaveat}`,
        variant: data.smsResult === "failed" || data.smsResult === "not_configured" ? "destructive" : undefined,
      });
    },
    onError: (err: Error,_variables,submitted) => {
      if(selection.current !== submitted?.context) return;
      toastError(err, { title: "The follow-ups were not sent" });
    },
  });

  const onSubmitForReview = (values: FormValues) => {
    generateMutation.mutate(values);
  };

  const handleLogOnly = async () => {
    if (logBusy.current) return;
    logBusy.current = true;
    if (!await form.trigger(["contactId","outcome"],{shouldFocus:true}) || !canLog) {
      if (!form.getValues("contactId")) document.querySelector<HTMLElement>('[data-testid="task-contact-search"]')?.focus();
      logBusy.current=false;return;
    }
    const values = form.getValues();
    const submittedContact = selectedContactId;
    const submittedContext = context;
    const payload = {
      contactId:Number(values.contactId),dealId:values.dealId ? Number(values.dealId) : undefined,direction:"outbound",
      outcome:values.outcome,summary:values.notes || null,
      duration:values.duration ? Number(values.duration) * 60 : null,
      followUpOn:values.nextFollowUpDate || undefined,
      metadata:{firefliesRecap:values.firefliesRecap || null,nextFollowUpRequested:values.nextFollowUpDate || null,
        interestedIn0Percent:values.interestedIn0Percent,needsTerminal:values.needsTerminal,
        disposition:"local_log_only; no stage/packet/send/enrollment effect"},
    };
    if (payload.duration !== null && (!Number.isSafeInteger(payload.duration) || payload.duration < 0)) {
      toast({title:"The call was not saved",description:"Enter the call length in whole minutes, for example 15.",variant:"destructive"});logBusy.current=false;return;
    }
    const key = JSON.stringify([context,payload]);
    if (logCommand.current?.key !== key) logCommand.current = {key,payload:{...payload,idempotencyKey:crypto.randomUUID()},attempted:false};
    const command = logCommand.current;
    const readback = async () => {
      const rows = await (await apiRequest("GET", `/api/call-logs/contact/${submittedContact}`)).json();
      if (!Array.isArray(rows)) throw new Error("The saved calls could not be read.");
      return rows.find(row => row.idempotencyKey === command.payload.idempotencyKey);
    };
    setLogging(true);
    try {
      let data = command.attempted ? await readback() : undefined;
      if (!data) {
        command.attempted = true;
        try { data = await (await apiRequest("POST","/api/call-logs",command.payload)).json(); }
        catch(error) { data = await readback(); if(!data) throw error; }
      }
      if (!Number.isSafeInteger(data?.id) || data.contactId !== Number(submittedContact)) throw new Error("The saved call could not be read.");
      if (selection.current !== submittedContext) return;
      // The call and its follow-up task are saved together, so a call read back after a lost answer has its task too.
      setSendResult({ ...data, followUpOn: command.payload.followUpOn });
      setStep("sent");
      queryClient.invalidateQueries({ queryKey: ["/api/call-logs"] });
      invalidateWorkFacts();
      toast({ title: command.payload.followUpOn ? "Call and follow-up task saved" : "Call saved" });
    } catch (err: any) {
      if(selection.current === submittedContext) toast({ title: "The call may not be saved", description: `${humanErrorMessage(err)} Choose Save call again. It will not be saved twice.`, variant: "destructive" });
    } finally { logBusy.current=false;setLogging(false); }
  };

  const selectedOutcome = form.watch("outcome");
  const outcomeInfo = selectedOutcome ? OUTCOME_HELP[selectedOutcome] : null;

  // Proactive SMS eligibility gate — this is a UX improvement only. The
  // backend /api/call-follow-ups/send remains the final authority on
  // whether an SMS actually sends (it re-checks phone/consent itself).
  const smsEligibility = pause.blocked ? {eligible:false,checking:pause.isLoading,reason:pause.reason} : computeSmsEligibility({
    selectedContactId,
    contactsLoading: dealsLoading,
    contact: selectedContact,
  });

  // If eligibility is lost (contact changed, no phone, no consent), force
  // sendSms back off so a stale "checked" value can never be submitted for
  // an ineligible contact just because the checkbox is visually disabled.
  useEffect(() => {
    if (!smsEligibility.eligible) {
      setSendSms(false);
    }
  }, [smsEligibility.eligible, selectedContactId]);

  const resetAll = () => {
    // Start clean: the contact and deal from the link, if any, belonged to the call that was just saved.
    form.reset({ ...form.formState.defaultValues, contactId: "", dealId: "", outcome: "", notes: "", firefliesRecap: "", duration: "", nextFollowUpDate: "", interestedIn0Percent: false, needsTerminal: false, sendPacketNow: false, packetId: "auto" });
    logCommand.current = null;
    setSelectedContactId("");
    setStep("log");
    setDrafts(null);
    setSendResult(null);
    setShowRecap(false);
  };

  if (step === "sent") {
    return (
      <CrmPage className="[--crm-page-width:42rem]" data-testid="calloutcome-sent">
        <CrmPageHeader title="Log a call" />
        <Card>
          <CardContent className="pt-8 pb-8">
            <div className="text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-green-100 dark:bg-green-900">
                <CheckCircle className="h-6 w-6 text-green-600 dark:text-green-400" />
              </div>
              <h2 className="text-lg font-semibold" data-testid="text-sent-heading">{sendResult?.id ? "Call saved" : "Call saved and follow-ups processed"}</h2>
              {sendResult?.id && <p className="text-sm text-muted-foreground">Nothing was sent. The deal stage did not change.</p>}
              {sendResult?.followUpOn && (
                <p className="text-sm font-medium" data-testid="text-follow-up-task">
                  {sendResult.followUpTask
                    ? <>A <Link href={taskSelectionHref(sendResult.followUpTask.id)} className="text-primary underline underline-offset-4">follow-up task</Link> was added for </>
                    : "A follow-up task was added for "}
                  {formatBusinessDate(`${sendResult.followUpOn}T12:00:00Z`)}.
                </p>
              )}
              <div className="space-y-2 text-sm text-muted-foreground">
                {sendResult?.emailSent && (
                  <div className="flex items-center justify-center gap-2">
                    <Mail className="w-4 h-4 text-blue-500" />
                    <span>Follow-up email sent</span>
                  </div>
                )}
                {sendResult?.smsResult === "sent" && (
                  <div className="flex items-center justify-center gap-2" data-testid="text-sms-sent">
                    <MessageSquare className="w-4 h-4 text-green-500" />
                    <span>Follow-up text sent</span>
                  </div>
                )}
                {sendResult?.smsResult === "not_configured" && (
                  <div className="flex items-center justify-center gap-2 text-amber-600 dark:text-amber-400" data-testid="text-sms-not-configured">
                    <MessageSquare className="w-4 h-4" />
                    <span>{sendResult.smsMessage || "The follow-up text was not sent because texting is not set up."}</span>
                  </div>
                )}
                {sendResult?.smsResult === "failed" && (
                  <div className="flex items-center justify-center gap-2 text-red-600 dark:text-red-400" data-testid="text-sms-failed">
                    <MessageSquare className="w-4 h-4" />
                    <span>{sendResult.smsMessage || "The follow-up text was not sent."}</span>
                  </div>
                )}
                {sendResult?.smsResult === "skipped" && sendResult?.smsMessage && sendResult.smsMessage !== "Follow-up SMS was not requested." && (
                  <div className="flex items-center justify-center gap-2 text-muted-foreground" data-testid="text-sms-skipped">
                    <MessageSquare className="w-4 h-4" />
                    <span>{sendResult.smsMessage}</span>
                  </div>
                )}
                {sendResult?.packetResult === "sent" && (
                  <div className="flex items-center justify-center gap-2" data-testid="text-packet-sent">
                    <FileText className="w-4 h-4 text-blue-500" />
                    <span>{sendResult.packetMessage || `Packet sent: ${sendResult.packetName}`}</span>
                  </div>
                )}
                {sendResult?.packetResult === "not_configured" && (
                  <div className="flex items-center justify-center gap-2 text-amber-600 dark:text-amber-400" data-testid="text-packet-not-configured">
                    <FileText className="w-4 h-4" />
                    <span>{sendResult.packetMessage || "The packet was not sent because email is not set up."}</span>
                  </div>
                )}
                {sendResult?.packetResult === "no_match" && (
                  <div className="flex items-center justify-center gap-2 text-amber-600 dark:text-amber-400" data-testid="text-packet-no-match">
                    <FileText className="w-4 h-4" />
                    <span>{sendResult.packetMessage || "The packet was not sent because no matching packet was found."}</span>
                  </div>
                )}
                {sendResult?.packetResult === "failed" && (
                  <div className="flex items-center justify-center gap-2 text-red-600 dark:text-red-400" data-testid="text-packet-failed">
                    <FileText className="w-4 h-4" />
                    <span>{sendResult.packetMessage || "The packet was not sent."}</span>
                  </div>
                )}
                {sendResult?.stageUpdated && (
                  <div className="flex items-center justify-center gap-2">
                    <ArrowRight className="w-4 h-4 text-purple-500" />
                    <span>Deal moved to: <strong>{sendResult.newStage}</strong></span>
                  </div>
                )}
                {sendResult?.sequenceEnrolled && (
                  <div className="flex items-center justify-center gap-2">
                    <Clock className="w-4 h-4 text-amber-500" />
                    <span>Enrolled in: <strong>{sendResult.sequenceEnrolled}</strong></span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-2">
                <Button onClick={resetAll} className="min-h-11" data-testid="button-log-another">Log another call</Button>
                {selectedContactId && <Button asChild variant="outline" className="min-h-11"><Link href={`/dashboard/contacts/${selectedContactId}`} data-testid="link-call-contact">Open contact</Link></Button>}
              </div>
            </div>
          </CardContent>
        </Card>
      </CrmPage>
    );
  }

  if (step === "review" && drafts) {
    return (
      <CrmPage className="[--crm-page-width:48rem] space-y-4" data-testid="calloutcome-review">
        <CrmPageHeader title="Log a call" description="Check each draft before it is used." />
        <p role="status" className="text-sm text-muted-foreground">{pause.reason}</p>
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle data-testid="text-review-heading">Check the follow-ups</CardTitle>
              <Button variant="ghost" className="min-h-11" onClick={() => setStep("log")} data-testid="button-back-to-edit">Back to call</Button>
            </div>
            <p className="text-sm text-muted-foreground mt-1">
              Written from the call details{form.getValues().firefliesRecap ? " and the recap" : ""}. Change anything before you send.
            </p>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2 text-sm">
              <span className="text-muted-foreground">To:</span>
              <span className="font-medium">{drafts.contactName}</span>
              {drafts.companyName && <span className="text-muted-foreground">({drafts.companyName})</span>}
              <Badge variant="secondary" className="ml-auto no-default-hover-elevate">{form.getValues().outcome}</Badge>
            </div>

            {drafts.callSummary && (
              <div className="bg-muted/50 rounded-lg p-3 text-sm" data-testid="text-call-summary">
                <span className="font-medium text-muted-foreground">Call summary (AI draft): </span>
                {drafts.callSummary}
              </div>
            )}

            <Separator />

            <div className="space-y-3" data-testid="section-email-draft">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-blue-500" />
                  <span className="font-semibold text-sm">Follow-up email</span>
                </div>
                <label className="flex min-h-11 items-center gap-2">
                  <Checkbox
                    checked={sendEmail}
                    disabled={pause.blocked}
                    onCheckedChange={(v) => setSendEmail(!!v)}
                    data-testid="checkbox-send-email"
                  />
                  <span className="text-sm">Send this email</span>
                </label>
              </div>
              <Input
                value={editEmailSubject}
                onChange={(e) => setEditEmailSubject(e.target.value)}
                aria-label="Email subject"
                data-testid="input-email-subject"
              />
              <Textarea
                value={editEmailBody}
                onChange={(e) => setEditEmailBody(e.target.value)}
                rows={8}
                aria-label="Email message"
                data-testid="input-email-body"
              />
            </div>

            <Separator />

            <SmsFollowUpSection
              eligibility={smsEligibility}
              sendSms={sendSms}
              onSendSmsChange={setSendSms}
              smsBody={editSmsBody}
              onSmsBodyChange={setEditSmsBody}
            />

            {drafts.nextSteps && (
              <>
                <Separator />
                <div className="text-sm" data-testid="text-next-steps">
                  <span className="font-medium text-muted-foreground">Next steps: </span>
                  {drafts.nextSteps}
                </div>
              </>
            )}

            <Separator />

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button
                onClick={() => sendMutation.mutate()}
                disabled={pause.blocked || sendMutation.isPending || (!sendEmail && !sendSms) || !validAssociation}
                className="min-h-11 gap-2"
                data-testid="button-approve-send"
              >
                {sendMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {sendMutation.isPending ? "Sending…" : "Send follow-ups"}
              </Button>
              <Button
                variant="outline"
                onClick={handleLogOnly}
                disabled={logging || !canLog}
                className="min-h-11"
                data-testid="button-log-only"
              >
                {logging ? "Saving…" : "Save call only"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </CrmPage>
    );
  }

  return (
    <CrmPage className="[--crm-page-width:42rem] space-y-4" data-testid="calloutcome-page">
      <CrmPageHeader title="Log a call" description="Save what happened. This does not move the deal or send anything." />
      {recordQuery.isError && <CrmDataState state="unavailable" message="This contact could not be loaded." onRetry={() => void recordQuery.refetch()} />}
      <Card>
        <CardContent className="pt-6">
          <Form {...form}>
            <form onSubmit={event => { if (generation.blocked) { event.preventDefault(); void handleLogOnly(); } else void form.handleSubmit(onSubmitForReview)(event); }} className="space-y-5" noValidate>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="contactId"
                  render={({ field }) => (
                    <FormItem data-testid="select-contact" ref={(box: HTMLDivElement | null) => field.ref(box && { focus: () => box.querySelector<HTMLElement>("input,button")?.focus() })}>
                      <TaskPicker kind="contact" label="Contact" placeholder="Type a name or business" value={field.value} choose={(v) => {
                        field.onChange(v);
                        setSelectedContactId(v);
                        form.setValue("dealId", "");
                        if (v) form.clearErrors("contactId");
                      }} />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="dealId"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Deal (optional)</FormLabel>
                      <Select value={field.value || "none"} onValueChange={(v) => field.onChange(v === "none" ? "" : v)} disabled={!selectedContactId || dealsLoading || contactDeals.length === 0}>
                        <FormControl>
                          <SelectTrigger data-testid="select-deal"><SelectValue /></SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">{!selectedContactId ? "Choose a contact first" : dealsLoading ? "Loading deals…" : contactDeals.length === 0 ? "No deals for this contact" : "No deal"}</SelectItem>
                          {contactDeals.map((d) => (
                            <SelectItem key={d.id} value={String(d.id)} data-testid={`select-deal-${d.id}`}>
                              {[d.name, d.stage].filter(Boolean).join(", ")}{contactDeals.filter(o => o.stage === d.stage && o.name === d.name).length > 1 ? `, added ${formatBusinessDate(d.createdAt)}` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      {recordQuery.isSuccess && !canLog && <p role="alert" className="text-sm text-destructive">This contact does not have that deal. Choose another, or No deal.</p>}
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="outcome"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>What happened</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-outcome">
                          <SelectValue placeholder="Choose an outcome" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {OUTCOMES.map((o) => (
                          <SelectItem key={o} value={o} data-testid={`select-outcome-${o.replace(/\s+/g, "-").toLowerCase()}`}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {outcomeInfo && (
                      <p className="text-xs text-muted-foreground mt-1">{outcomeInfo}</p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField
                  control={form.control}
                  name="duration"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Minutes on the call</FormLabel>
                      <FormControl>
                        <Input type="number" inputMode="numeric" min={0} {...field} data-testid="input-duration" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="nextFollowUpDate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Follow up on</FormLabel>
                      <FormControl>
                        <Input type="date" {...field} data-testid="input-follow-up-date" />
                      </FormControl>
                      <p className="text-xs text-muted-foreground">Adds a follow-up task for that day.</p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={4}
                        data-testid="input-notes"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowRecap(!showRecap)}
                  aria-expanded={showRecap}
                  className="mb-2 min-h-11 gap-1.5"
                  data-testid="button-toggle-recap"
                >
                  {showRecap ? "Hide meeting recap" : form.watch("firefliesRecap") ? "Show meeting recap" : "Add a meeting recap"}
                  {showRecap ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </Button>
                {showRecap && (
                  <FormField
                    control={form.control}
                    name="firefliesRecap"
                    render={({ field }) => (
                      <FormItem>
                        <FormControl>
                          <Textarea
                            {...field}
                            aria-label="Meeting recap"
                            rows={6}
                            data-testid="input-fireflies-recap"
                          />
                        </FormControl>
                        <p className="text-xs text-muted-foreground mt-1">
                          Paste a Fireflies summary or transcript. It is saved with the call and used for the follow-up drafts.
                        </p>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3">
                <FormField
                  control={form.control}
                  name="interestedIn0Percent"
                  render={({ field }) => (
                    <FormItem className="flex min-h-11 flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="checkbox-interested-0-percent"
                        />
                      </FormControl>
                      <FormLabel className="flex min-h-11 items-center font-normal">Interested in 0%</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="needsTerminal"
                  render={({ field }) => (
                    <FormItem className="flex min-h-11 flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          data-testid="checkbox-needs-terminal"
                        />
                      </FormControl>
                      <FormLabel className="flex min-h-11 items-center font-normal">Needs a terminal</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="sendPacketNow"
                  render={({ field }) => (
                    <FormItem className="flex min-h-11 flex-row items-center gap-2 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                          disabled={pause.blocked}
                          data-testid="checkbox-send-packet"
                        />
                      </FormControl>
                      <FormLabel className="flex min-h-11 items-center font-normal">Send a packet</FormLabel>
                    </FormItem>
                  )}
                />
              </div>

              {form.watch("sendPacketNow") && (
                <FormField
                  control={form.control}
                  name="packetId"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel>Which packet</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger data-testid="select-packet-override">
                            <SelectValue placeholder="Best match for this industry" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="auto">Best match for this industry</SelectItem>
                          {activePackets.map((p) => (
                            <SelectItem key={p.id} value={String(p.id)} data-testid={`select-packet-option-${p.id}`}>
                              {p.name}{p.vertical ? `, ${p.vertical}` : ""}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-xs text-muted-foreground">
                        Keep the best match, or choose a packet yourself.
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <div className="space-y-2 border-t pt-4">
                <div className="flex flex-wrap gap-2 max-sm:[&>button]:w-full">
                  <Button type="button" onClick={handleLogOnly} disabled={logging || (!!selectedContactId && !canLog)} className="min-h-11" data-testid="button-log-only-skip">
                    {logging ? "Saving…" : "Save call"}
                  </Button>
                  <Button type="submit" variant="outline" disabled={generation.blocked || generateMutation.isPending || !validAssociation} className="min-h-11" data-testid="button-generate-followups">
                    {generateMutation.isPending ? "Writing drafts…" : "Write follow-up drafts"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground" role="status">
                  {generation.blocked ? generation.reason : "Drafts are written by AI for you to check. Choose a deal first."}{" "}
                  <span data-testid="call-outcome-pause-reason">{pause.reason}</span>
                </p>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </CrmPage>
  );
}
