/**
 * What went wrong, in words a person can use.
 *
 * `ApiRequestError.message` keeps the established `"<status>: <raw body>"` form because many callers branch on it.
 * It is never for display: show `userMessage`, `humanErrorMessage(error)` or `describeReadError(error)` instead.
 * The toast layer and DashboardErrorState apply the same cleaning to whatever text reaches them.
 */
export class ApiRequestError extends Error {
  readonly status: number;
  readonly rawBody: string;
  /** The server's stable code, for branching. */
  readonly code?: string;
  /** Safe to show. */
  readonly userMessage: string;
  constructor(status: number, rawBody: string) {
    super(`${status}: ${rawBody}`);
    this.name = "ApiRequestError";
    this.status = status;
    this.rawBody = rawBody;
    const body = jsonObject(rawBody);
    this.code = codeOf(body);
    this.userMessage = messageForResponse(status, rawBody);
  }
}

export const GENERIC_ERROR = "Something went wrong. Try again.";
const TIMEOUT = "This took too long. Try again in a moment.";
const OFFLINE = "The CRM could not be reached. Check your connection and try again.";

type Body = Record<string, unknown>;
function jsonObject(text: string): Body | undefined {
  const start = text.indexOf("{");
  if (start < 0) return undefined;
  const end = jsonEnd(text, start);
  if (end < 0) return undefined;
  try {
    const parsed: unknown = JSON.parse(text.slice(start, end));
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Body : undefined;
  } catch {
    return undefined;
  }
}
/** Index just past the object that opens at `start`, or -1. */
function jsonEnd(text: string, start: number): number {
  let depth = 0;
  let quoted = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") depth++;
    else if ((c === "}" || c === "]") && --depth === 0) return i + 1;
  }
  return -1;
}
const codeOf = (body: Body | undefined): string | undefined =>
  typeof body?.code === "string" ? body.code : typeof body?.error === "string" ? body.error : undefined;

