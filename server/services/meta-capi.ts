import { createHmac, randomUUID } from "node:crypto";
import type { Request, Response } from "express";
import {
  metaWebPaths as paths,
  originalMetaPaths,
  metaConsentVersion,
} from "@shared/meta-web-events";
import type { WebLedger } from "./meta-web-ledger";

const origin = "https://libertybancard.com";
function token() {
  return process.env.META_CAPI_ENABLED === "true" &&
    process.env.VITE_FB_PIXEL_ID === "1569730127713593"
    ? process.env.META_CAPI_ACCESS_TOKEN?.trim()
    : undefined;
}
function sign(id: string, secret: string) {
  return createHmac("sha256", secret)
    .update("quote:" + id)
    .digest("base64url");
}
export function quoteTicket(result: unknown) {
  const secret = token();
  const saved = result as { success?: boolean; status?: string };
  if (
    !secret ||
    saved?.success !== true ||
    !["accepted", "completed"].includes(saved.status ?? "")
  )
    return {};
  const id = randomUUID() + "." + Date.now();
  return { metaLeadTicket: id + "." + sign(id, secret) };
}
export function createMetaEvent(ledger: WebLedger) {
  return async function metaEvent(req: Request, res: Response) {
    res.set("Cache-Control", "no-store");
    const secret = token();
    if (!secret) return res.sendStatus(503);
    const { name, id, path, consent, fbp, fbc, ticket } = req.body ?? {};
    const ua = req.get("user-agent")?.slice(0, 512);
    if (
      req.get("origin") !== origin ||
      req.get("sec-gpc") === "1" ||
      req.get("dnt") === "1" ||
      consent !== true
    )
      return res.sendStatus(403);
    if (
      !ua ||
      !paths.has(path) ||
      !["PageView", "Lead"].includes(name) ||
      typeof id !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
      typeof fbp !== "string" ||
      !/^fb\.\d\.\d{13}\.\d{1,20}$/.test(fbp) ||
      (fbc !== undefined &&
        (typeof fbc !== "string" ||
          !/^fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500}$/.test(fbc)))
    )
      return res.sendStatus(400);
    if (!originalMetaPaths.has(path) && req.body.version !== metaConsentVersion)
      return res.sendStatus(403);
    const now = Date.now();
    if (name === "Lead") {
      const [key, time] = typeof ticket === "string" ? ticket.split(".") : [];
      if (
        key !== id ||
        !/^\d{13}$/.test(time) ||
        Math.abs(now - Number(time)) > 300000 ||
        ticket !== id + "." + time + "." + sign(id + "." + time, secret)
      )
        return res.sendStatus(403);
    }
    let claim;
    try {
      claim = await ledger.claim(name, id);
    } catch {
      console.warn("[Meta web] ledger unavailable", name);
      return res.sendStatus(503);
    }
    if (claim === "done") return res.sendStatus(204);
    if (claim === "busy") return res.sendStatus(503);
    let delivered = false;
    const event = {
      event_name: name,
      event_id: id,
      event_time: Math.floor(now / 1000),
      action_source: "website",
      event_source_url: origin + "/",
      user_data: { client_user_agent: ua, fbp, fbc },
    };
    try {
      const response = await fetch(
        "https://graph.facebook.com/v25.0/1569730127713593/events",
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(4000),
          headers: {
            Authorization: "Bearer " + secret,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            data: [event],
            test_event_code: process.env.META_CAPI_TEST_EVENT_CODE || undefined,
          }),
        },
      );
      delivered = response.ok && (await response.json()).events_received === 1;
    } catch {
      /* Do not log identifiers or provider bodies. */
    }
    try {
      await ledger.finish(name, id, claim.lease, delivered);
    } catch {
      console.warn("[Meta web] delivery state unavailable", name);
      return res.sendStatus(503);
    }
    if (delivered) return res.sendStatus(204);
    console.warn("[Meta web] provider did not acknowledge", name);
    return res.sendStatus(502);
  };
}
