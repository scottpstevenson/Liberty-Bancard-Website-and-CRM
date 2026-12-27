import { metaConsentVersion, metaWebPaths } from "@shared/meta-web-events";

// A tab-local outbox survives reloads. Persist only an opaque event/ticket and
// allowlisted route, never a cookie, full URL, form answer or CRM receipt.
// A retry always requires a fresh permission check and live browser cookie.
type Pending = {
  name: "PageView" | "Lead";
  id: string;
  path: string;
  ticket?: string;
  created: number;
  tries: number;
  version?: string;
};
const storageKey = "lb_meta_web_pending";
const pending = new Map<string, Pending>();
const active = new Set<string>();
let restored = false;
const delays = [400, 1200, 3000, 8000, 20000, 60000];
function persist() {
  try {
    if (pending.size)
      sessionStorage.setItem(storageKey, JSON.stringify([...pending.values()]));
    else sessionStorage.removeItem(storageKey);
  } catch {
    /* Private browsing may restrict storage. Keep in-memory retries. */
  }
}
export function clearMetaDelivery() {
  pending.clear();
  persist();
}
type Allowed = (path: string) => boolean;
function attempt(item: Pending, allowed: Allowed) {
  const { id, name, path, ticket, version } = item;
  const finish = () => {
    active.delete(id);
    pending.delete(id);
    persist();
  };
  if (pending.get(id) !== item) return;
  if (
    Date.now() - item.created > 240000 ||
    item.created > Date.now() ||
    !allowed(path)
  )
    return finish();
  const retry = () => {
    if (pending.get(id) !== item) return;
    if (item.tries >= delays.length) {
      console.warn("[Meta web] retries exhausted", name);
      return finish();
    }
    const wait = delays[item.tries++];
    persist();
    window.setTimeout(() => attempt(item, allowed), wait);
  };
  try {
    const fbp = document.cookie.match(
      /(?:^|; *)_fbp=(fb\.\d\.\d{13}\.\d{1,20})(?:;|$)/,
    )?.[1];
    const fbc = document.cookie.match(
      /(?:^|; *)_fbc=(fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500})(?:;|$)/,
    )?.[1];
    if (!fbp) return retry();
    // CSRF_EXEMPT: PUBLIC_FLOW - anonymous consented measurement without session cookies.
    void fetch("/api/public/meta-events", {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "origin",
      keepalive: true,
      signal: AbortSignal.timeout(10000),
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        id,
        path,
        ticket,
        version,
        consent: true,
        fbp,
        fbc,
      }),
    })
      .then((r) => {
        if (r.ok) return finish();
        if (r.status >= 500 || r.status === 429 || r.status === 408)
          return retry();
        console.warn("[Meta web] rejected", name, r.status);
        finish();
      })
      .catch(retry);
  } catch {
    retry();
  }
}
function start(item: Pending, allowed: Allowed) {
  if (active.has(item.id)) return;
  active.add(item.id);
  pending.set(item.id, item);
  persist();
  if (item.name === "PageView")
    window.setTimeout(() => attempt(item, allowed), 150);
  else attempt(item, allowed);
}
export function resumeMetaDelivery(allowed: Allowed) {
  if (restored) return;
  restored = true;
  try {
    const entries = JSON.parse(sessionStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(entries)) return;
    for (const row of entries.slice(-20)) {
      if (
        !row ||
        !metaWebPaths.has(row.path) ||
        !["PageView", "Lead"].includes(row.name) ||
        typeof row.id !== "string" ||
        !/^[a-f0-9-]{36}$/.test(row.id) ||
        !Number.isSafeInteger(row.created) ||
        !Number.isInteger(row.tries) ||
        row.tries < 0 ||
        row.tries > delays.length ||
        (row.name === "Lead" &&
          (typeof row.ticket !== "string" ||
            !/^[a-f0-9-]{36}\.\d{13}\.[\w-]{43}$/.test(row.ticket))) ||
        !allowed(row.path)
      )
        continue;
      start(
        {
          name: row.name,
          id: row.id,
          path: row.path,
          ticket: row.name === "Lead" ? row.ticket : undefined,
          version:
            row.version === metaConsentVersion ? metaConsentVersion : undefined,
          created: row.created,
          tries: row.tries,
        },
        allowed,
      );
    }
    persist();
  } catch {
    /* Storage unavailable. */
  }
}
export function enqueueMetaDelivery(
  event: Omit<Pending, "created" | "tries">,
  allowed: Allowed,
) {
  if (pending.size >= 20) {
    const page = [...pending.values()].find((v) => v.name === "PageView");
    if (!page) return;
    pending.delete(page.id);
    active.delete(page.id);
  }
  start({ ...event, created: Date.now(), tries: 0 }, allowed);
}
