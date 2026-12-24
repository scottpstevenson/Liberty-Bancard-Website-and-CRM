import { Link as DashboardLink } from "wouter";
import { PageTitle } from "@/components/ui/page-header";
import { useState, useRef, useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useMutation } from "@tanstack/react-query";
import { useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useSearch } from "wouter";
import { parseLocalEntityId } from "@/lib/crm-destination-state";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Loader2 } from "lucide-react";
import type { Contact, Deal } from "@shared/schema";
import type { OnboardingPreparationFields, OnboardingPreparationStatus } from "@shared/onboarding-preparation";
import { onboardingPreparationFields } from "@shared/onboarding-preparation";
import { useAuth } from "@/hooks/use-auth";
import { actorIdentity } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate } from "@shared/crm-format";

const UNDERWRITING_DOCS = [
  "Business License",
  "Bank Statement",
  "Processing Statement",
  "Voided Check",
  "Government ID",
] as const;

const formSchema = z.object({
  contactId: z.string().min(1, "Contact is required"),
  dealId: z.string().min(1, "Deal is required"),
  terminalNeeded: onboardingPreparationFields.shape.terminalNeeded,
  goLiveDate: onboardingPreparationFields.shape.goLiveDate,
  fundingNotes: z.string().max(2000).optional(),
  underwritingDocs: z.array(z.string()).default([]),
});

type FormValues = z.infer<typeof formSchema>;

