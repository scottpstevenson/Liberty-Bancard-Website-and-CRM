import type { ImapFlow, FetchMessageObject } from "imapflow";
import { reports, type Report } from "./mailforge-report.cjs";
import { createSalesImapClient, salesImapConfig, listSalesJunkPaths, readPart } from "./sfp-sales-imap-reader";

const reportPart = (m: FetchMessageObject) => m.bodyStructure?.childNodes?.find(
  p => p.type === "message/delivery-status" || p.type === "message/global-delivery-status");
function evidence({ queue, state, status, remote, reporting, smtp }: Report) {
  return { queue, state, status, remote, reporting, smtp };
}

// Fetch only the machine-readable report, in batches. Never fetch attached original bodies for list views.
export async function mailboxReports(client: ImapFlow, messages: FetchMessageObject[]) {
  const groups = new Map<string, number[]>();
  const result = new Map<number, ReturnType<typeof evidence>[]>();
  for (const m of messages) {
    const part = reportPart(m)?.part;
    if (!part) continue;
    result.set(m.uid, []);
    groups.set(part, [...(groups.get(part) ?? []), m.uid]);
  }
  for (const [key, ids] of groups) {
    const parts = await client.fetchAll(ids, { uid:true, bodyParts:[{ key, maxLength:32768 }] }, {uid:true});
    for (const m of parts) {
      const data = m.bodyParts?.get(key);
      if (data && data.length < 32768) result.set(m.uid, reports(data.toString(), "").map(evidence));
    }
  }
  return result;
}

export type TraceTarget = { sender:string; recipient:string; sent:Date|string; message:string|null };
export async function traceDelivery(target: TraceTarget, queue: string|null) {
  const config = salesImapConfig();
  const since = new Date(target.sent);
  if (!config || target.sender?.toLowerCase() !== config.account || !target.recipient ||
      !Number.isFinite(+since) || !target.message || !/^<[^<>\s]{1,510}>$/.test(target.message)) return null;
  const client = createSalesImapClient(config);
  const timer = setTimeout(()=>client.close(), 18000);
  const events = [];
  let limited = false;
  try {
    await client.connect();
    for (const path of ["INBOX", ...await listSalesJunkPaths(client)]) {
      const lock = await client.getMailboxLock(path,{readOnly:true});
      try {
        // IMAP BODY can omit attached message/rfc822 headers. Search the report envelope first.
        const ids = await client.search({since:new Date(+since-86400000),
          header:{"content-type":"multipart/report"}},{uid:true});
        if (!Array.isArray(ids)) return null;
        if (!ids.length) continue;
        limited ||= ids.length>20;
        const page = ids.slice(-20);
        const matches = await client.fetchAll(page,{uid:true,internalDate:true,bodyStructure:true},{uid:true});
        limited ||= matches.length !== page.length;
        for (const m of matches) {
          const part = reportPart(m);
          if (!part || !(m.internalDate instanceof Date) || +m.internalDate < +since) continue;
          const original = m.bodyStructure?.childNodes?.find(p=>["message/rfc822","message/global","text/rfc822-headers"].includes(p.type));
          const body = await readPart(client,m.uid,part.part);
          if (!original?.part) { limited=true; continue; }
          const header = await readPart(client,m.uid,original.part);
          if (!header.length) { limited=true; continue; }
          if (!body.length || body.length>=32768) { limited=true; continue; }
          for (const d of reports(body.toString(),header.toString().split(/\r?\n\r?\n/,1)[0])) {
            if (d.sender!==config.account || d.recipient!==target.recipient.toLowerCase() || d.message!==target.message) continue;
            events.push({...evidence(d), submissionQueueMatches:queue && d.queue ? queue===d.queue : null, at:m.internalDate.toISOString()});
          }
        }
      } finally { lock.release(); }
    }
    return {checkedAt:new Date().toISOString(),limited,events:events.sort((a,b)=>a.at.localeCompare(b.at))};
  } catch { return null; }
  finally { clearTimeout(timer); client.close(); }
}
