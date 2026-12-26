import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";

/** Every unread message this person can see: the same number as the badge on Inbox. */
export function useUnreadCount() {
  return useCrmQuery<{ count: number; href: string }>({
    queryKey: ["/api/inbox/count?channel=all&filter=unread"],
    queryFn: async ({ signal }) => {
      const body = await (await apiRequest("GET", "/api/inbox/count?channel=all&filter=unread", undefined, undefined, signal)).json();
      if (!Number.isSafeInteger(body?.count) || body.count < 0) throw new Error("The unread count could not be read.");
      return body;
    },
    staleTime: 30_000, refetchInterval: 60_000,
  });
}
