import { readDeadline } from "@/lib/read-deadline";
import { QueryClient, QueryFunction } from "@tanstack/react-query";
import { prepareWorkCreation, acknowledgeWorkCreation } from "./work-create-intent";
import { clearProtectedToasts } from "@/hooks/use-toast";
import { ApiRequestError } from "./api-error";
export { ApiRequestError, humanErrorMessage, describeReadError } from "./api-error";

export function getCsrfToken(): string | null {
  const match = document.cookie.match(
    new RegExp("(?:^|;\\s*)csrf_token=([^;]*)")
  );
  return match ? decodeURIComponent(match[1]) : null;
}

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const text = (await res.text()) || res.statusText;
    // The rule was switched on while this person was signed in: reread the account so the set-up screen opens.
    if (res.status === 403 && text.includes("TWO_FACTOR_SETUP_REQUIRED")) void queryClient.invalidateQueries({ queryKey: ["/api/auth/user"], exact: true });
    throw new ApiRequestError(res.status, text);
  }
}

/**
 * apiRequest() and the default query function throw `ApiRequestError`: `status`, `code` and `rawBody` are typed, and
 * `userMessage` is the sentence to show. Its `.message` is still `"<status>: <raw body>"`, so callers that branch on
 * the server's structured code can pass either the error or its message here. Returns an empty object for a body
 * that is not a JSON object (e.g. an HTML error page) instead of throwing.
 */
export function parseApiRequestError(error: string | Error): { code?: string; reason?: string } {
  const message = error instanceof ApiRequestError ? error.rawBody : typeof error === "string" ? error : error.message;
  const jsonStart = message.indexOf("{");
  if (jsonStart < 0) return {};
  try {
    const body = JSON.parse(message.slice(jsonStart));
    return {
      code: typeof body?.code === "string" ? body.code : body?.error,
      reason: typeof body?.message === "string" ? body.message : body?.reason,
    };
  } catch {
    return {};
  }
}

function readSignal(url:string, signal?:AbortSignal){
  const budget=url.startsWith("/api/inbox/items")?12000:
    /^\/api\/(outreach\/status|lead-ops\/|sunbiz\/|consent-audit)/.test(url)?8000:20000;
  return readDeadline(signal,budget);
}

export async function apiRequest(
  method: string,
  url: string,
  data?: unknown | undefined,
  additionalHeaders?: Record<string, string>,
  signal?: AbortSignal,
): Promise<Response> {
  const headers: Record<string, string> = { ...additionalHeaders };
  if (data) headers["Content-Type"] = "application/json";

  const upperMethod = method.toUpperCase();
  const taskCreation = upperMethod==="POST" && url==="/api/tasks";
  if (taskCreation) data = prepareWorkCreation(queryClient.getQueryData<{id:string}>(["/api/auth/user"])?.id,data);
  if (upperMethod !== "GET" && upperMethod !== "HEAD" && upperMethod !== "OPTIONS") {
    const csrfToken = getCsrfToken();
    if (csrfToken) headers["X-CSRF-Token"] = csrfToken;
  }

  const res = await fetch(url, {
    method,
    headers,
    body: data ? JSON.stringify(data) : undefined,
    credentials: "include",
    // Optional cancellation is used for reads. Durable commands retain their
    // existing idempotency/version/retry authority and are never auto-aborted.
    signal: upperMethod === "GET" || upperMethod === "HEAD" ? readSignal(url,signal) : undefined,
  });

  await throwIfResNotOk(res);
  if (taskCreation) {
    // Consume a clone before releasing the retry UUID. A failed/truncated
    // response body remains an unresolved intent, not a new creation.
    const accepted = await res.clone().json();
    if (!Number.isSafeInteger(accepted.id) || accepted.id<=0) throw new Error("Creation receipt unavailable. Retry the same intent.");
    acknowledgeWorkCreation(data);
  }
  return res;
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey, signal }) => {
    const res = await fetch(queryKey.join("/") as string, {
      credentials: "include",
      signal: readSignal(queryKey.join("/"),signal),
    });

    if (unauthorizedBehavior === "returnNull" && res.status === 401) {
      return null;
    }

    await throwIfResNotOk(res);
    return await res.json();
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});

import {actorIdentity,currentProtectedIdentity,advanceProtectedIdentity,currentProtectedGeneration,
  notifyProtectedIdentity,type ProtectedActor} from "./protected-actor";
export {actorIdentity,currentProtectedIdentity,protectedScope,protectedContextToken,subscribeProtectedIdentity} from "./protected-actor";
let protectedTransition:Promise<void>=Promise.resolve();
/** Explicit public families survive session changes; everything else fails
 * closed. Endpoint-family prefixes remain unchanged for existing invalidators. */
export function isProtectedQuery(key: readonly unknown[]) {
  const endpoint = typeof key[0] === "string" ? key[0] : "";
  return endpoint !== "/api/auth/user" && ![
    "/api/blog", "/api/public", "/api/locations", "/api/industries",
    "/api/testimonials", "/api/case-studies", "/api/faq", "/api/site",
  ].some(prefix => endpoint === prefix || endpoint.startsWith(prefix + "/"));
}
/** Ask the service worker to delete any private API cache an earlier release stored. The shipped worker no longer stores
 * any, so this only clears legacy data when the signed-in person changes or signs out. Absent worker: nothing to clear. */
function purgeWorkerPrivateCaches() {
  try {
    if (typeof navigator !== "undefined") navigator.serviceWorker?.controller?.postMessage({ type: "PURGE_PRIVATE_CACHES" });
  } catch { /* no worker to notify */ }
}
export async function transitionProtectedActor(actor: ProtectedActor | null) {
  const next = actorIdentity(actor);
  if (next === currentProtectedIdentity()) return protectedTransition;
  // Fence first; delayed reads must not be reused while cancellation settles.
  const generation=advanceProtectedIdentity(next);
  purgeWorkerPrivateCaches();
  clearProtectedToasts();
  protectedTransition=queryClient.cancelQueries({ predicate: q => isProtectedQuery(q.queryKey) }).then(()=>{
    if(generation===currentProtectedGeneration())
      queryClient.removeQueries({ predicate: q => isProtectedQuery(q.queryKey) });
  });
  notifyProtectedIdentity();
  await protectedTransition;
}
