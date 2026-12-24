import { discoverySource } from "../../shared/discovery-source";
import { FORM_SIGNAL_HEADER, readFormSignals } from "../../shared/form-spam";
import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import type { Request } from "express";
import type { Pool } from "pg";
import { publicTrackingContext, safeCampaignValue } from "@shared/public-tracking-context";

type Peer = Pick<Request, "socket" | "headers">;
const ip = (value: string) => isIP(value) && !value.includes("%") ? ipaddr.process(value) : null;
export function publicAddress(value: string) {
  const a = ip(value);
  return a?.range() === "unicast" ? a.toString() : null;
}

// Policy is scoped to diagnostics. Never change Express auth, rate limits or replay scopes.
// Configured path is ordered socket first, then XFF hops from right to left.
const libertyEdge = "127.0.0.1/32;35.191.0.0/16,130.211.0.0/22;34.111.179.208/32";
export function intakeProxyPath() {
  return process.env.INTAKE_PROXY_PATH || (process.env.REPLIT_DEPLOYMENT ? libertyEdge : "");
}
export function visitor(req: Peer, path = intakeProxyPath()) {
  const unknown = { address: null, via: "unverified" };
  const peer = req.socket.remoteAddress || "";
  const raw = req.headers["x-forwarded-for"];
  if (!path) {
    if (raw !== undefined || process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT) return unknown;
    return publicAddress(peer) ? { address: publicAddress(peer), via: "direct" } : unknown;
  }
  if (typeof raw !== "string" || raw.length > 1024) return unknown;
  const chain = [peer, ...raw.split(",").map(s => s.trim()).reverse()];
  const hops = path.split(";");
  if (path === libertyEdge && chain.length !== hops.length + 1) return unknown;
  if (chain.length <= hops.length || chain.length > 16) return unknown;
  try {
    const matches = (v: string, rule: string) => {
      const a = ip(v);
      return !!a && rule.split(",").some(cidr => {
        const [net, bits] = ipaddr.parseCIDR(cidr.trim());
        if (bits <= 0) return false;
        if (a instanceof ipaddr.IPv4 && net instanceof ipaddr.IPv4) return a.match(net,bits);
        return a instanceof ipaddr.IPv6 && net instanceof ipaddr.IPv6 && a.match(net,bits);
      });
    };
    if (!hops.every((rule,i) => matches(chain[i],rule))) return unknown;
    const candidate = chain[hops.length];
    if (hops.some(rule => matches(candidate,rule)) || matches(candidate,"35.191.0.0/16,130.211.0.0/22")) return unknown;
    const address = publicAddress(candidate);
    return address ? {address, via:"trusted path"} : unknown;
  } catch { return unknown; }
}

