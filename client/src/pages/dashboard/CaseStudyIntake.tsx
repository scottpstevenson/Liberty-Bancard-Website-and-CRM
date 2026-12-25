import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { CrmDataState, PageHeader } from "@/components/crm/CrmPresentation";
import { RecordPicker } from "@/components/communications/RecordPicker";
import { plainError } from "@/lib/report-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Loader2 } from "lucide-react";

const formSchema = z.object({
  contactId: z.string().min(1, "Choose the merchant"),
  dealId: z.string().min(1, "Choose the deal"),
  businessVertical: z.string().min(1, "Enter the industry"),
  monthlyVolume: z.string().min(1, "Enter the monthly card volume"),
  highlights: z.string().min(1, "Say what went well"),
  permissionObtained: z.boolean().default(false),
  notes: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

export default function CaseStudyIntake() {
  const { toast } = useToast();
  const [selectedContactId, setSelectedContactId] = useState<string>("");

  const form = useForm<z.input<typeof formSchema>, unknown, FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      contactId: "",
      dealId: "",
      businessVertical: "",
      monthlyVolume: "",
      highlights: "",
      permissionObtained: false,
      notes: "",
    },
  });

  const dealsRead = useQuery<Array<{ id: number; stage: string | null; title?: string | null }>>({
    queryKey: [`/api/contacts/${selectedContactId}/deals`],
    enabled: !!selectedContactId,
  });
  const contactDeals = dealsRead.data ?? [];

  const submitMutation = useMutation({
    mutationFn: async (values: FormValues) => {
      const contactId = Number(values.contactId);
      const dealId = Number(values.dealId);

      const taskRes = await apiRequest("POST", "/api/tasks", {
        dealId,
        contactId,
        title: "Produce case study draft",
        description: `Industry: ${values.businessVertical}\nMonthly card volume: ${values.monthlyVolume}\nWhat went well: ${values.highlights}\nMerchant gave permission: ${values.permissionObtained ? "Yes" : "No"}\nNotes: ${values.notes || "None"}`,
        priority: "normal",
      });

      // Persist the intake in the authorized task record. Never let the
      // browser manufacture an audit event or claim an unobserved notification.
      return taskRes.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/tasks"] });
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      toast({ title: "Case study task created", description: "It is in the task list for whoever writes the draft." });
      form.reset();
      setSelectedContactId("");
    },
    onError: (err: Error) => {
      toast({ title: "Case study task not created", description: plainError(err), variant: "destructive" });
    },
  });

  const onSubmit = (values: FormValues) => {
    submitMutation.mutate(values);
  };

  return (
    <div className="max-w-2xl space-y-4" data-testid="casestudy-page">
      <div data-testid="text-casestudy-title"><PageHeader title="Case study intake" subtitle="Tell us about a merchant worth writing about. This creates a task to draft the case study." /></div>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-5">
              <FormField
                control={form.control}
                name="contactId"
                render={({ field }) => (
                  <FormItem>
                    <RecordPicker kind="contact" label="Merchant" placeholder="Choose a merchant" testId="select-casestudy-contact"
                      value={field.value ? Number(field.value) : undefined}
                      onSelect={(choice) => {
                        const id = choice ? String(choice.id) : "";
                        field.onChange(id);
                        setSelectedContactId(id);
                        form.setValue("dealId", "");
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
                    <Select value={field.value} onValueChange={field.onChange} disabled={!contactDeals.length}>
                      <FormControl>
                        <SelectTrigger data-testid="select-casestudy-deal">
                          <SelectValue placeholder={!selectedContactId ? "Choose the merchant first" : dealsRead.isLoading ? "Loading deals…" : contactDeals.length ? "Choose a deal" : "This merchant has no deals"} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {contactDeals.map((d) => (
                          <SelectItem key={d.id} value={String(d.id)} data-testid={`select-casestudy-deal-${d.id}`}>
                            {d.title?.trim() || "Deal"}, {d.stage || "stage not recorded"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {dealsRead.isError && <CrmDataState state="unavailable" message="This merchant's deals could not be loaded." onRetry={() => void dealsRead.refetch()} />}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="businessVertical"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Industry</FormLabel>
                    <FormControl>
                      <Input {...field} data-testid="input-casestudy-vertical" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="monthlyVolume"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Monthly card volume</FormLabel>
                    <FormControl>
                      <Input {...field} inputMode="decimal" data-testid="input-casestudy-volume" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="highlights"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>What went well</FormLabel>
                    <FormControl>
                      <Textarea {...field} rows={5} data-testid="input-casestudy-highlights" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="permissionObtained"
                render={({ field }) => (
                  <FormItem className="flex min-h-11 flex-row items-center gap-3 space-y-0">
                    <FormControl>
                      <Checkbox
                        checked={field.value}
                        onCheckedChange={field.onChange}
                        data-testid="checkbox-casestudy-permission"
                      />
                    </FormControl>
                    <FormLabel className="font-normal">The merchant agreed to be named</FormLabel>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Notes (optional)</FormLabel>
                    <FormControl>
                      <Textarea {...field} data-testid="input-casestudy-notes" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                disabled={submitMutation.isPending}
                className="min-h-11 w-full sm:w-auto"
                data-testid="button-submit-casestudy"
              >
                {submitMutation.isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {submitMutation.isPending ? "Creating…" : "Create case study task"}
              </Button>
            </form>
          </Form>
    </div>
  );
}
