import { parseApiRequestError } from "@/lib/queryClient";

/**
 * Turns a failed request into one plain sentence. Server text is used only when it is a written
 * sentence for a rejected request (4xx); server faults, HTML pages, codes and JSON never reach the screen.
 */
export function plainError(error: unknown, fallback = "Nothing was changed. Check your connection and try again."): string {
  const raw = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  const status = Number(/^(\d{3}):/.exec(raw)?.[1] ?? 0);
  if (/failed to fetch|networkerror|load failed/i.test(raw)) return "The CRM could not be reached. Check your connection and try again.";
  if (/abort|timed? ?out|deadline/i.test(raw)) return "The CRM took too long to answer. Try again in a moment.";
  if (status === 401) return "You are signed out. Sign in again to continue.";
  // The server answered, so the reader's connection is not the problem.
  if (status >= 500) return /connection/i.test(fallback) ? "Something went wrong on our side. Try again shortly, and tell an admin if it keeps happening." : fallback;
  const text = (status ? parseApiRequestError(raw).reason : raw)?.trim() ?? "";
  // A sentence: starts with a capital, has spaces, no markup, JSON, stack or database text.
  if (/^[A-Z“"].*\s.*[^\s]$/s.test(text) && text.length <= 240 && !/[{}<>]|_[a-z]|\bat \w+\.|sql|constraint|relation |column |unexpected token|status code/i.test(text)) return text;
  if (status === 403) return "Your account does not have access to do this. Ask an admin if you need it.";
  if (status === 404) return "This record is no longer available. Refresh the page.";
  if (status === 409) return "Someone else changed this record. Refresh the page and try again.";
  return fallback;
}
