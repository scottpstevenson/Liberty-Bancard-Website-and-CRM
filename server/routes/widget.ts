import type { Express } from "express";
import { CALC_PATH } from "@shared/public-cost-calculator";

const WIDGET_JS = `
(function () {
  "use strict";

  function initWidget(scriptEl) {
    if (!scriptEl) return;
    var ref = scriptEl.getAttribute("data-ref") || "";
    var safeRef = /^[a-zA-Z0-9_-]{1,64}$/.test(ref) ? ref : "";
    var theme = scriptEl.getAttribute("data-theme") || "light";
    var containerId = scriptEl.getAttribute("data-container") || "lb-widget";
    var container = document.getElementById(containerId);
    if (!container) {
      container = document.createElement("div");
      scriptEl.parentNode.insertBefore(container, scriptEl);
    }

    var isDark = theme === "dark";

    var origin = new URL(scriptEl.src || "https://libertybancard.com").origin;
    var query = new URLSearchParams({
      utm_source: "partner-widget",
      utm_medium: "embed",
      utm_campaign: safeRef || "partner"
    });
    if (safeRef) query.set("ref", safeRef);

    var panel = document.createElement("section");
    panel.style.cssText = "font:16px system-ui,sans-serif;box-sizing:border-box;max-width:560px;"
      + "padding:24px;border-radius:12px;border:1px solid "
      + (isDark ? "#334155;background:#1a1a2e;color:#f1f5f9;" : "#e2e8f0;background:#fff;color:#0f172a;");
    var heading = document.createElement("h2");
    heading.textContent = "Compare processing costs";
    heading.style.cssText = "font-size:20px;margin:0 0 8px;";
    panel.appendChild(heading);

    var copy = document.createElement("p");
    copy.textContent = "Bring a recent statement and a written quote for a side-by-side fee comparison.";
    copy.style.cssText = "font-size:14px;line-height:1.5;margin:0 0 16px;";
    panel.appendChild(copy);

    var compare = document.createElement("a");
    compare.textContent = "Compare a written quote";
    compare.href = new URL(${JSON.stringify(CALC_PATH)} + "?" + query, origin).href;
    compare.target = "_blank";
    compare.rel = "noopener";
    compare.style.cssText = "display:inline-flex;align-items:center;min-height:44px;"
      + "margin:0 12px 8px 0;padding:0 14px;border-radius:8px;background:#1d4ed8;color:#fff;font-weight:600;";
    panel.appendChild(compare);

    var review = document.createElement("a");
    review.textContent = "Request a free statement review";
    review.href = new URL("/upload-statement?" + query, origin).href;
    review.target = "_blank";
    review.rel = "noopener";
    review.style.cssText = "display:inline-flex;align-items:center;min-height:44px;color:"
      + (isDark ? "#bfdbfe" : "#1d4ed8") + ";";
    panel.appendChild(review);
    container.replaceChildren(panel);
  }

  function findThisScript() {
    var scripts = document.querySelectorAll("script[src*='savings-calculator.js']");
    return scripts[scripts.length - 1] || null;
  }

  var currentScript = document.currentScript || findThisScript();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () {
      initWidget(currentScript);
    });
  } else {
    initWidget(currentScript);
  }
})();
`;

export function registerWidgetRoutes(app: Express) {
  app.get("/widget/savings-calculator.js", (req, res) => {
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET");
    res.setHeader("Cache-Control", "public, max-age=300");
    res.send(WIDGET_JS);
  });

  app.get("/widget/preview", (req, res) => {
    const ref = String(req.query.ref || "");
    const theme = req.query.theme === "dark" ? "dark" : "light";
    const bg = theme === "dark" ? "#111827" : "#f8fafc";
    const safeRef = ref.replace(/[^a-zA-Z0-9_\-]/g, "").slice(0, 64);
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { background: ${bg}; padding: 16px; display: flex; justify-content: center; }
</style>
</head>
<body>
<div id="lb-widget"></div>
<script src="/widget/savings-calculator.js" data-ref="${safeRef}" data-theme="${theme}"></script>
</body>
</html>`;

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.send(html);
  });
}
