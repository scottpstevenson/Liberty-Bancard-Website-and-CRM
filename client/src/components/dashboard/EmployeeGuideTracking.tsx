import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { plainError } from "@/lib/report-error";
import type { EmployeeGuideProgress } from "@shared/employee-training";

const progressPath = "/api/training/progress";
const teamPath = "/api/training/team-progress";
type Guide = { key: string; name: string };
type Employee = { id: string; firstName: string | null; lastName: string | null; email: string | null };
type Change = { action: "assign"; dueOn: string | null } | { action: "sign_off" };

export function formatDueDate(date: string) {
  return new Date(date + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function useEmployeeGuideProgress() {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryKey = [progressPath, user?.id] as const;
  const result = useQuery<EmployeeGuideProgress[]>({
    queryKey, enabled: !!user?.id, queryFn: async () => (await apiRequest("GET", progressPath)).json(),
  });
  const complete = useMutation({
    mutationFn: async (id: string) => (await apiRequest("PUT", progressPath + "/" + encodeURIComponent(id))).json(),
    onSuccess: (saved: EmployeeGuideProgress) => {
      queryClient.setQueryData<EmployeeGuideProgress[]>(queryKey, existing => [
        ...(existing ?? []).filter(row => row.guideId !== saved.guideId), saved,
      ]);
      void queryClient.invalidateQueries({ queryKey: [teamPath] });
    },
    onError: () => toast({ title: "Couldn’t save guide completion", description: "Try again in a moment.", variant: "destructive" }),
  });
  return { ...result, complete };
}

function EmployeeGuideRow({ guide, value, pending, update }: {
  guide: Guide; value?: EmployeeGuideProgress; pending: boolean; update: (change: Change) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const due = draft ?? value?.dueOn ?? "";
  const status = value?.signedOffAt ? "Signed off" : value?.completedAt ? "Completed" : value?.assignedAt ? "Assigned" : "Not assigned";
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-40 flex-1">
        <p className="text-sm font-medium">{guide.name}</p>
        {value?.dueOn && <p className="text-xs text-muted-foreground">Due {formatDueDate(value.dueOn)}</p>}
      </div>
      <Badge variant={value?.signedOffAt ? "default" : "outline"}>{status}</Badge>
      {value?.completedAt ? (
        <Button variant="outline" className="min-h-11" disabled={pending || !!value.signedOffAt} onClick={() => update({ action: "sign_off" })}>
          {value.signedOffAt ? "Reviewed" : "Sign off"}
        </Button>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Input type="date" className="min-h-11 w-44" value={due} aria-label={"Due date for " + guide.name} onChange={event => setDraft(event.target.value)} />
          <Button variant="outline" className="min-h-11" disabled={pending} onClick={() => update({ action: "assign", dueOn: due || null })}>
            {value?.assignedAt ? "Save due date" : "Assign"}
          </Button>
        </div>
      )}
    </li>
  );
}

export function TeamGuideTracking({ guides }: { guides: Guide[] }) {
  const { user } = useAuth();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState("");
  const queryKey = [teamPath, user?.id] as const;
  const team = useQuery<{ employees: Employee[]; guides: EmployeeGuideProgress[] }>({
    queryKey, enabled: !!user?.id, queryFn: async () => (await apiRequest("GET", teamPath)).json(),
  });
  const change = useMutation({
    mutationFn: async ({ id, guide, body }: { id: string; guide: string; body: Change }) =>
      (await apiRequest("PUT", teamPath + "/" + encodeURIComponent(id) + "/" + encodeURIComponent(guide), body)).json(),
    onSuccess: (saved: EmployeeGuideProgress) => {
      queryClient.setQueryData<typeof team.data>(queryKey, existing => existing && ({
        ...existing, guides: [...existing.guides.filter(row => row.userId !== saved.userId || row.guideId !== saved.guideId), saved],
      }));
      void queryClient.invalidateQueries({ queryKey: [progressPath] });
    },
    onError: (error: Error) => toast({ title: "The training was not updated", description: plainError(error), variant: "destructive" }),
  });
  const selected = team.data?.employees.find(employee => employee.id === selectedId) ?? team.data?.employees[0];
  const records = team.data?.guides.filter(record => record.userId === selected?.id) ?? [];
  const completed = records.filter(record => record.completedAt).length;
  const signedOff = records.filter(record => record.signedOffAt).length;
  return (
    <section aria-label="Employee guide progress" className="mb-6 overflow-hidden rounded-xl border bg-card" data-testid="team-guide-progress">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b bg-muted/30 px-4 py-4">
        <div><h2 className="text-base font-semibold">Employee guide progress</h2>
          {selected && <p className="mt-1 text-sm text-muted-foreground">{completed} of {guides.length} completed · {signedOff} signed off</p>}
        </div>
        {selected && <label className="grid gap-1 text-xs font-medium">Employee
          <select value={selected.id} onChange={event => setSelectedId(event.target.value)} className="min-h-11 max-w-64 rounded-md border bg-background px-3 text-base md:text-sm">
            {team.data?.employees.map(employee => <option key={employee.id} value={employee.id}>
              {[employee.firstName, employee.lastName].filter(Boolean).join(" ") || employee.email || employee.id}
            </option>)}
          </select>
        </label>}
      </header>
      {team.isPending && <p role="status" className="p-4 text-sm text-muted-foreground">Loading guide progress…</p>}
      {team.isError && <div role="status" className="flex items-center gap-3 p-4 text-sm">Couldn’t load guide progress. <Button size="sm" variant="outline" onClick={() => team.refetch()}>Retry</Button></div>}
      {team.isSuccess && !selected && <p className="p-4 text-sm text-muted-foreground">There are no active employees.</p>}
      {selected && <ul className="divide-y">
        {guides.map(guide => <EmployeeGuideRow key={selected.id + "/" + guide.key} guide={guide}
          value={records.find(record => record.guideId === guide.key)} pending={change.isPending}
          update={body => change.mutate({ id: selected.id, guide: guide.key, body })} />)}
      </ul>}
    </section>
  );
}
