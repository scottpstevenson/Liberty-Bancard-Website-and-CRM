import { useCrmQuery } from "@/hooks/use-crm-query";

/** Turns a stored assignee address into a person's name, ignoring case and spaces. Never shows the address itself. */
export function useStaffNames() {
  const query = useCrmQuery<{ items: Array<{ email: string; name: string }> }>({ queryKey: ["/api/operations/staff-options"], staleTime: 60_000 });
  const names = new Map((query.data?.items ?? []).map(person => [person.email.trim().toLowerCase(), person.name]));
  return (assignee: string | null | undefined) => {
    const key = assignee?.trim().toLowerCase();
    if (!key) return "Unassigned";
    return names.get(key) ?? (query.data ? "Former owner" : query.isError ? "Name unavailable" : "Loading…");
  };
}
