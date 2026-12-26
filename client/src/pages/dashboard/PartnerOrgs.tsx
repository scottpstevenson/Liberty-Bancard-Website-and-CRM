import { mayDiscard } from "@/lib/discard-changes";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { Link, useLocation, useSearch } from "wouter";
import { z } from "zod";
import { plural } from "@shared/crm-format";
import type { PartnerOrganization, PartnerOrgUser } from "@shared/schema";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { plainError } from "@/lib/report-error";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { PartnerOrgRetention } from "@/components/crm/PartnerOrgRetention";
import { PartnerWorkspace } from "@/components/crm/PartnerWorkspace";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";

const orgFormSchema = z.object({
  name: z.string().min(1, "Organization name is required"),
  slug: z.string().min(1, "Enter a web address name").regex(/^[a-z0-9-]+$/, "Use lowercase letters, numbers and hyphens only"),
  logoUrl: z.string().url("Enter a full web address, starting with https://").optional().or(z.literal("")),
  primaryColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Choose a color").default("#2563eb"),
  tagline: z.string().optional(),
  commissionRate: z.preprocess((v) => typeof v === "string" && !v.trim() ? undefined : v, z.coerce.number({ error: "Enter the agreed percent" }).min(0, "Enter 0 to 100").max(100, "Enter 0 to 100")),
  contactName: z.string().optional(),
  email: z.string().email().optional().or(z.literal("")),
  phone: z.string().optional(),
  notes: z.string().optional(),
  status: z.string().default("active"),
});

const userFormSchema = z.object({
  firstName: z.string().min(1, "First name is required"),
  lastName: z.string().optional(),
  email: z.string().email("Enter an email address"),
  role: z.string().default("member"),
});

type OrgFormData = z.infer<typeof orgFormSchema>;
type UserFormData = z.infer<typeof userFormSchema>;

interface OrgPerformance extends PartnerOrganization { dealCount: number; closedDealCount: number; leadCount: number }
const PERFORMANCE = "/api/partner-orgs-performance";
const refresh = () => queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/partner-org") || String(q.queryKey[0]).startsWith("/api/operations/partners/") });
const STATUS: Record<string, string> = { active: "Active", inactive: "Inactive", suspended: "Suspended", archived: "Archived" };
const dialogShell = "flex max-h-[85dvh] max-w-lg flex-col gap-0 p-0";
const footer = "flex justify-end gap-2 border-t p-4 pb-[max(1rem,env(safe-area-inset-bottom))]";
const input = "min-h-11 text-base md:text-sm";