export function device(raw = "") {
  const ua = raw.slice(0,512);
  const browser = ua.match(/(EdgA?|EdgiOS|OPR|SamsungBrowser|Firefox|FxiOS)\/(\d+)/i)
    || ua.match(/(Chrome|CriOS)\/(\d+)/i) || ua.match(/(Version)\/(\d+).*Safari/i);
  const os = /iPhone|iPad|iPod/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" :
    /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "macOS" : /CrOS/.test(ua) ? "ChromeOS" : /Linux/.test(ua) ? "Linux" : "Unknown";
  const category = /bot|spider|crawler/i.test(ua) ? "Bot" : /iPad|Tablet|Android(?!.*Mobile)/i.test(ua) ? "Tablet" :
    /Mobile|iPhone|iPod/i.test(ua) ? "Mobile" : os === "Unknown" ? "Unknown" : "Desktop";
  return { os, category, browser: browser ? (browser[1] === "Version" ? "Safari" : browser[1])+" "+browser[2] : "Unknown" };
}
const domainPattern = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
export function domainOf(value: string) {
  const host = value.toLowerCase().replace(/^www\./,"");
  return host.length <= 253 && domainPattern.test(host) && !/\.(local|internal|localhost|test|invalid|example|onion|arpa)$/.test(host) ? host : null;
}
export function businessDomain(email: string, website?: string) {
  if (website) try {
    const url = new URL(website.includes("://") ? website : "https://"+website);
    if (/^https?:$/.test(url.protocol) && domainOf(url.hostname)) return domainOf(url.hostname);
  } catch { /* fall back to domain only */ }
  const host = domainOf(email.split("@")[1] || "");
  return host && !/^(gmail|hotmail|yahoo|outlook|icloud|protonmail|proton|live|msn|aol|me|googlemail|libertybancard)\.com$/.test(host) ? host : null;
}
export function token(kind:string, value?:string|null) {
  const secret = process.env.INTAKE_EVIDENCE_SECRET || process.env.SESSION_SECRET;
  return value && secret && secret.length >= 32 ? createHmac("sha256",secret).update("intake-v1:"+kind+":"+value).digest("hex") : null;
}
export function traffic(raw:unknown): Partial<ReturnType<typeof campaignFacts>> & {session?:string|null} {
  if (typeof raw!=="string" || raw.length>3500) return {};
  try {
    const v=JSON.parse(decodeURIComponent(raw));
    if (v.consent !== true) return {};
    return { ...campaignFacts(v),
      session: typeof v.session==="string" && /^[a-f0-9-]{36}$/i.test(v.session) ? token("session",v.session) : null,
    };
  } catch { return {}; }
}
export function campaignFacts(v:Record<string,unknown>) {
  return {
      landing: typeof v.landing==="string" && v.landing.startsWith("/") && publicTrackingContext(v.landing) ? v.landing : null,
      referrer: typeof v.referrer==="string" ? domainOf(v.referrer) : null,
      source: safeCampaignValue(v.source), medium: safeCampaignValue(v.medium), campaign: safeCampaignValue(v.campaign,true),
      latestSource: safeCampaignValue(v.latestSource), latestMedium: safeCampaignValue(v.latestMedium),
      latestCampaign: safeCampaignValue(v.latestCampaign,true), storageMissing: v.storageMissing===true,
      googleClick: v.googleClick===true, metaClick:v.metaClick===true, microsoftClick:v.microsoftClick===true
  };
}
export function wording(note:string) {
  const normalized=note.toLowerCase().normalize("NFKC").replace(/[^\p{L}\p{N}]+/gu," ").trim();
  return normalized.length>=48 ? token("wording",normalized) : null;
}
export function requestEvidence(req:Peer) {
  const network=visitor(req);
  const raw = req.headers["x-liberty-visit"];
  const privacy = req.headers["sec-gpc"] === "1" || req.headers.dnt === "1";
  const off = req.headers["x-liberty-visit-state"] === "off";
  const {session,...attribution}=traffic(privacy || off ? undefined : raw);
  const collection = privacy ? "Privacy signal" : off ? "Optional tracking off" :
    !raw ? "Visit header missing" : session === undefined ? "Invalid visit header" :
    attribution.source || attribution.latestSource || attribution.referrer || attribution.googleClick || attribution.metaClick || attribution.microsoftClick
      ? "Source evidence received" : attribution.storageMissing ? "Landing unavailable or storage restricted" : "Visit received without source";
  const networkToken=token("network",network.address);
  const reportedSource = discoverySource(req.headers["x-liberty-reported-source"]);
  // Only a well-formed signal is kept, as sent. It can flag a request for review; it can never refuse one.
  const rawForm = req.headers[FORM_SIGNAL_HEADER.toLowerCase()];
  const form = readFormSignals(rawForm) ? String(rawForm) : undefined;
  const facts={reportedSource, ...(form ? {form} : {}), ...device(req.headers["user-agent"]), ...attribution, collection, via:networkToken ? network.via : "unverified"};
  return {session,networkToken,facts};
}
export async function capture(db:Pool,req:Peer,receipt:string) {
  try {
    const merchant=receipt.startsWith("merchant:");
    const result=await db.query(merchant ?
      "SELECT coalesce(nullif(business_email,''),owner_email) as email,website,submitted_at as received FROM merchant_applications WHERE id=$1 AND submitted_at IS NOT NULL" :
      "SELECT submitted_email as email,attribution_refs->>'note' as note,source_received_at as received FROM inbound_requests WHERE id=$1 AND caller_scope LIKE 'public:%' AND source_category='website_form' AND source_type IN ('general_inquiry','equipment_inquiry','get_started_form','statement_upload','estimate_form','callback_form','equipment_order','integration_request')",
      [merchant ? receipt.slice(9) : receipt]);
    const row=result.rows[0];
    if(!row) return;
    const {session,networkToken,facts}=requestEvidence(req);
    await db.query(`INSERT INTO intake_evidence(receipt,received_at,domain,network_token,session_token,wording_token,facts)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (receipt) DO NOTHING`,
      [receipt,row.received,businessDomain(row.email||"",row.website),networkToken,session,wording(row.note||""),facts]);
  } catch { console.error("[intake] Evidence capture unavailable"); }
}
