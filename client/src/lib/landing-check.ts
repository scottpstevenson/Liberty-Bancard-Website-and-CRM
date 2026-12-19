import { expires, landingGroup, type Stage } from "@shared/landing-check";
const group = typeof window !== "undefined" && window.location
  ? landingGroup(window.location.pathname, window.location.search) : undefined;
const seen = new Set<Stage>();
export function markLanding(stage: Stage) {
  if (!group || Date.now() >= expires || seen.has(stage) || window.location.pathname !== "/payment-processing") return;
  seen.add(stage);
  try {
    // CSRF_EXEMPT: PUBLIC_FLOW - origin-checked anonymous counters omit cookies and have no account authority.
    void fetch("/landing-check", { method: "POST", credentials: "omit", referrerPolicy: "no-referrer",
      mode: "same-origin", keepalive: true, headers: { "X-Landing-Group": group, "X-Landing-Stage": stage }
    }).catch(() => {});
  } catch { /* Diagnostics must never interfere with the form. */ }
}
export function watchPixel(pixel: string) {
  if (!group || typeof PerformanceObserver === "undefined") return;
  try {
    const observer = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        if (!entry.name.startsWith("https://www.facebook.com/tr")) continue;
        const url = new URL(entry.name);
        if (/^\/tr\/?$/.test(url.pathname) && url.searchParams.get("id") === pixel && url.searchParams.get("ev") === "PageView") {
          markLanding("resource");
          observer.disconnect();
        }
      }
    });
    observer.observe({type:"resource", buffered:true});
    setTimeout(() => observer.disconnect(), 30000);
  } catch { /* Resource timing is optional and cannot prove attribution. */ }
}
if (group) {
  markLanding("boot");
  window.addEventListener("pagehide", () => markLanding("pageHidden"), {once:true});
}
