/** What a refused save means for the person editing. apiRequest throws `Error("<status>: <body>")`. */
export type SaveConflict = { field: string; current: unknown };
export type SaveProblem = {
  status: number | null;
  code: string | null;
  message: string;
  /** Set only when the server decided this account may open the other record. */
  existingContactId: number | null;
  currentVersion: number | null;
  conflicts: SaveConflict[];
};

export function readSaveProblem(error: unknown, noun = "record"): SaveProblem {
  const text = error instanceof Error ? error.message : String(error ?? "");
  const match = /^(\d{3}):\s*([\s\S]*)$/.exec(text);
  const status = match ? Number(match[1]) : null;
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(match?.[2] ?? "{}") ?? {}; } catch { /* An HTML error page is never shown. */ }
  const said = typeof body.message === "string" && body.message.length < 400 ? body.message : null;
  const message =
    status === null ? "No reply from the server, so this save was not confirmed. Your changes are still here. Check your connection and try again."
    : status === 401 ? "Your session ended. Sign in again in another tab, then save."
    : status === 403 || status === 404 ? `This ${noun} is no longer available to your account. Nothing was saved.`
    : status === 429 ? "Too many requests at once. Wait a moment, then save again."
    : status >= 500 ? "The server could not finish this save. Your changes are still here. Try again."
    : said ?? "Some of these values were not accepted. Check them and try again.";
  return {
    status, message,
    code: typeof body.code === "string" ? body.code : null,
    existingContactId: Number.isSafeInteger(body.existingContactId) ? body.existingContactId as number : null,
    currentVersion: Number.isSafeInteger(body.currentVersion) ? body.currentVersion as number : null,
    conflicts: Array.isArray(body.conflicts) ? (body.conflicts as SaveConflict[]).filter((c) => typeof c?.field === "string") : [],
  };
}
