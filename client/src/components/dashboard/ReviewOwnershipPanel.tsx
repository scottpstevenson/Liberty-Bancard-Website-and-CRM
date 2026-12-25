import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { plural } from "@shared/crm-format";
import { TechnicalSection } from "@/components/operator/StatusSummary";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { requestProblem } from "@/lib/request-problem";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

type OwnerState = "ok" | "missing" | "not_reviewer" | "deactivated" | "not_configured";
interface ClassStatus {
  recordedPolicy: { ownerUserId: string; ownerEmail: string | null; dueHours: number; dueBusinessDays?: number } | null;
  ownerState: OwnerState;
  outstanding: number; withoutNotification: number; unassigned: number; ownerNoLongerValid: number; overdue: number;
}
type Classes = Record<"partner_application_request" | "privacy_request", ClassStatus>;
interface AdminUser { id: string; email: string; firstName?: string | null; lastName?: string | null; role: string; accountState?: string }

const CLASS_LABEL = { partner_application_request: "Partner applications", privacy_request: "Privacy requests" } as const;
const OWNER_TEXT: Record<OwnerState, string> = {
  ok: "",
  not_configured: "Nobody is chosen yet, so new requests arrive without an owner or a due time.",
  missing: "The person chosen no longer has an account. Choose someone else.",
  not_reviewer: "The person chosen is no longer an administrator or manager. Choose someone else.",
  deactivated: "The person chosen has a closed account. Choose someone else.",
};

