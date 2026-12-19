import type { Express } from "express";
import { expires, landingGroup, stages } from "../shared/landing-check";

export function installLandingCheck(app: Express) {
  if (Date.now() >= expires) return;
  const counts = new Map<string, number>();
  function count(group: string, stage: string) {
    if (Date.now() >= expires) return;
    const key = [new Date().toISOString().slice(0,13), group, stage].join("/");
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  // Each log entry contains deltas, summed across replicas by UTC hour.
  const timer = setInterval(() => {
    if (counts.size) console.info("landing-check-v1", JSON.stringify(Object.fromEntries(counts)));
    counts.clear();
    if (Date.now() >= expires) clearInterval(timer);
  }, 60000);
  timer.unref();
  app.get("/payment-processing", (req,res,next) => {
    const group = landingGroup(req.path, req.originalUrl.slice(req.path.length));
    if (req.method === "GET" && group) {
      const preview = /facebookexternalhit|meta-externalagent|bot|crawler/i.test(req.get("user-agent") || "") || /prefetch/i.test(req.get("sec-purpose") || req.get("purpose") || "");
      count(group, preview ? "preview" : "request");
      if (!preview) res.once("finish", () => count(group, res.statusCode === 200 ? "ok" : "otherStatus"));
    }
    next();
  });
  app.post("/landing-check", (req,res) => {
    const group = req.get("x-landing-group") || "";
    const stage = req.get("x-landing-stage");
    if (Date.now() >= expires) return res.sendStatus(410);
    if (req.get("origin") !== "https://libertybancard.com" ||
        !["paidClick","paidTag","clickOnly"].includes(group) ||
        !stages.some(value => value === stage)) return res.sendStatus(400);
    count(group, stage!);
    res.sendStatus(204);
  });
}
