import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CrmDetailDrawer } from "@/components/crm/CrmPresentation";
import { RepInvitationForm } from "@/components/crm/RepInvitationForm";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

type InviteRole = "agent" | "manager";
const ROLES: ReadonlyArray<readonly [role: InviteRole | "profile", name: string, access: string]> = [
  ["agent", "Sales rep", "Sees only the customers and work they own. Gets a login and a commission profile."],
  ["manager", "Manager", "Sees every customer, deal and team report. Cannot manage logins or roles. Gets a login and a commission profile."],
  ["profile", "Someone without a login", "Only a commission profile, for an outside agent who never signs in."],
];
const EMPTY = { firstName: "", lastName: "", email: "" };

/** Asks for the role first, because it decides what the person can see and whether a login is made. */
export function InvitePerson({ onClose, onProfileOnly }: { onClose: () => void; onProfileOnly: () => void }) {
  const { toast } = useToast(), queryClient = useQueryClient();
  const [role, setRole] = useState<InviteRole | null>(null), [person, setPerson] = useState(EMPTY);
  const invite = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/activation/provision-rep", { ...person, role })).json() as Promise<{ inviteDisposition: string }>,
    onSuccess: ({ inviteDisposition }) => {
      void queryClient.invalidateQueries({ queryKey: ["/api/agents"] });
      const sent = inviteDisposition === "sent";
      toast({ title: sent ? "Invitation sent" : "Account made, but no invitation was sent", description: sent ? "The link in it works for 72 hours." : "Open the person, choose Access, then Resend invitation.", variant: sent ? undefined : "destructive" });
      onClose();
    },
  });
  const chosen = ROLES.find(([value]) => value === role);
  return <CrmDetailDrawer open onOpenChange={open => { if (!open) onClose(); }} dirty={!!(person.firstName || person.lastName || person.email)} saving={invite.isPending}
    title={chosen ? `Invite a ${chosen[1].toLowerCase()}` : "Invite a person"} description={chosen ? "This makes their login and emails them a link to set a password." : "Choose what they will do. You can change it later."}>
    {!role ? <ul className="space-y-2">{ROLES.map(([value, name, access]) => <li key={value}><button type="button" className="min-h-11 w-full rounded-md border p-3 text-left hover:bg-muted" data-testid={`invite-role-${value}`}
      onClick={() => value === "profile" ? onProfileOnly() : setRole(value)}><span className="block font-medium">{name}</span><span className="block text-sm text-muted-foreground">{access}</span></button></li>)}</ul>
      : <div className="space-y-4">
        <p className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"><span><span className="font-medium">{chosen![1]}.</span> {chosen![2]}</span><Button type="button" variant="outline" size="sm" className="min-h-11" disabled={invite.isPending} onClick={() => { invite.reset(); setRole(null); }}>Change role</Button></p>
        <RepInvitationForm value={person} onChange={setPerson} pending={invite.isPending} error={invite.error ? requestProblem(invite.error, "Check your connection, then look for the person in the list before you try again.") : undefined} onSubmit={() => invite.mutate()} />
      </div>}
    {!role && <p className="mt-4 text-sm text-muted-foreground">To add an administrator, invite a manager, then change their role under Access.</p>}
  </CrmDetailDrawer>;
}