/** Administrator-recorded owner and due hours for restricted review work. Nothing is assigned until one is saved. */
export function ReviewOwnershipPanel() {
  const { toast } = useToast();
  const { data, isError, refetch } = useQuery<{ classes: Classes }>({ queryKey: ["/api/admin/inbound-review-queue"] });
  const { data: users } = useQuery<AdminUser[]>({ queryKey: ["/api/admin/users"] });
  const [draft, setDraft] = useState<Record<string, { owner: string; hours: string; businessDays?: boolean }>>({});
  const nameOf = (u: AdminUser) => [u.firstName, u.lastName].filter(Boolean).join(" ").trim() || u.email;
  const reviewers = (users ?? []).filter((u) => ["admin", "manager"].includes(u.role) && (u.accountState ?? "active") === "active");

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["/api/admin/inbound-review-queue"] });
  const save = useMutation({
    mutationFn: async () => {
      const policy: Record<string, { ownerUserId: string; dueHours: number; dueBusinessDays?: number }> = {};
      for (const cls of Object.keys(CLASS_LABEL) as Array<keyof typeof CLASS_LABEL>) {
        const current = data?.classes[cls].recordedPolicy;
        const d = draft[cls];
        const owner = d?.owner ?? current?.ownerUserId ?? "";
        const hours = d?.hours ?? (current ? String(current.dueBusinessDays ?? current.dueHours) : "");
        const businessDays = d?.businessDays ?? (current?.dueBusinessDays !== undefined);
        if (owner && hours) policy[cls] = { ownerUserId: owner, dueHours: businessDays ? Number(hours) * 24 : Number(hours), ...(businessDays ? { dueBusinessDays: Number(hours) } : {}) };
      }
      await apiRequest("PUT", "/api/admin/inbound-review-policy", { policy });
    },
    onSuccess: () => { setDraft({}); refresh(); toast({ title: "Reviewers saved", description: "New requests go to them. Choose Assign waiting requests for ones already here." }); },
    onError: (e: Error) => toast({ title: "Reviewers were not saved", description: requestProblem(e, "Check each person and time, then try again."), variant: "destructive" }),
  });
  const reconcile = useMutation({
    mutationFn: async () => (await apiRequest("POST", "/api/admin/inbound-review-queue/reconcile", {})).json(),
    onSuccess: (r: { created: number; assigned: number; reassigned: number; preserved: number; stillUnassigned: number }) => {
      refresh();
      toast({ title: "Waiting requests assigned", description: `${r.assigned + r.reassigned} assigned, ${r.preserved} left as they were, ${r.stillUnassigned} still without an owner.` });
    },
    onError: (e: Error) => toast({ title: "Waiting requests were not assigned", description: requestProblem(e, "Try again."), variant: "destructive" }),
  });

  if (isError) return <div role="alert" className="text-sm">Who reviews requests could not be read. <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>Try again</Button></div>;
  if (!data) return null;
  const allSet = Object.values(data.classes).every((s) => s.ownerState === "ok");

  return (
    <div id="review-ownership"><TechnicalSection title={allSet ? "Who reviews requests" : "Who reviews requests (needs a person)"} testId="card-review-ownership">
      <div className="space-y-4">
        <p className="text-sm text-muted-foreground">
          New requests go to the person you choose here. Time is counted from when a request arrives. The person who asked is not shown a deadline.
        </p>
        {(Object.keys(CLASS_LABEL) as Array<keyof typeof CLASS_LABEL>).map((cls) => {
          const s = data.classes[cls];
          const d = draft[cls];
          const owner = d?.owner ?? s.recordedPolicy?.ownerUserId ?? "";
          const hours = d?.hours ?? (s.recordedPolicy ? String(s.recordedPolicy.dueBusinessDays ?? s.recordedPolicy.dueHours) : "");
          const businessDays = d?.businessDays ?? (s.recordedPolicy?.dueBusinessDays !== undefined);
          const ownerKnown = reviewers.some((r) => r.id === owner);
          return (
            <div key={cls} className="space-y-2 border-t pt-3" data-testid={`review-ownership-${cls}`}>
              <div className="text-sm font-medium">{CLASS_LABEL[cls]}</div>
              <div className="flex flex-wrap items-end gap-3">
                <label className="w-full space-y-1 text-sm sm:w-72">
                  <span className="block">Reviewer</span>
                  <Select value={owner} onValueChange={(v) => setDraft({ ...draft, [cls]: { owner: v, hours, businessDays } })}>
                    <SelectTrigger className="min-h-11 w-full" aria-label={`${CLASS_LABEL[cls]} owner`}><SelectValue placeholder="Choose a person" /></SelectTrigger>
                    <SelectContent>
                      {!ownerKnown && owner && <SelectItem value={owner}>{s.recordedPolicy?.ownerEmail ?? "Person chosen earlier"} (no longer available)</SelectItem>}
                      {reviewers.map((r) => <SelectItem key={r.id} value={r.id}>{nameOf(r)}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </label>
                <label className="space-y-1 text-sm">
                  <span className="block">Due after ({businessDays ? "business days" : "hours"})</span>
                  <Input className="min-h-11 w-28" type="number" min={1} max={businessDays ? 90 : 2160} value={hours} aria-label={`${CLASS_LABEL[cls]} due ${businessDays ? "business days" : "hours"}`}
                    onChange={(e) => setDraft({ ...draft, [cls]: { owner, hours: e.target.value, businessDays } })} />
                </label>
                <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={businessDays} onChange={e => setDraft({ ...draft, [cls]: { owner, hours: e.target.checked ? "2" : "48", businessDays: e.target.checked } })} />Count weekdays only (holidays still count)</label>
              </div>
              {s.ownerState !== "ok" && <p className="text-sm" data-testid={`review-owner-state-${cls}`}>{OWNER_TEXT[s.ownerState]}</p>}
              <p className="text-sm text-muted-foreground">{s.outstanding === 0 ? "None waiting." : [`${plural(s.outstanding, "request")} waiting`, s.unassigned && `${s.unassigned} without an owner`, s.ownerNoLongerValid && `${s.ownerNoLongerValid} with an owner who has left`, s.withoutNotification && `${s.withoutNotification} nobody was told about`, s.overdue && `${s.overdue} past due`].filter(Boolean).join(", ") + "."}</p>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" onClick={() => save.mutate()} disabled={save.isPending || Object.keys(draft).length === 0} data-testid="button-save-review-ownership">Save reviewers</Button>
          <Button variant="outline" className="min-h-11" onClick={() => reconcile.mutate()} disabled={reconcile.isPending} data-testid="button-reconcile-review-ownership">
            Assign waiting requests
          </Button>
        </div>
      </div>
    </TechnicalSection></div>
  );
}
