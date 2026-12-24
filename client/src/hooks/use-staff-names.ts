import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";

/**
 * Turns a stored assignee address into a person's name, ignoring case and spaces. Never shows the address itself.
 * Reads the staff list every role may see; the assignment list only holds the people this account may assign work to,
 * so with that one a rep saw current colleagues as "Former owner".
 */
export function useStaffNames() {
  const query = useCrmQuery<Array<{ email: string; name: string }>>({
    queryKey: ["/api/records/staff", "names"], staleTime: 300_000,
    queryFn: async ({ signal }) => (await apiRequest("GET", "/api/records/staff?q=&reviewers=false", undefined, undefined, signal)).json(),
  });
  const names = new Map((Array.isArray(query.data) ? query.data : []).map(person => [person.email.trim().toLowerCase(), person.name]));
  return (assignee: string | null | undefined) => {
    const key = assignee?.trim().toLowerCase();
    if (!key) return "Unassigned";
    return names.get(key) || (query.data ? "Former owner" : query.isError ? "Name unavailable" : "Loading…");
  };
}
