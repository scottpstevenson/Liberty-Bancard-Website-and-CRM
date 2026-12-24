// Keep local navigation context in the history entry, out of shared record URLs.
export function companyOrigin() {
  return { companyOrigin: window.location.pathname + window.location.search + window.location.hash };
}

export function companyReturn(state: unknown): string {
  const fallback = "/dashboard/contacts-leads?tab=companies";
  const path = (state as {companyOrigin?:unknown} | null)?.companyOrigin;
  if (typeof path !== "string" || !/^\/dashboard(?:[/?#]|$)/.test(path)) return fallback;
  const url = new URL(path, window.location.origin);
  if (url.origin !== window.location.origin || !/^\/dashboard(?:\/|$)/.test(url.pathname) ||
      /^\/dashboard\/companies\//.test(url.pathname)) return fallback;
  return url.pathname + url.search + url.hash;
}
