import { createHmac, randomUUID } from "node:crypto";
import type { Request, Response } from "express";

const origin = "https://libertybancard.com";
const paths = new Set(["/payment-processing", "/free-smart-terminal", "/restaurant-payment-review", "/offers/auto-repair", "/offers/restaurants"]);
function token() {
  return process.env.META_CAPI_ENABLED === "true" && process.env.VITE_FB_PIXEL_ID === "1569730127713593"
    ? process.env.META_CAPI_ACCESS_TOKEN?.trim() : undefined;
}
function sign(id: string, secret: string) {
  return createHmac("sha256", secret).update("quote:"+id).digest("base64url");
}
export function quoteTicket(result: unknown) {
  const secret = token();
  const saved = result as { success?: boolean; status?: string };
  if (!secret || saved?.success !== true || !["accepted","completed"].includes(saved.status ?? "")) return {};
  const id = randomUUID()+"."+Date.now();
  return { metaLeadTicket: id+"."+sign(id,secret) };
}
const seen = new Map<string,number>();
export async function metaEvent(req: Request,res: Response) {
  res.set("Cache-Control","no-store");
  const secret = token();
  if (!secret) return res.sendStatus(503);
  const {name,id,path,consent,fbp,fbc,ticket} = req.body ?? {};
  const ua = req.get("user-agent")?.slice(0,512);
  if (req.get("origin") !== origin || req.get("sec-gpc")==="1" || req.get("dnt")==="1" || consent !== true) return res.sendStatus(403);
  if (!ua || !paths.has(path) || !["PageView","Lead"].includes(name) || typeof id !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id) ||
      typeof fbp !== "string" || !/^fb\.\d\.\d{13}\.\d{1,20}$/.test(fbp) ||
      (fbc !== undefined && (typeof fbc !== "string" || !/^fb\.\d\.\d{13}\.[A-Za-z0-9_-]{1,500}$/.test(fbc)))) return res.sendStatus(400);
  const now = Date.now();
  if (name === "Lead") {
    const [key,time] = typeof ticket === "string" ? ticket.split(".") : [];
    if (key !== id || !/^\d{13}$/.test(time) || Math.abs(now-Number(time))>300000 ||
        ticket !== id+"."+time+"."+sign(id+"."+time,secret)) return res.sendStatus(403);
  }
  const key = name+id;
  if ((seen.get(key)??0)>now) return res.sendStatus(204);
  if (seen.size >= 5000) seen.delete(seen.keys().next().value!);
  seen.set(key,now+300000);
  const event = { event_name:name, event_id:id, event_time:Math.floor(now/1000), action_source:"website",
    event_source_url:origin+"/", user_data:{client_user_agent:ua,fbp,fbc} };
  try {
    const response = await fetch("https://graph.facebook.com/v25.0/1569730127713593/events",{
      method:"POST", redirect:"error", signal:AbortSignal.timeout(4000),
      headers:{Authorization:"Bearer "+secret,"Content-Type":"application/json"},
      body:JSON.stringify({data:[event],test_event_code:process.env.META_CAPI_TEST_EVENT_CODE || undefined})
    });
    if (response.ok && (await response.json()).events_received === 1) return res.sendStatus(204);
  } catch { /* Do not log identifiers or provider bodies. */ }
  seen.delete(key);
  return res.sendStatus(502);
}