export default function OnboardingKickoff() {
  const { toast } = useToast();
  const {user}=useAuth();
  const actor=actorIdentity(user),actorRef=useRef(actor);actorRef.current=actor;
  const intent=useRef<{id:string;actor:string;dealId:number;fields:OnboardingPreparationFields}|null>(null);
  const [captured,setCaptured]=useState(false);
  const [result,setResult]=useState<OnboardingPreparationStatus|null>(null);
  useEffect(()=>{intent.current=null;setCaptured(false);setResult(null);},[actor]);
  const context=new URLSearchParams(useSearch());
  const contextContact=parseLocalEntityId("contactId",context.get("contactId") ?? "")?.value;
  const contextDeal=parseLocalEntityId("dealId",context.get("dealId") ?? "")?.value;
  const [selectedContactId, setSelectedContactId] = useState<string>(contextContact ? String(contextContact) : "");
  const [contactSearch,setContactSearch]=useState("");
  const [contactOffset,setContactOffset]=useState(0);

  const form = useForm<z.input<typeof formSchema>, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      contactId: contextContact ? String(contextContact) : "",
      dealId: contextDeal ? String(contextDeal) : "",
      terminalNeeded: undefined,
      goLiveDate: "",
      fundingNotes: "",
      underwritingDocs: [],
    },
  });

  const { data: contactsRes, isLoading: contactsLoading, isError: contactsError, refetch: retryContacts } = useQuery<{ data: Contact[]; limit:number; offset:number }>({
    queryKey: ["/api/contacts",{search:contactSearch,limit:50,offset:contactOffset,recordClass:"production"}],
    queryFn:async({signal})=>{
      const params=new URLSearchParams({search:contactSearch,limit:"50",offset:String(contactOffset),recordClass:"production"});
      const data=await (await apiRequest("GET",`/api/contacts?${params}`,undefined,undefined,signal)).json();
      if(!Array.isArray(data.data) || data.limit!==50 || data.offset!==contactOffset)
        throw new Error("Contact page identity unavailable");
      return data;
    },
  });
  const exactContact=useQuery<Contact>({
    queryKey:["/api/contacts",selectedContactId,"kickoff-exact"],
    queryFn:async({signal})=>(await apiRequest("GET",`/api/contacts/${selectedContactId}`,undefined,undefined,signal)).json(),
    enabled:!!selectedContactId,
  });
  const contacts = [...(contactsRes?.data ?? []),
    ...(exactContact.data && !contactsRes?.data.some(contact=>contact.id===exactContact.data.id) ? [exactContact.data] : [])];

  const { data: dealsRes, isLoading: dealsLoading, isError: dealsError, refetch: retryDeals } = useQuery<{ deals: Deal[] }>({
    queryKey: ["/api/contacts",selectedContactId,"detail",{section:"deals"}],
    queryFn:async({signal})=>(await apiRequest("GET",`/api/contacts/${selectedContactId}/detail?section=deals`,undefined,undefined,signal)).json(),
    enabled:!!selectedContactId,
  });
  const deals = dealsRes?.deals;

  const contactDeals = deals?.filter(
    (d) => d.contactId === Number(selectedContactId)
  ) || [];
  const selectedDealId=Number(form.watch("dealId"));
  useEffect(()=>setResult(null),[selectedContactId,selectedDealId]);
  const preparation=useQuery<{expectedSourceVersion:string;sourceDealId:number;selectedDealId:number;
    contactId:number;onboardingDealId:number|null;latestCommand:OnboardingPreparationStatus|null}>({
    queryKey:["/api/deals",selectedDealId,"onboarding-preparation"],
    queryFn:async({signal})=>{
      const data=await (await apiRequest("GET",`/api/deals/${selectedDealId}/onboarding-preparation`,undefined,undefined,signal)).json();
      if(typeof data.expectedSourceVersion!=="string" || data.contactId!==Number(selectedContactId) ||
        data.selectedDealId!==selectedDealId)throw new Error("Exact preparation context unavailable");
      return data;
    },enabled:!!selectedDealId && !!selectedContactId,
  });
  const refresh=async()=>{
    await Promise.all([
      queryClient.invalidateQueries({queryKey:["/api/deals"]}),
      queryClient.invalidateQueries({queryKey:["/api/tasks"]}),
      queryClient.invalidateQueries({queryKey:["/api/contacts",selectedContactId,"detail"]}),
      queryClient.invalidateQueries({queryKey:["/api/onboarding"]}),
    ]);
  };

  const submitMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const contactId = Number(values.contactId);
      const source=contactDeals.find(deal=>deal.id===Number(values.dealId));
      if(!source || source.contactId!==contactId || source.archivedAt)
        throw new Error("This deal no longer matches the contact. Refresh the page and choose it again.");
      if(!preparation.data || preparation.isError || !user || !Number.isInteger(user.accountVersion))
        throw new Error("Refresh the page and try again.");
      const fields=onboardingPreparationFields.parse({contactId,terminalNeeded:values.terminalNeeded,
        goLiveDate:values.goLiveDate,fundingNotes:values.fundingNotes,underwritingDocs:values.underwritingDocs,
        expectedSourceVersion:preparation.data.expectedSourceVersion,expectedActorId:user.id,
        expectedAccountVersion:user.accountVersion});
      const stored=intent.current;
      if(stored && (stored.actor!==actor || stored.dealId!==source.id || JSON.stringify(stored.fields)!==JSON.stringify(fields)))
        throw new Error("Your first request may have been saved. Check whether it saved before sending different answers.");
      const current=stored ?? {id:crypto.randomUUID(),actor,dealId:source.id,fields};
      intent.current=current;setCaptured(true);
      const data=await (await apiRequest("POST",`/api/deals/${source.id}/onboarding-preparation`,current.fields,
        {"Idempotency-Key":current.id})).json();
      if(!data.accepted || !data.command || data.command.commandId!==current.id)
        throw new Error("We could not confirm that this was saved. Use Check whether it saved.");
      return {command:data.command as OnboardingPreparationStatus,actor:current.actor};
    },
    onSuccess: async(data) => {
      if(data.actor!==actorRef.current)return;
      setResult(data.command);
      toast({ title: "Onboarding started" });
      await refresh();
    },
    onError: (err: Error) => {
      toast({ title: "Not confirmed", description: plainError(err), variant: "destructive" });
    },
  });
  const readbackMutation=useMutation({
    mutationFn:async(resume:boolean)=>{
      const command=intent.current ? {commandId:intent.current.id,selectedDealId:intent.current.dealId} :
        result ?? preparation.data?.latestCommand;
      if(!command || !user)throw new Error("There is nothing to check yet.");
      const capturedActor=actor;
      const path=`/api/deals/${command.selectedDealId}/onboarding-preparation`;
      const data=resume ? await (await apiRequest("POST",`${path}/${command.commandId}/resume`,
        {expectedActorId:user.id,expectedAccountVersion:user.accountVersion},{"Idempotency-Key":command.commandId})).json() :
        await (await apiRequest("GET",`${path}?commandId=${command.commandId}`)).json();
      if(!resume && data.accepted===false && data.commandId===command.commandId)
        return {command:null,actor:capturedActor};
      if(!data.command || data.command.commandId!==command.commandId)throw new Error("The earlier request could not be found.");
      return {command:data.command as OnboardingPreparationStatus,actor:capturedActor};
    },
    onSuccess:async(data)=>{
      if(data.actor!==actorRef.current)return;
      setResult(data.command);
      if(!data.command){intent.current=null;setCaptured(false);toast({title:"Nothing was saved",description:"You can change the form and try again."});}
      else toast({title:data.command.state==="prepared" ? "Onboarding started" : "Some steps are still missing"});
      await refresh();
    },
    onError:(error:Error)=>toast({title:"Could not check",description:plainError(error),variant:"destructive"}),
  });
  const visibleCommand=result ?? preparation.data?.latestCommand;

  const onSubmit = (values: FormValues) => {
    submitMutation.mutate(values);
  };

  const getContactLabel = (c: Contact) =>
    `${c.firstName} ${c.lastName}${c.companyName ? ` - ${c.companyName}` : ""}`;

  if (contactsLoading || (selectedContactId && dealsLoading)) {
    return (
      <div className="crm-page max-w-2xl mx-auto space-y-4" data-testid="onboardingkickoff-loading">
        <header>
          <PageTitle data-testid="text-onboardingkickoff-title">New onboarding</PageTitle>
          <p className="mt-1 text-sm text-muted-foreground">Start onboarding from a won deal.</p>
        </header>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      </div>
    );
  }

  return (
    <div className="crm-page max-w-2xl mx-auto" data-testid="onboardingkickoff-page">
      <header className="mb-4">
        <PageTitle data-testid="text-onboardingkickoff-title">New onboarding</PageTitle>
        <p className="mt-1 text-sm text-muted-foreground">Start onboarding from a won deal.</p>
      </header>
      <p className="text-sm mb-4">This creates a linked onboarding deal with a document checklist and tasks. The won deal stays as it is, and nothing is sent to the merchant.</p>
      {preparation.isLoading && selectedDealId>0 && <CrmDataState state="loading" message="Checking this deal…"/>}
      {preparation.isError && <CrmDataState state="unavailable" message="This deal cannot start onboarding. Choose a deal that is Closed Won and assigned to you." onRetry={()=>void preparation.refetch()}/>}
      {(captured || visibleCommand) && <section aria-label="Onboarding started" className="border rounded-lg p-4 mb-4 space-y-3">
        <h2 className="font-semibold">{!visibleCommand ? "We could not confirm that this was saved" : visibleCommand.state==="prepared" ? "Onboarding started" : "Onboarding partly started"}</h2>
        {visibleCommand && <><p className="text-sm">Target go-live date: {formatBusinessDate(`${visibleCommand.targetGoLiveDate}T17:00:00Z`)}</p>
          <ul className="text-sm">{visibleCommand.steps.map(step=><li key={step.key}>{step.key==="checklist" ? "Document checklist" : step.key}: {step.unavailable ? "could not be found, check it by hand" : step.accepted ? "ready" : "not done yet"}</li>)}</ul>
          <DashboardLink className="underline" href={`/dashboard/onboarding?tab=board&contactId=${visibleCommand.contactId}&dealId=${visibleCommand.onboardingDealId}`}>Open onboarding checklist</DashboardLink></>}
        <Button type="button" data-testid="button-read-preparation" variant="outline" disabled={readbackMutation.isPending || submitMutation.isPending} onClick={()=>readbackMutation.mutate(false)}>Check whether it saved</Button>
        <Button type="button" data-testid="button-retry-preparation" disabled={!visibleCommand || visibleCommand.state!=="partial" || visibleCommand.steps.some(s=>s.unavailable) || readbackMutation.isPending || submitMutation.isPending}
          onClick={()=>readbackMutation.mutate(true)}>Finish the missing steps</Button>
      </section>}
      {contactsError && <CrmDataState state="unavailable" message="Contacts could not be loaded." onRetry={()=>void retryContacts()}/>}
      {exactContact.isError && <CrmDataState state="unavailable" message="The selected contact could not be loaded." onRetry={()=>void exactContact.refetch()}/>}
      {dealsError && <CrmDataState state="unavailable" message="Deals for this contact could not be loaded." onRetry={()=>void retryDeals()}/>}
      <label className="text-sm">Search contacts<Input value={contactSearch}
        onChange={event=>{setContactSearch(event.target.value);setContactOffset(0);}}/></label>
      <nav aria-label="Contact search pages" className="my-3 flex flex-wrap gap-3">
        <Button variant="outline" disabled={contactOffset===0} onClick={()=>setContactOffset(Math.max(0,contactOffset-50))}>Previous</Button>
        <Button variant="outline" disabled={contactsLoading || contactsError || !contactsRes || contactsRes.data.length<50} onClick={()=>setContactOffset(contactOffset+50)}>Next</Button>
      </nav>
      <Card>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
              <FormField
                control={form.control}
                name="contactId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact</FormLabel>
                    <Select
                      value={field.value}
                      disabled={captured || submitMutation.isPending || readbackMutation.isPending}
                      onValueChange={(v) => {
                        field.onChange(v);
                        setSelectedContactId(v);
                        form.setValue("dealId", "");
                      }}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-contact">
                          <SelectValue placeholder="Select a contact" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {contacts?.map((c) => (
                          <SelectItem key={c.id} value={String(c.id)} data-testid={`select-contact-${c.id}`}>
                            {getContactLabel(c)}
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
                name="dealId"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Deal</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange} disabled={!selectedContactId || captured || submitMutation.isPending || readbackMutation.isPending}>
                      <FormControl>
                        <SelectTrigger data-testid="select-deal">
                          <SelectValue placeholder={selectedContactId ? "Select a deal" : "Select a contact first"} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {contactDeals.map((d) => (
                          <SelectItem key={d.id} value={String(d.id)} data-testid={`select-deal-${d.id}`}>
                            {d.name || "Unnamed deal"} ({d.stage ?? "no stage"})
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
                name="terminalNeeded"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Terminal needed?</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger data-testid="select-terminal-needed">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="yes" data-testid="select-terminal-yes">Yes</SelectItem>
                        <SelectItem value="no" data-testid="select-terminal-no">No</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="goLiveDate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Go-live target date</FormLabel>
                    <FormControl>
                      <Input type="date" {...field} data-testid="input-go-live-date" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="fundingNotes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Funding preference notes</FormLabel>
                    <FormControl>
                      <Textarea {...field} placeholder="Funding preferences..." data-testid="input-funding-notes" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="underwritingDocs"
                render={() => (
                  <FormItem>
                    <FormLabel>Underwriting docs checklist</FormLabel>
                    <div className="space-y-3 pt-1">
                      {UNDERWRITING_DOCS.map((doc) => (
                        <FormField
                          key={doc}
                          control={form.control}
                          name="underwritingDocs"
                          render={({ field }) => (
                            <FormItem className="flex flex-row items-center gap-3 space-y-0">
                              <FormControl>
                                <Checkbox
                                  checked={field.value?.includes(doc)}
                                  onCheckedChange={(checked) => {
                                    const current = field.value || [];
                                    if (checked) {
                                      field.onChange([...current, doc]);
                                    } else {
                                      field.onChange(current.filter((v) => v !== doc));
                                    }
                                  }}
                                  data-testid={`checkbox-doc-${doc.replace(/\s+/g, "-").toLowerCase()}`}
                                />
                              </FormControl>
                              <FormLabel className="font-normal">{doc}</FormLabel>
                            </FormItem>
                          )}
                        />
                      ))}
                    </div>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                disabled={submitMutation.isPending || readbackMutation.isPending || captured || !preparation.data || preparation.isError || !!visibleCommand}
                className="w-full"
                data-testid="button-submit-onboarding"
              >
                {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                Start onboarding
              </Button>
              <p className="text-sm text-muted-foreground">These answers are saved as notes for planning. If an onboarding deal already exists, it is kept as it is.</p>
              <Button type="button" data-testid="button-cancel-preparation" variant="outline" disabled={captured || submitMutation.isPending || readbackMutation.isPending}
                onClick={()=>{form.reset();setSelectedContactId("");setResult(null);}}>Clear form</Button>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
