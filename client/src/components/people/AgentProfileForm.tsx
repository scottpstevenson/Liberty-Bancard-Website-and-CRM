import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { directorySelectClass } from "@/components/crm/DirectoryTableTools";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";
import type { Agent } from "@shared/schema";
import { agentName, statusLabel, type PersonAgent } from "./person";

const agentFormSchema = z.object({
  firstName: z.string().min(1, "Required"),
  lastName: z.string().min(1, "Required"),
  email: z.string().email("Valid email required"),
  phone: z.string().optional(),
  role: z.string().min(1, "Required"),
  commissionSplitPercent: z.coerce.number<string | number>().min(0).max(100),
  territory: z.string().optional(),
  managerId:z.coerce.number<string|number>().int().positive().nullable().optional(),
  status: z.string().min(1, "Required"),
  hireDate: z.string().optional(),
  vestingMonths: z.coerce.number<string | number>().min(0).max(120).optional(),
  notes: z.string().optional(),
});

type AgentFormData = z.infer<typeof agentFormSchema>;

/** The commission profile: territory, manager, vesting and notes. It never creates a login, and an existing split only changes through approval. */
export function AgentProfileForm({ agent: editingAgent, nameSetByLogin, hasLogin, onClose }: { agent: PersonAgent | null; nameSetByLogin: boolean; hasLogin: boolean; onClose: () => void }) {
  const { toast } = useToast();
  const { data: agents } = useQuery<Agent[]>({ queryKey: ["/api/agents"] });
  const [profileProblem, setProfileProblem] = useState("");
  const form = useForm<z.input<typeof agentFormSchema>, unknown, AgentFormData>({
    resolver: zodResolver(agentFormSchema),
    defaultValues: {
      firstName: editingAgent?.firstName ?? "", lastName: editingAgent?.lastName ?? "", email: editingAgent?.email ?? "", phone: editingAgent?.phone ?? "",
      role: editingAgent?.role || "sales_rep", commissionSplitPercent: editingAgent?.commissionSplitPercent ?? 60, managerId: editingAgent?.managerId ?? null,
      territory: editingAgent?.territory ?? "", status: editingAgent?.status || "active", hireDate: editingAgent?.hireDate ? new Date(editingAgent.hireDate).toISOString().slice(0, 10) : "",
      vestingMonths: editingAgent?.vestingMonths ?? 3, notes: editingAgent?.notes ?? "",
    },
  });
  const { dirtyFields } = form.formState;
  const createAgent = useMutation({
    mutationFn: async (data: AgentFormData) => (await apiRequest("POST", "/api/agents", data)).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title: "Profile added" }); onClose(); },
    onError: (err: Error) => setProfileProblem(requestProblem(err,"The profile was not added. Your entries are still here. Check them, then try again.")),
  });
  const updateAgent = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: Partial<AgentFormData> }) =>
      (await apiRequest("PATCH", `/api/agents/${id}`, {...data,expectedUpdatedAt:editingAgent?.updatedAt??null})).json(),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["/api/agents"] }); toast({ title: "Profile saved" }); onClose(); },
    onError: (err: Error) => setProfileProblem(requestProblem(err,"The changes were not saved. Your entries are still here. Check them, then try again.")),
  });
  const onSubmit = async (data: AgentFormData) => {
    try {
      const { hireDate, commissionSplitPercent, ...rest } = data;
      const payload = {
        ...rest,
        ...(hireDate ? { hireDate: new Date(hireDate).toISOString() } : {}),
      };
      if (editingAgent) {
        // Send only what was changed, so an older stored value in another field cannot block the save.
        const changed = Object.fromEntries(Object.entries(payload).filter(([key]) => key in dirtyFields));
        if (!Object.keys(changed).length) { onClose(); return; }
        await updateAgent.mutateAsync({ id: editingAgent.id, data: changed });
      }
      else { await createAgent.mutateAsync({...payload,commissionSplitPercent}); }
    } catch { }
  };
  return <CrmDetailDrawer open onOpenChange={open=>{if(!open)onClose()}} dirty={form.formState.isDirty} saving={createAgent.isPending||updateAgent.isPending} title={editingAgent ? `Edit ${agentName(editingAgent)}` : "Add a commission profile"} description="Territory, manager and commission details. This does not create a login."
    footer={<><Button type="button" variant="outline" onClick={()=>{if(!form.formState.isDirty||window.confirm("Discard unsaved changes?"))onClose()}}>Cancel</Button><Button type="submit" form="agent-profile-form" disabled={createAgent.isPending || updateAgent.isPending} data-testid="button-save-agent">{createAgent.isPending || updateAgent.isPending ? "Saving…" : editingAgent ? "Save" : "Add profile"}</Button></>}>
    {profileProblem&&<p role="alert" className="mb-4 text-sm text-destructive" data-testid="agent-profile-problem">{profileProblem}</p>}
    <Form {...form}>
            <form id="agent-profile-form" onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-4">
              {!nameSetByLogin && <><div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="firstName" render={({ field }) => (
                  <FormItem><FormLabel>First name</FormLabel><FormControl><Input {...field} data-testid="input-first-name" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="lastName" render={({ field }) => (
                  <FormItem><FormLabel>Last name</FormLabel><FormControl><Input {...field} data-testid="input-last-name" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="email" render={({ field }) => (
                <FormItem><FormLabel>{hasLogin ? "Email (set by the linked login)" : "Email"}</FormLabel><FormControl><Input {...field} type="email" readOnly={hasLogin} data-testid="input-email" /></FormControl><FormMessage /></FormItem>
              )} /></>}
              <FormField control={form.control} name="phone" render={({ field }) => (
                <FormItem><FormLabel>Phone</FormLabel><FormControl><Input {...field} data-testid="input-phone" /></FormControl><FormMessage /></FormItem>
              )} />
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="role" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Role</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger data-testid="select-role"><SelectValue placeholder="Select role" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="sales_rep">Sales rep</SelectItem>
                        <SelectItem value="manager">Manager</SelectItem>
                        <SelectItem value="iso_agent">ISO agent</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />
                <FormField control={form.control} name="commissionSplitPercent" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Split % (rep receives)</FormLabel>
                    <FormControl><Input {...field} type="number" min={0} max={100} disabled={!!editingAgent} data-testid="input-commission" /></FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="territory" render={({ field }) => (
                  <FormItem><FormLabel>Territory</FormLabel><FormControl><Input {...field} data-testid="input-territory" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="managerId" render={({field})=><FormItem><FormLabel>Manager</FormLabel><FormControl><select className={directorySelectClass+" w-full"} value={field.value??""} onChange={e=>field.onChange(e.target.value?Number(e.target.value):null)}><option value="">No manager</option>{agents?.filter(a=>a.role==="manager"&&a.status==="active"&&a.id!==editingAgent?.id).map(a=><option key={a.id} value={a.id}>{a.firstName} {a.lastName}</option>)}</select></FormControl><FormMessage/></FormItem>}/>
                {(!editingAgent || statusLabel(editingAgent.status) !== "Archived") && <FormField control={form.control} name="status" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl><SelectTrigger data-testid="select-status"><SelectValue placeholder="Select status" /></SelectTrigger></FormControl>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )} />}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField control={form.control} name="hireDate" render={({ field }) => (
                  <FormItem><FormLabel>Start date</FormLabel><FormControl><Input {...field} type="date" data-testid="input-hire-date" /></FormControl><FormMessage /></FormItem>
                )} />
                <FormField control={form.control} name="vestingMonths" render={({ field }) => (
                  <FormItem><FormLabel>Vesting (months)</FormLabel><FormControl><Input {...field} type="number" min={0} max={120} placeholder="3" data-testid="input-vesting-months" /></FormControl><FormMessage /></FormItem>
                )} />
              </div>
              <FormField control={form.control} name="notes" render={({ field }) => (
                <FormItem><FormLabel>Notes and clawback terms</FormLabel><FormControl><Textarea {...field} rows={2} placeholder="Clawback terms, special conditions..." data-testid="textarea-notes" /></FormControl><FormMessage /></FormItem>
              )} />
            </form>
          </Form>
  </CrmDetailDrawer>;
}
