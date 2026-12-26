import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { formatBusinessDate } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { mayDiscard } from "@/lib/discard-changes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Problem } from "./PartnerAuth";
import { PortalError, portalRequest, type PortalMember } from "./portal";

type Member = { id: number; email: string; firstName: string; lastName: string | null; role: string; status: string; createdAt: string | null };
const EMPTY = { firstName: "", lastName: "", email: "", role: "member" };
const STATUS: Record<string, string> = { active: "active", invited: "invited", pending: "invited" };

/** Who can sign in for the organization. Its administrators see this and can invite others. */
export function OrganizationTeam({ member }: { member: PortalMember }) {
  const { toast } = useToast();
  const team = useQuery<Member[], PortalError>({ queryKey: ["/api/partner-org/team", member.org.id, member.user.id], queryFn: ({ signal }) => portalRequest<Member[]>("GET", "/api/partner-org/team", undefined, signal), retry: false });
  const [form, setForm] = useState<typeof EMPTY | null>(null), [problem, setProblem] = useState("");
  const set = (key: keyof typeof EMPTY) => (e: { target: { value: string } }) => { const { value } = e.target; setForm(f => f && { ...f, [key]: value }); };
  const invite = useMutation<unknown, PortalError, typeof EMPTY>({
    mutationFn: values => portalRequest("POST", "/api/partner-org/invite-user", values),
    onSuccess: (_, values) => { toast({ title: "Invitation sent", description: `${values.firstName} can choose a password from the email.` }); setForm(null); void team.refetch(); },
    // 503: the person was added but the email did not go out, so the list has changed.
    onError: error => { setProblem(error.message); if (error.status === 503) void team.refetch(); },
  });
  const close = () => { if (mayDiscard(!!form && [form.firstName, form.lastName, form.email].some(v => v.trim()))) { setForm(null); setProblem(""); } };
  return <section className="space-y-4" aria-label="Team">
    {!form && <Button className="min-h-11" onClick={() => setForm(EMPTY)} data-testid="button-invite-member">Invite someone</Button>}
    {form && <form noValidate className="space-y-4 rounded-lg border bg-card p-4" onSubmit={e => {
      e.preventDefault();
      if (!form.firstName.trim() || !/^\S+@\S+\.\S+$/.test(form.email.trim())) return setProblem("Enter a first name and a full email address.");
      setProblem(""); invite.mutate(form);
    }}>
      <h2 className="font-semibold">Invite someone</h2>
      <Problem>{problem}</Problem>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1"><Label htmlFor="invite-first">First name</Label><Input id="invite-first" className="min-h-11" maxLength={100} value={form.firstName} onChange={set("firstName")} data-testid="input-invite-first" /></div>
        <div className="space-y-1"><Label htmlFor="invite-last">Last name (optional)</Label><Input id="invite-last" className="min-h-11" maxLength={100} value={form.lastName} onChange={set("lastName")} data-testid="input-invite-last" /></div>
        <div className="space-y-1"><Label htmlFor="invite-email">Email</Label><Input id="invite-email" type="email" className="min-h-11" value={form.email} onChange={set("email")} data-testid="input-invite-email" /></div>
        <div className="space-y-1"><Label htmlFor="invite-role">What they can do</Label>
          <select id="invite-role" className="min-h-11 w-full rounded-md border bg-background px-3 text-sm" value={form.role} onChange={set("role")} data-testid="select-invite-role"><option value="member">See merchants and proposals</option><option value="admin">Also invite people</option></select></div>
      </div>
      <p className="text-sm text-muted-foreground">We email them a link to choose their own password. It works for 72 hours.</p>
      <div className="flex flex-wrap gap-2"><Button type="submit" className="min-h-11" disabled={invite.isPending} data-testid="button-submit-invite">{invite.isPending ? "Sending…" : "Send invitation"}</Button><Button type="button" variant="outline" className="min-h-11" disabled={invite.isPending} onClick={close} data-testid="button-cancel-invite">Cancel</Button></div>
    </form>}
    {team.isError ? <div role="alert" className="text-sm">The team could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void team.refetch()}>Try again</Button></div>
      : !team.data ? <p role="status" className="text-sm">Loading the team…</p>
      : <ul className="divide-y rounded-lg border bg-card">{team.data.map(m => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm" data-testid={`row-member-${m.id}`}>
        <span className="min-w-0"><span className="block font-medium">{m.firstName} {m.lastName}</span><span className="block break-all text-muted-foreground">{m.email}</span></span>
        <span className="text-muted-foreground">{m.role === "admin" ? "Can invite people" : "Can see records"}, {STATUS[m.status] ?? "not active"}. Added {formatBusinessDate(m.createdAt)}</span></li>)}</ul>}
  </section>;
}