/** Who can sign in to the partner portal for this organization. */
function SignInsDialog({ org, onClose }: { org: PartnerOrganization; onClose: () => void }) {
  const { toast } = useToast();
  const path = `/api/partner-orgs/${org.id}/users`;
  const users = useCrmQuery<PartnerOrgUser[]>({ queryKey: [path] });
  const form = useForm<z.input<typeof userFormSchema>, unknown, UserFormData>({ resolver: zodResolver(userFormSchema), defaultValues: { firstName: "", lastName: "", email: "", role: "member" } });
  const add = useMutation({
    mutationFn: async (data: Partial<UserFormData>) => (await apiRequest("POST", path, data)).json(),
    onSuccess: () => { void refresh(); toast({ title: "Invitation requested", description: "We email them a link to choose a password. If it does not arrive, use Send link again." }); form.reset(); },
    onError: (error) => toast({ title: "Sign-in not added", description: plainError(error), variant: "destructive" }),
  });
  const toggle = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => (await apiRequest("PATCH", `${path}/${id}`, { status })).json(),
    onSuccess: () => { void refresh(); toast({ title: "Sign-in updated" }); },
    onError: (error) => toast({ title: "Sign-in not updated", description: plainError(error), variant: "destructive" }),
  });
  const text = (name: "firstName" | "lastName" | "email", label: string, testId: string, type = "text") => (
    <FormField control={form.control} name={name} render={({ field }) => <FormItem><FormLabel>{label}</FormLabel><FormControl><Input {...field} type={type} autoComplete="off" className={input} data-testid={testId} /></FormControl><FormMessage /></FormItem>} />
  );
  const { isDirty } = form.formState;
  const leave = () => { if (!add.isPending && mayDiscard(isDirty)) onClose(); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className={dialogShell}>
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>Portal sign-ins</DialogTitle><DialogDescription>{org.name}</DialogDescription></DialogHeader>
        <div className="flex-1 space-y-5 overflow-y-auto p-4">
          {users.isError ? <p role="alert" className="text-sm">Sign-ins could not be loaded. <button type="button" className="min-h-11 underline" onClick={() => void users.refetch()}>Try again</button></p>
            : !users.data ? <p role="status" className="text-sm">Loading sign-ins…</p>
            : users.data.length === 0 ? <p className="text-sm text-muted-foreground">Nobody can sign in yet.</p>
            : <ul className="divide-y rounded-lg border">{users.data.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 p-3 text-sm" data-testid={`row-user-${u.id}`}>
                <div className="min-w-0"><p className="font-medium">{u.firstName} {u.lastName}</p><p className="break-all text-muted-foreground">{u.email}</p><p className="text-muted-foreground">{u.role === "admin" ? "Manages the team" : "Team member"}, {u.status === "active" ? "can sign in" : u.status === "pending" ? "invited, no password yet" : "sign-in turned off"}</p></div>
                {u.status === "pending" ? <Button variant="outline" className="min-h-11 shrink-0" disabled={add.isPending} onClick={() => add.mutate({ firstName: u.firstName, email: u.email })} data-testid={`button-resend-user-${u.id}`}>Send link again</Button>
                : <Button variant="outline" className="min-h-11 shrink-0" disabled={toggle.isPending} onClick={() => toggle.mutate({ id: u.id, status: u.status === "active" ? "inactive" : "active" })} data-testid={`button-${u.status === "active" ? "deactivate" : "activate"}-user-${u.id}`}>{u.status === "active" ? "Turn off" : "Turn on"}</Button>}
              </li>))}</ul>}
          <Form {...form}><form id="add-sign-in" onSubmit={form.handleSubmit((d) => add.mutate(d))} className="grid gap-3 sm:grid-cols-2">
            <h3 className="font-semibold sm:col-span-2">Add a sign-in</h3>
            {text("firstName", "First name", "input-user-first-name")}{text("lastName", "Last name (optional)", "input-user-last-name")}{text("email", "Email", "input-user-email", "email")}
            <p className="text-sm text-muted-foreground sm:col-span-2">They choose their own password from an emailed link, which works for 72 hours.</p>
          </form></Form>
        </div>
        <div className={footer}><Button variant="outline" className="min-h-11" onClick={leave}>Close</Button><Button type="submit" form="add-sign-in" className="min-h-11" disabled={add.isPending} data-testid="button-invite-user">{add.isPending ? "Adding…" : "Add sign-in"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

function OrgDialog({ org, onClose }: { org: PartnerOrganization | null; onClose: () => void }) {
  const { toast } = useToast();
  const form = useForm<z.input<typeof orgFormSchema>, unknown, OrgFormData>({
    resolver: zodResolver(orgFormSchema),
    defaultValues: {
      name: org?.name ?? "", slug: org?.slug ?? "", logoUrl: org?.logoUrl ?? "", primaryColor: org?.primaryColor ?? "#2563eb", tagline: org?.tagline ?? "",
      commissionRate: org ? org.commissionRate ?? (org.partnerId ? 0 : "") : "", contactName: org?.contactName ?? "", email: org?.email ?? "", phone: org?.phone ?? "", notes: org?.notes ?? "", status: org?.status ?? "active",
    },
  });
  const save = useMutation({
    mutationFn: async (data: OrgFormData) => (await apiRequest(org ? "PATCH" : "POST", org ? `/api/partner-orgs/${org.id}` : "/api/partner-orgs", data)).json(),
    onSuccess: () => { void refresh(); toast({ title: org ? "Changes saved" : "Partner organization added" }); onClose(); },
    onError: (error) => toast({ title: org ? "Changes not saved" : "Partner organization not added", description: plainError(error), variant: "destructive" }),
  });
  const text = (name: "name" | "slug" | "logoUrl" | "tagline" | "contactName" | "email" | "phone" | "commissionRate", label: string, testId: string, more: { type?: string; inputMode?: "decimal"; help?: string } = {}) => (
    <FormField control={form.control} name={name} render={({ field }) => <FormItem><FormLabel>{label}</FormLabel><FormControl><Input {...field} value={field.value as string} type={more.type} inputMode={more.inputMode} className={input} data-testid={testId}
      onChange={(e) => field.onChange(name === "slug" ? e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-") : e.target.value)} /></FormControl>{more.help && <p className="text-xs text-muted-foreground">{more.help}</p>}<FormMessage /></FormItem>} />
  );
  const { isDirty } = form.formState;
  const leave = () => { if (!save.isPending && mayDiscard(isDirty)) onClose(); };
  return (
    <Dialog open onOpenChange={(open) => { if (!open) leave(); }}>
      <DialogContent className={dialogShell}>
        <DialogHeader className="border-b p-4 pr-12"><DialogTitle>{org ? `Edit ${org.name}` : "Add partner organization"}</DialogTitle><DialogDescription>Shown on the partner's own portal and public page.</DialogDescription></DialogHeader>
        <Form {...form}><form id="partner-org" onSubmit={form.handleSubmit((d) => save.mutate(d))} className="grid flex-1 gap-4 overflow-y-auto p-4 sm:grid-cols-2">
          {text("name", "Organization name", "input-org-name")}
          {text("slug", "Web address name", "input-org-slug", { help: "The page opens at /partner/ followed by this name." })}
          {text("contactName", "Contact name", "input-org-contact")}
          {text("email", "Email", "input-org-email", { type: "email" })}
          {text("phone", "Phone", "input-org-phone", { type: "tel" })}
          {org?.partnerId ? <p className="self-center text-sm text-muted-foreground">Commission {org.commissionRate == null ? "is not recorded" : `is ${org.commissionRate}%`}. It is kept on the connected partner record.</p> : text("commissionRate", "Commission, percent", "input-org-commission", { inputMode: "decimal", help: "From the signed agreement." })}
          {text("logoUrl", "Logo web address (optional)", "input-org-logo")}
          {text("tagline", "Tagline (optional)", "input-org-tagline")}
          <FormField control={form.control} name="primaryColor" render={({ field }) => <FormItem><FormLabel>Brand color</FormLabel><FormControl><input type="color" value={field.value} onChange={field.onChange} className="block h-11 w-20 cursor-pointer rounded border border-input bg-background p-1" data-testid="input-org-color" /></FormControl><FormMessage /></FormItem>} />
          <FormField control={form.control} name="notes" render={({ field }) => <FormItem className="sm:col-span-2"><FormLabel>Notes</FormLabel><FormControl><Textarea {...field} rows={2} className="text-base md:text-sm" data-testid="input-org-notes" /></FormControl><FormMessage /></FormItem>} />
        </form></Form>
        <div className={footer}><Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={leave}>Cancel</Button><Button type="submit" form="partner-org" className="min-h-11" disabled={save.isPending} data-testid="button-submit-org">{save.isPending ? "Saving…" : "Save"}</Button></div>
      </DialogContent>
    </Dialog>
  );
}

export default function PartnerOrgs() {
  const { toast } = useToast();
  const [, navigate] = useLocation();
  const selected = Number(new URLSearchParams(useSearch()).get("org")) || null;
  const [editing, setEditing] = useState<PartnerOrganization | "new" | null>(null);
  const [signIns, setSignIns] = useState<PartnerOrganization | null>(null);
  const query = useCrmQuery<OrgPerformance[]>({ queryKey: [PERFORMANCE] });
  const orgs = query.data ?? [], org = selected ? orgs.find((o) => o.id === selected) : undefined;
  const href = (id: number) => `/dashboard/partner-orgs?org=${id}`;
  const dialogs = <>
    {editing && <OrgDialog key={editing === "new" ? "new" : editing.id} org={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    {signIns && <SignInsDialog org={signIns} onClose={() => setSignIns(null)} />}
  </>;

  if (org) return <CrmPage><PartnerWorkspace key={org.id} org={org} actions={<>
    <Button variant="outline" className="min-h-11" onClick={() => setEditing(org)} data-testid={`button-edit-${org.id}`}>Edit</Button>
    <Button variant="outline" className="min-h-11" onClick={() => setSignIns(org)} data-testid={`button-manage-users-${org.id}`}>Portal sign-ins</Button>
    {org.slug && <Button variant="outline" className="min-h-11" data-testid={`button-copy-portal-${org.id}`} onClick={() => void navigator.clipboard.writeText(`${window.location.origin}/partner/${org.slug}`).then(() => toast({ title: "Partner page link copied" }), () => toast({ title: "The link was not copied", description: `${window.location.origin}/partner/${org.slug}`, variant: "destructive" }))}>Copy page link</Button>}
    <PartnerOrgRetention id={org.id} name={org.name} archived={org.status === "archived"} />
  </>} />{dialogs}</CrmPage>;

  const badge = (o: OrgPerformance) => <Badge variant={o.status === "active" ? "secondary" : "outline"} data-testid={`badge-status-${o.id}`}>{STATUS[o.status ?? "active"] ?? "Unknown"}</Badge>;
  const won = (o: OrgPerformance) => o.dealCount ? `${o.closedDealCount} of ${o.dealCount} won` : "No deals yet";
  return (
    <CrmPage className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CrmPageHeader title="Partner organizations" titleTestId="text-page-title" />
        <Button className="min-h-11 gap-2" onClick={() => setEditing("new")} data-testid="button-create-org"><Plus className="h-4 w-4" /> Add organization</Button>
      </div>
      {query.isError ? <CrmDataState state={/^403:/.test(query.error?.message ?? "") ? "denied" : "unavailable"} message="Partner organizations could not be loaded." onRetry={() => void query.refetch()} />
        : !query.data ? <CrmDataState state="loading" message="Loading partner organizations…" /> : <>
        {selected && <p role="status" className="rounded-lg border bg-card p-4 text-sm">That partner organization was not found. Choose one below.</p>}
        <p className="text-sm text-muted-foreground">{plural(orgs.length, "organization")}</p>
        {orgs.length === 0 ? <p className="rounded-lg border bg-card p-4 text-sm" data-testid="text-no-orgs">No partner organizations yet. Add one to give a partner company its own portal.</p> : <>
          <div className="hidden rounded-lg border bg-card md:block"><Table className="table-fixed [&_td]:px-3 [&_td]:!py-0 [&_th]:px-3" aria-label="Partner organizations">
            <TableHeader><TableRow><TableHead className="w-[36%]">Organization</TableHead><TableHead>Contact</TableHead><TableHead>Commission</TableHead><TableHead>Contacts</TableHead><TableHead>Deals</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>{orgs.map((o) => <TableRow key={o.id} className="h-14 cursor-pointer" onClick={() => navigate(href(o.id))} data-testid={`row-org-${o.id}`}>
              <TableCell className="truncate"><Link href={href(o.id)} className="font-medium hover:underline" title={o.name} onClick={(e) => e.stopPropagation()}>{o.name}</Link></TableCell>
              <TableCell className="truncate" title={o.contactName || o.email || undefined}>{o.contactName || o.email || "Not recorded"}</TableCell>
              <TableCell>{o.commissionRate == null ? "Not recorded" : `${o.commissionRate}%`}</TableCell><TableCell className="tabular-nums">{o.leadCount}</TableCell><TableCell data-testid={`text-deal-count-${o.id}`}>{won(o)}</TableCell><TableCell>{badge(o)}</TableCell>
            </TableRow>)}</TableBody>
          </Table></div>
          <ul className="space-y-2 md:hidden">{orgs.map((o) => <li key={o.id}><Link href={href(o.id)} className="block rounded-lg border bg-card p-3 text-sm"><span className="flex items-start justify-between gap-2"><span className="font-medium">{o.name}</span>{badge(o)}</span><span className="block text-muted-foreground">{o.contactName || o.email || "No contact recorded"}</span><span className="block text-muted-foreground">{plural(o.leadCount, "contact")}. {won(o)}.</span></Link></li>)}</ul>
        </>}
      </>}
      {dialogs}
    </CrmPage>
  );
}
