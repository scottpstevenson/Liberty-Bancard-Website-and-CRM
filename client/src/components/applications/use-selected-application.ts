import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import type { MerchantApplication } from "@shared/schema";
import { parseLocalEntityId } from "@/lib/crm-destination-state";

/** The open application lives in the address, so Back, a reload and a shared link all keep it. */
export function useSelectedApplication() {
  const search = useSearch();
  const [path, navigate] = useLocation();
  const client = useQueryClient();
  const raw = new URLSearchParams(search).get("applicationId");
  const id = raw && parseLocalEntityId("contactId", raw) && Number(raw) <= 2147483647 ? Number(raw) : null;
  const key = ["/api/merchant-applications", id];
  const query = useQuery<MerchantApplication>({
    queryKey: key,
    enabled: id !== null,
    retry: false,
    queryFn: async () => {
      const res = await fetch(`/api/merchant-applications/${id}`, { credentials: "include" });
      if (!res.ok) throw new Error(res.status === 404 ? "missing" : res.status === 403 || res.status === 401 ? "denied" : "unavailable");
      return res.json();
    },
  });
  const go = (next: number | null) => {
    const params = new URLSearchParams(window.location.search);
    if (next === null) for (const name of ["applicationId", "reviewKind", "reviewId"]) params.delete(name);
    else params.set("applicationId", String(next));
    navigate(`${path}${params.size ? `?${params}` : ""}${window.location.hash}`);
  };
  return {
    id, query,
    open: (app: MerchantApplication) => { client.setQueryData(["/api/merchant-applications", app.id], app); go(app.id); },
    close: () => go(null),
    update: (app: MerchantApplication) => client.setQueryData(["/api/merchant-applications", app.id], app),
  };
}
