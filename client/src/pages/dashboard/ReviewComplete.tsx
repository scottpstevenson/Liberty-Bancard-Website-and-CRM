import { humanErrorMessage } from "@/lib/api-error";
import { useState, useRef, useEffect } from "react";
import { useSearch } from "wouter";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient, protectedScope } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { invalidateWorkFacts } from "@/hooks/use-work-commands";
import { useOwnedToast as useToast } from "@/hooks/use-owned-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Loader2 } from "lucide-react";
import { TaskPicker } from "@/components/work/TaskPicker";
import { formatBusinessDate } from "@shared/crm-format";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { safeParams } from "@/lib/crm-destination-state";
import { useContextualContact } from "@/hooks/use-contextual-contact";

const RECOMMENDED_PATHS = [
  "Wholesale",
  "0% Program (where permitted)",
  "Keep Setup (No Change)",
] as const;

// Saving a review leaves the deal ready for a proposal. Only sending the proposal marks it sent, and a deal only moves forward.
const PAST_PROPOSAL: readonly string[] = ["Negotiation", "Negotiation / Follow-Up", "Verbal Commit", "Promise to Submit", "Closed Won", "Closed Lost", "Nurture / Not Now"];
const canReview = (deal: { pipeline: string; stage: string }) => deal.pipeline === "sales" && !PAST_PROPOSAL.includes(deal.stage);

const BEFORE_REVIEW: readonly string[] = ["New", "New Lead", "Warm Lead", "Discovery", "Appointment Set", "Appointment Completed", "Follow-Up", "Enriched", "Statement Requested", "Statement Received"];

const TERMINAL_OPTIONS = [
  "Needs terminal",
  "Existing ok",
  "Not sure",
] as const;

const amount = (message: string) => z.string().refine(value => value.trim() !== "" && Number(value) > 0, message);