const NETWORK = /failed to fetch|networkerror|load failed|fetch failed|network request failed|^network error$/i;
const TIMED_OUT = /signal timed out|aborted due to timeout|request timed out|signal is aborted|operation was aborted|user aborted/i;
const CODE_ONLY = /^[A-Za-z0-9]+(?:[_.:-][A-Za-z0-9]+)*_[A-Za-z0-9_]+(?::\S*)?$/;
const SCREAMING_CODE = /\b[A-Z][A-Z0-9]*_[A-Z0-9_]*[A-Z0-9]\b/;
const TECHNICAL: readonly RegExp[] = [
  /<(?:!doctype|html|head|body|pre|div|title|script|style|center|h1)\b/i,
  /(?:^|\n)\s+at\s+\S|\bat\s+(?:async\s+)?[\w.$<>]+\s+\(|\/node_modules\/|\.(?:[cm]?[jt]sx?):\d+/,
  /\b(?:Type|Reference|Syntax|Range|Drizzle\w*|Postgres|Database)Error\b|\bZodError\b/,
  /cannot read propert|is not a function|is not defined|undefined is not|unexpected (?:token|end of)|JSON\.parse|not valid JSON|is not iterable|cannot destructure/i,
  /failed query:|\bSQLSTATE\b|violates [\w-]+ (?:key )?constraint|violates (?:foreign|unique|check|not-null)|duplicate key value|syntax error at or near|invalid input syntax for|cancell?ing statement due to|null value in column|deadlock detected|current transaction is aborted/i,
  /\b(?:relation|column|function|type|schema|operator|constraint|index) "?[\w.]+"? (?:of relation|does not exist|already exists)/i,
  /\bselect\s+(?:"|\*|count\(|distinct\b)|\b(?:insert\s+into|delete\s+from)\s+"?\w+"?\s*(?:\(|where|values)|\bupdate\s+"?\w+"?\s+set\s+"?\w+"?\s*=/i,
  /remaining connection slots|connection terminated|timeout exceeded when trying to connect|too many clients/i,
  /\bE(?:CONN[A-Z]+|NOTFOUND|TIMEDOUT|AI_AGAIN|PIPE|HOSTUNREACH|ACCES|NOENT)\b|socket hang up|getaddrinfo/,
  /process\.env|\[object Object\]|TRANSPORT[ _]OUTCOME[ _]UNKNOWN/i,
];
/** Text written by a machine for a developer: markup, SQL, stack traces, runtime errors. */
export function isTechnicalText(text: string): boolean {
  return TECHNICAL.some((pattern) => pattern.test(text));
}
const isReadable = (text: unknown): text is string =>
  typeof text === "string" && text.trim() !== "" && !CODE_ONLY.test(text.trim()) && !SCREAMING_CODE.test(text)
    && !isTechnicalText(text) && !/^[[{]/.test(text.trim());

/** A one-word code such as "Unauthorized" or "forbidden" is a label, not an explanation. */
const isSentence = (text: unknown): text is string => isReadable(text) && /\s/.test(text.trim());

export function statusMessage(status: number): string {
  if (status === 401) return "Your session has ended. Sign in again to continue.";
  if (status === 403) return "Your account does not have access to this.";
  if (status === 404) return "This could not be found. It may have been moved or removed.";
  if (status === 408 || status === 504) return TIMEOUT;
  if (status === 409) return "This changed while you were working. Refresh and try again.";
  if (status === 413) return "That is too large to send.";
  if (status === 429) return "Too many requests. Wait a moment and try again.";
  if (status === 503) return "This is not available right now. Try again shortly.";
  if (status >= 500) return "The CRM could not complete this. Try again shortly.";
  return "This could not be completed. Check what you entered and try again.";
}

const fieldLabel = (path: unknown): string => {
  const last = Array.isArray(path) ? [...path].reverse().find((part) => typeof part === "string") : path;
  if (typeof last !== "string" || !last) return "";
  const words = last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().replace(/ ids?$/, "");
  return words.charAt(0).toUpperCase() + words.slice(1);
};
/** Validation issue lists: `[{ path, message }]` or `{ field: ["message"] }`. */
function issuesMessage(issues: unknown): string | undefined {
  const lines = Array.isArray(issues)
    ? issues.flatMap((issue) => {
        const message = typeof issue === "string" ? issue : (issue as Body | null)?.message;
        if (!isReadable(message)) return [];
        const label = fieldLabel((issue as Body | null)?.path ?? (issue as Body | null)?.field);
        return [label ? `${label}: ${message}` : message];
      })
    : [];
  return lines.length ? Array.from(new Set(lines)).slice(0, 3).join(". ") : undefined;
}

function messageForResponse(status: number, rawBody: string): string {
  const text = rawBody.trim();
  const body = text.startsWith("{") ? jsonObject(text) : undefined;
  if (body) {
    const issues = status < 500
      ? issuesMessage(body.issues) ?? issuesMessage(body.errors) ?? issuesMessage(body.details) ?? embeddedIssues(body.message) ?? embeddedIssues(body.error)
      : undefined;
    // "Validation failed" alone does not say what to fix.
    if (issues && (!isSentence(body.message) || /^(?:validation|invalid)\b[\w ]{0,24}\.?$/i.test(body.message.trim()))) return issues;
    if (isSentence(body.message)) return body.message.trim();
    // An unexpected failure puts the exception in `error`; only a rejected request writes it for the reader.
    if (status < 500) {
      for (const value of [body.error, body.reason, body.detail]) if (isSentence(value)) return value.trim();
      if (isReadable(body.message) && !/^(?:unauthorized|forbidden|not found|bad request|conflict|error)\.?$/i.test(body.message.trim())) return body.message.trim();
    }
  } else if (status < 500 && isSentence(text) && text.length <= 300 && !/^(?:not found|bad request|payload too large|unprocessable entity|too many requests)$/i.test(text)) {
    return text;
  }
  return statusMessage(status);
}
function embeddedIssues(value: unknown): string | undefined {
  if (typeof value !== "string" || !value.trim().startsWith("[")) return undefined;
  try { return issuesMessage(JSON.parse(value)); } catch { return undefined; }
}

// At the start, after "Something failed: ", or anywhere when a body follows. "Deal 412: moved" is ordinary text.
const STATUS_PREFIX = /(^|[:–—(]\s*)([45]\d{2}):\s*|(\s)([45]\d{2}):\s*(?=[{<])/;
/**
 * Clean any text about to be shown. Text already fit to read is returned unchanged; `strict` (errors) also rejects
 * internal codes, which a success message may legitimately mention.
 */
export function toReadableText(text: string, options: { strict?: boolean; fallback?: string } = {}): string {
  const { strict = true, fallback = GENERIC_ERROR } = options;
  const value = text.trim();
  if (!value) return strict ? fallback : text;
  const prefixed = STATUS_PREFIX.exec(value);
  if (prefixed) {
    const status = Number(prefixed[2] ?? prefixed[4]);
    const lead = value.slice(0, prefixed.index + (prefixed[1] ?? prefixed[3]).length);
    const rest = value.slice(prefixed.index + prefixed[0].length);
    if (rest.startsWith("{")) {
      const end = jsonEnd(rest, 0);
      const body = end < 0 ? rest : rest.slice(0, end);
      const tail = end < 0 ? "" : rest.slice(end);
      return `${lead && isReadable(lead) ? lead : ""}${messageForResponse(status, body)}${tail.trim() && isReadable(tail) ? ` ${tail.trim()}` : ""}`;
    }
    return `${lead && isReadable(lead) ? lead : ""}${messageForResponse(status, rest)}`;
  }
  if (NETWORK.test(value)) return OFFLINE;
  if (TIMED_OUT.test(value)) return TIMEOUT;
  const brace = value.search(/\{\s*"/);
  if (brace >= 0) {
    const body = jsonObject(value.slice(brace));
    if (body) {
      const lead = value.slice(0, brace);
      const inner = [body.message, body.reason, body.error].find(isSentence);
      return `${lead && isReadable(lead) ? lead : ""}${inner?.trim() ?? fallback}`;
    }
  }
  if (value.startsWith("[")) {
    const issues = embeddedIssues(value);
    if (issues) return issues;
  }
  if (isTechnicalText(value)) return fallback;
  if (strict && (CODE_ONLY.test(value) || SCREAMING_CODE.test(value))) return fallback;
  return text;
}

/** The sentence to show for any thrown value. */
export function humanErrorMessage(error: unknown, fallback: string = GENERIC_ERROR): string {
  if (error instanceof ApiRequestError) return error.userMessage;
  const name = (error as { name?: unknown } | null)?.name;
  if (name === "TimeoutError" || name === "AbortError") return TIMEOUT;
  const text = typeof error === "string" ? error : (error as { message?: unknown } | null)?.message;
  return typeof text === "string" && text.trim() ? toReadableText(text, { fallback }) : fallback;
}

/** HTTP status of a failed request, from the typed error or the established message form. */
export function errorStatus(error: unknown): number | undefined {
  if (error instanceof ApiRequestError) return error.status;
  const match = /^([1-5]\d{2})\b/.exec(String((error as { message?: unknown } | null)?.message ?? ""));
  return match ? Number(match[1]) : undefined;
}

export type ReadErrorKind = "timeout" | "offline" | "signed_out" | "no_access" | "ended" | "not_found" | "unavailable";
export interface ReadErrorDescription { kind: ReadErrorKind; title: string; message: string; canRetry: boolean }
/** Why a screen has nothing to show. Retry is offered only when trying again could help. */
export function describeReadError(error: unknown, subject = "This information"): ReadErrorDescription {
  const status = errorStatus(error);
  const message = humanErrorMessage(error);
  const code = error instanceof ApiRequestError ? error.code ?? "" : "";
  if (status === 410 || /(?:REVOKED|EXPIRED|SHARING_ENDED|SHARE_ENDED)$/i.test(code))
    return { kind: "ended", title: "Sharing has ended", message: `${subject} is no longer shared with you. Ask the person who shared it if you still need it.`, canRetry: false };
  if (status === 401) return { kind: "signed_out", title: "You are signed out", message: statusMessage(401), canRetry: false };
  if (status === 403) return { kind: "no_access", title: "You do not have access", message: `Your account cannot open this. Ask an administrator if you need it.`, canRetry: false };
  if (status === 404) return { kind: "not_found", title: "Not found", message: `${subject} could not be found. It may have been moved or removed.`, canRetry: false };
  if (message === TIMEOUT || status === 408 || status === 504)
    return { kind: "timeout", title: "This is taking too long", message: `${subject} did not load in time. Nothing is missing or lost; try again.`, canRetry: true };
  if (message === OFFLINE) return { kind: "offline", title: "No connection", message: OFFLINE, canRetry: true };
  return { kind: "unavailable", title: `${subject} could not be loaded`, message: status === undefined || status >= 500 ? "This is a loading problem, not an empty result. Try again." : message, canRetry: true };
}
