import { useQuery } from "@tanstack/react-query";
import { getCsrfToken } from "@/lib/queryClient";
import { readDeadline } from "@/lib/read-deadline";
import type { PartnerData } from "./PartnerDashboard";

export type PortalMember = { user: { id: number; email: string; firstName: string; lastName: string | null; role: string }; org: { id: number; name: string; slug: string; logoUrl: string | null } };
/** One sign-in can open a partner's own page, their organization, or both. */
export type PortalSession = { partner: PartnerData | null; ownPartnerLogin: boolean; member: PortalMember | null };
export const PORTAL_SESSION = ["/api/partner-portal/session"];

export class PortalError extends Error { constructor(message: string, readonly status: number) { super(message); } }
/** Requests from the partner portal. The staff client is not used here: it would send a partner to the staff sign-in. */
export async function portalRequest<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const csrf = method === "GET" ? null : getCsrfToken();
  let response: Response;
  try {
    response = await fetch(path, { method, credentials: "include", cache: "no-store", signal: signal && readDeadline(signal, 20000), headers: { ...(body === undefined ? {} : { "Content-Type": "application/json" }), ...(csrf ? { "X-CSRF-Token": csrf } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch { throw new PortalError("We could not reach the server. Check your connection and try again.", 0); }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new PortalError(response.status === 429 ? "Too many tries. Wait a few minutes and try again." : data?.message || "Something went wrong. Try again.", response.status);
  return data as T;
}
export const usePortalSession = () => useQuery<PortalSession, PortalError>({
  queryKey: PORTAL_SESSION, queryFn: ({ signal }) => portalRequest<PortalSession>("GET", PORTAL_SESSION[0], undefined, signal), retry: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: true,
});