const formSchema = z.object({
  contactId: z.string().min(1, "Choose a contact."),
  dealId: z.string().min(1, "Choose a deal."),
  effectiveRate: amount("Enter the rate, for example 3.25."),
  totalVolume: amount("Enter the monthly volume."),
  totalFees: amount("Enter the monthly fees."),
  costDriver1: z.string().optional(),
  costDriver2: z.string().optional(),
  costDriver3: z.string().optional(),
  recommendedPath: z.string().min(1, "Choose what you recommend."),
  optionASummary: z.string().optional(),
  optionBSummary: z.string().optional(),
  terminalRecommendation: z.string().min(1, "Choose a terminal answer."),
  fundingNotes: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export default function ReviewComplete() {
  const { toast } = useToast();
  const {user}=useAuth();
  const search = useSearch();
  const params = safeParams(search,["contactId","dealId"]);
  const initialContactId = params.get("contactId") ?? "";
  const initialDealId = params.get("dealId") ?? "";
  const [selectedContactId, setSelectedContactId] = useState<string>(initialContactId);
  const taskCommand = useRef<{ commandId: string; payload: Record<string, unknown>; key: string } | null>(null);
  const [partialOutcome, setPartialOutcome] = useState<string | null>(null);

  const form = useForm<z.input<typeof formSchema>, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      contactId: initialContactId,
      dealId: initialDealId,
      effectiveRate: "",
      totalVolume: "",
      totalFees: "",
      costDriver1: "",
      costDriver2: "",
      costDriver3: "",
      recommendedPath: "",
      optionASummary: "",
      optionBSummary: "",
      terminalRecommendation: "",
      fundingNotes: "",
    },
  });
  const selectedDealId=form.watch("dealId");
  const context=JSON.stringify([protectedScope(user),selectedContactId,selectedDealId]);
  const currentContext=useRef(context);currentContext.current=context;
  const actorContext=JSON.stringify(protectedScope(user));
  useEffect(()=>{
    const target=safeParams(search,["contactId","dealId"]);
    const contactId=target.get("contactId") ?? "";
    form.reset({...form.formState.defaultValues,contactId,dealId:target.get("dealId") ?? ""});
    setSelectedContactId(contactId);taskCommand.current=null;setPartialOutcome(null);
  },[actorContext,form]);
  useEffect(()=>{
    setSelectedContactId(initialContactId);form.setValue("contactId",initialContactId);form.setValue("dealId",initialDealId);
  },[search,form]);

  const selectedContactQuery = useContextualContact(selectedContactId);
  const contactDeals = selectedContactQuery.data?.deals?.filter(deal => deal.contactId === Number(selectedContactId) && !deal.archivedAt) ?? [];
  const dealsLoading = !!selectedContactId && selectedContactQuery.isLoading;
  const reviewable = contactDeals.filter(canReview);
  const onlyDealId = reviewable.length === 1 ? String(reviewable[0].id) : "";
  const pastDeal = contactDeals.find(deal => String(deal.id) === selectedDealId && !canReview(deal));
  useEffect(() => { if (onlyDealId && !form.getValues("dealId")) form.setValue("dealId", onlyDealId); }, [onlyDealId, selectedContactId, form]);

  const submitMutation = useMutation({
    onMutate:()=>({context,scope:protectedScope(user)}),
    mutationFn: async (values: FormValues) => {
      const dealId = Number(values.dealId);
      const displayedDeal = contactDeals.find(deal => deal.id === dealId);
      if (!displayedDeal || typeof displayedDeal.stage !== "string") {
        throw new Error("This deal's stage could not be read. Reload the page, then submit again.");
      }
      const topCostDrivers = [values.costDriver1, values.costDriver2, values.costDriver3].filter(Boolean);

      const taskKey = JSON.stringify([protectedScope(user),values]);
      if (!taskCommand.current || taskCommand.current.key !== taskKey) {
        if(partialOutcome) throw new Error("Part of the last review was saved. Undo your latest changes to this form, then submit again to finish it. Nothing is saved twice.");
        taskCommand.current = {
          commandId: crypto.randomUUID(),key:taskKey,
          payload: {dealId,contactId:Number(values.contactId),title:"Call / follow up to present options",priority:"high",
            dueDate:new Date(Date.now()+24*60*60*1000).toISOString(),expectedActorId:user?.id,expectedAccountVersion:user?.accountVersion},
        };
      }
      const command=taskCommand.current;
      // The follow-up belongs to whoever owns both the contact and the deal. Without one clear owner it stays unassigned, and the message says so.
      const owner = selectedContactQuery.data?.contact?.assignedTo?.trim(), dealOwner = displayedDeal.owner?.trim();
      if (command.payload.assignedTo === undefined && owner && dealOwner && owner.toLowerCase() === dealOwner.toLowerCase()) command.payload.assignedTo = owner;
      // The options are added to the notes already on the deal. A second try does not add them twice.
      const options = [values.optionASummary ? `Option A: ${values.optionASummary}` : "", values.optionBSummary ? `Option B: ${values.optionBSummary}` : ""].filter(Boolean).join("\n");
      const savedNotes = displayedDeal.notes ?? "";
      await apiRequest("PUT", `/api/deals/${dealId}`, {
        ...(BEFORE_REVIEW.includes(displayedDeal.stage) ? { stage: "Review In Progress" } : {}),
        expectedStage: displayedDeal.stage,
        effectiveRate: values.effectiveRate,
        totalVolume: values.totalVolume,
        totalFees: values.totalFees,
        topCostDrivers,
        recommendedPath: values.recommendedPath,
        terminalRecommendation: values.terminalRecommendation,
        fundingNotes: values.fundingNotes || undefined,
        ...(options && !savedNotes.includes(options) ? { notes: [savedNotes, options].filter(Boolean).join("\n\n") } : {}),
      });

      try {
        const createTask = () => apiRequest("POST", "/api/tasks", { ...command.payload, commandId: command.commandId });
        const taskResponse = await createTask().catch((error: unknown) => {
          // Refused, so nothing was saved: the owner may have left. The task is still needed, so save it without an owner.
          if (!command.payload.assignedTo || !(error instanceof Error) || !error.message.startsWith("409")) throw error;
          command.payload.assignedTo = null; command.commandId = crypto.randomUUID();
          return createTask();
        });
        if (!taskResponse.ok) throw new Error("The task service did not confirm creation.");
        const saved=await taskResponse.json();
        if(!Number.isSafeInteger(saved?.id) || saved.dealId!==dealId || saved.contactId!==Number(values.contactId))
          throw new Error("Follow-up task confirmation did not match the submitted record.");
        return { assigned: Boolean(saved.assignedTo) };
      } catch (error) {
        throw new Error("PARTIAL: The deal was updated, but the follow-up task may not have been saved. Try again; it will not be added twice.");
      }
    },
    onSuccess: (saved,_values,submitted) => {
      if(currentContext.current!==submitted?.context)return;
      taskCommand.current = null;
      setPartialOutcome(null);
      invalidateWorkFacts();
      toast({ title: "Review saved", description: `The deal is ready for a proposal, with a follow-up task due tomorrow.${saved.assigned ? "" : " Nobody owns this deal yet, so assign the task in Tasks."}` });
      form.reset({ ...form.formState.defaultValues, contactId: "", dealId: "" });
      setSelectedContactId("");
    },
    onError: async (err: Error, values, submitted) => {
      if(currentContext.current!==submitted?.context)return;
      const dealId = Number(values.dealId);
      let stageReadback = "";
      try {
        const response = await apiRequest("GET", `/api/deals/${dealId}`);
        const authoritativeDeal = await response.json();
        if(currentContext.current!==submitted?.context)return;
        if(authoritativeDeal.id!==dealId || authoritativeDeal.contactId!==Number(values.contactId)) throw new Error("Invalid exact-deal readback");
        queryClient.setQueryData(["/api/contacts", Number(values.contactId), "detail",{section:"deals"},submitted.scope], (old: any) => old
          ? { ...old, deals: old.deals?.map((deal: any) => deal.id === authoritativeDeal.id ? authoritativeDeal : deal) }
          : old);
        stageReadback = ` The deal is in ${authoritativeDeal.stage}.`;
      } catch {
        stageReadback = " The deal stage could not be checked.";
      }
      if(currentContext.current!==submitted?.context)return;
      void queryClient.invalidateQueries({ queryKey: ["/api/deals"] });
      if (err.message.startsWith("PARTIAL:")) setPartialOutcome(err.message.replace("PARTIAL: ", ""));
      toast({ title: err.message.startsWith("PARTIAL:") ? "Part of the review was saved" : "The review was not saved", description: `${humanErrorMessage(err).replace("PARTIAL: ", "")}${stageReadback}`, variant: "destructive" });
    },
  });

  const onSubmit = (values: FormValues) => {
    submitMutation.mutate(values);
  };

  return (
    <CrmPage className="[--crm-page-width:48rem] space-y-5">
      <CrmPageHeader title="Statement review" titleTestId="text-reviewcomplete-title" description="Save what the statement showed and what you recommend. The deal is then ready for a proposal, and its owner gets a follow-up task due tomorrow." />
      <Card>
        <CardContent className="pt-6">
          {selectedContactQuery.isError && <div className="mb-4 rounded-md border border-destructive/40 p-3 text-sm" role="alert">
            {humanErrorMessage(selectedContactQuery.error)} <Button variant="outline" className="ml-2" onClick={() => void selectedContactQuery.refetch()}>Try again</Button>
          </div>}
          {partialOutcome && <div className="mb-4 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm" role="status">{partialOutcome}</div>}
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6" noValidate>
              <FormField
                control={form.control}
                name="contactId"
                render={({ field }) => (
                  <FormItem data-testid="select-contact" ref={(box: HTMLDivElement | null) => field.ref(box && { focus: () => box.querySelector<HTMLElement>("input,button")?.focus() })}>
                    <TaskPicker kind="contact" label="Contact" placeholder="Type a name or business" value={field.value} choose={(v) => {
                      field.onChange(v);
                      setSelectedContactId(v);
                      form.setValue("dealId", v && v === initialContactId ? initialDealId : "");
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
                    <FormLabel>Deal</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange} disabled={!selectedContactId || dealsLoading || (selectedContactQuery.isSuccess && contactDeals.length === 0)}>
                      <FormControl>
                        <SelectTrigger data-testid="select-deal">
                          <SelectValue placeholder={!selectedContactId ? "Choose a contact first" : dealsLoading ? "Loading deals…" : contactDeals.length === 0 ? "No deals for this contact" : "Choose a deal"} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {contactDeals.map((d) => (
                          <SelectItem key={d.id} value={String(d.id)} disabled={!canReview(d)} data-testid={`select-deal-${d.id}`}>
                            {[d.name, d.stage].filter(Boolean).join(", ")}{contactDeals.filter(o => o.stage === d.stage && o.name === d.name).length > 1 ? `, added ${formatBusinessDate(d.createdAt)}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {(pastDeal || (selectedContactQuery.isSuccess && contactDeals.length > 0 && reviewable.length === 0)) && <p className="text-sm text-muted-foreground" role="status">
                      {pastDeal ? `This deal is in ${pastDeal.stage}, so its proposal is already done.` : "This contact's deals already have their proposals."} Open the deal in Pipeline to change it.</p>}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <FormField
                  control={form.control}
                  name="effectiveRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Effective rate (%)</FormLabel>
                      <FormControl>
                        <Input type="number" inputMode="decimal" min="0" step="0.01" {...field} data-testid="input-effective-rate" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="totalVolume"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Monthly volume ($)</FormLabel>
                      <FormControl>
                        <Input type="number" inputMode="decimal" min="0" step="0.01" {...field} data-testid="input-total-volume" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="totalFees"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Monthly fees ($)</FormLabel>
                      <FormControl>
                        <Input type="number" inputMode="decimal" min="0" step="0.01" {...field} data-testid="input-total-fees" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Biggest costs (optional)</legend>
                <FormField
                  control={form.control}
                  name="costDriver1"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="sr-only">Biggest cost 1</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="For example, high interchange markup" data-testid="input-cost-driver-1" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="costDriver2"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="sr-only">Biggest cost 2</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="For example, non-qualified surcharges" data-testid="input-cost-driver-2" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="costDriver3"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="sr-only">Biggest cost 3</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="For example, monthly fees" data-testid="input-cost-driver-3" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </fieldset>

              <FormField
                control={form.control}
                name="recommendedPath"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>What you recommend</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-recommended-path">
                          <SelectValue placeholder="Choose one" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {RECOMMENDED_PATHS.map((p) => (
                          <SelectItem key={p} value={p} data-testid={`select-path-${p.replace(/\s+/g, "-").toLowerCase()}`}>
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="optionASummary"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Option A (optional)</FormLabel>
                    <FormControl>
                      <Textarea {...field} data-testid="input-option-a" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="optionBSummary"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Option B (optional)</FormLabel>
                    <FormControl>
                      <Textarea {...field} data-testid="input-option-b" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="terminalRecommendation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Terminal</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-terminal-recommendation">
                          <SelectValue placeholder="Choose one" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {TERMINAL_OPTIONS.map((t) => (
                          <SelectItem key={t} value={t} data-testid={`select-terminal-${t.replace(/\s+/g, "-").toLowerCase()}`}>
                            {t}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fundingNotes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Funding notes (optional)</FormLabel>
                    <FormControl>
                      <Textarea {...field} data-testid="input-funding-notes" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                disabled={submitMutation.isPending || !!pastDeal}
                className="min-h-11 max-sm:w-full"
                data-testid="button-submit-review"
              >
                {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {submitMutation.isPending ? "Saving…" : "Save review"}
              </Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </CrmPage>
  );
}
