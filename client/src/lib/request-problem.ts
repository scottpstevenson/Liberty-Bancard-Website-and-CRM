import { parseApiRequestError } from "@/lib/queryClient";

/** What to tell a person when a save or load fails: the server's own plain sentence when it gave one, otherwise what to do
 *  next. Never a status code, a raw body or a stack. */
export function requestProblem(error: unknown, fallback: string): string {
  const message = error instanceof Error ? error.message : "";
  const status = Number(/^(\d{3}):/.exec(message)?.[1] ?? 0);
  const reason = parseApiRequestError(message).reason?.trim();
  if (status >= 400 && status < 500 && reason && reason.length <= 300 && /\s/.test(reason) && !/[{}<>]|[A-Z_]{8,}|expected (string|number|object)/.test(reason)) return reason;
  if (!status && message && /\s/.test(message) && message.length <= 200 && !/fetch|network|JSON|undefined|null|intent|payload|shape/i.test(message)) return message;
  return fallback;
}
