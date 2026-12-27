import { isOptOutMessage } from "./communications/opt-out-text";
import type { Identity } from "./meta-lead-history";

export type Exchange = {outbound:string; inbound:string; sent:Date; replied:Date; channel:"sms"|"email"};
type Part = {ids:string[]; at:Date; thread:string; outbound:boolean; channel:Exchange["channel"]; verified:boolean; messageId?:string; replyTo?:string};
const id = (value:unknown):value is string => typeof value==="string" && /^[\w-]{1,128}$/.test(value);
const address = (value:unknown) => {
  if (Array.isArray(value) && value.length===1) value=value[0];
  if (typeof value!=="string" || /[,;\r\n]/.test(value)) return "";
  return value.trim().replace(/^[^@<>]*<([^<>]+)>$/,"$1").trim().toLowerCase();
};
const phone = (value:unknown) => typeof value==="string" && /^\+?[0-9(). -]+$/.test(value)
  ? value.replace(/\D/g,"").replace(/^1(?=\d{10}$)/,"") : "";
const machine = (m:any) => m && (m.automated || m.isAutomated || m.workflowId || m.campaignId ||
  /workflow|automati|campaign|bulk|bot|sequence/i.test([m.type,m.messageType,m.source].join(" ")));

function clearReply(m:any, sms:boolean) {
  if (typeof m.body!=="string" || !["received","delivered"].includes(m.status) ||
      !(sms?["sms","phone","twilio"]:["email","gmail","smtp"]).includes(m.source)) return false;
  const headers=m.headers??m.meta?.email?.headers;
  if (!sms && (!headers || typeof headers!=="object" || !Object.keys(headers).length)) return false;
  const body=m.body.trim();
  if (/auto.?reply|auto.?response|automatic|out of (the )?office|delivery (status|failure)|undeliver|mail(er)? daemon|vacation|no.?reply|automated|auto.?submitted|x-autore|x-failed-recipients|failure-report|precedence|list-id|away|not available|received your|thanks? (you )?for (your|contacting|reaching)/i.test(
    [body,m.subject,JSON.stringify(headers),JSON.stringify(m.meta?.email?.headers)].join(" "))) return false;
  return /^(yes|no|sure|ok(ay)?|please call|call me|can (we|you)|i('m| am| would| can| need| want)|what (is|time|are)|how (much|do|can))\b/i.test(body);
}

// Require the same mailbox/number and exact thread, even across provider pages.
// A newer outbound replaces the last candidate even when it was automated.
// Keep only opaque IDs and times. Uncertain replies stay in manual review.
export function conversation(identity:Identity, remote:string, location:string) {
  const parts:Part[]=[];
  let stopped=false, conflict=false;
  const occurrences=new Map<string,string>();
  return {
    stopped:()=>stopped,
    observe(m:any, channel:Exchange["channel"], conversationId:string, parent?:any) {
      const sms=channel==="sms";
      if (m.contactId!==remote || m.locationId!==location || m.conversationId!==conversationId) return;
      const at=new Date(m.dateAdded);
      if (!Number.isFinite(+at) || at<=identity.since || +at>Date.now()) return;
      const outbound=m.direction==="outbound";
      const side=outbound?"to":"from", other=outbound?"from":"to";
      const party=m[side]??m.meta?.[channel]?.[side];
      const staff=m[other]??m.meta?.[channel]?.[other];
      if (sms ? phone(party)!==identity.phone : address(party)!==identity.email) return;
      if (m.direction==="inbound" && typeof m.body==="string" &&
          (isOptOutMessage(m.body) || /^(quit|end|cancel|revoke|stopall)\b/i.test(m.body.trim()))) stopped=true;
      const endpoint=sms?phone(staff):address(staff);
      if (!id(m.id) || (!sms && !id(m.threadId)) || (sms ? !/^\d{10}$/.test(endpoint) || endpoint===identity.phone
          : !/^[^@\s<>]+@libertybancard\.com$/.test(endpoint))) {
        if (outbound) conflict=true;
        return;
      }
      const verified=!machine(m) && !machine(parent) && (outbound
        ? id(m.userId) && ["app","mobile","web"].includes(m.source) &&
          ["sent","delivered","read","opened","clicked"].includes(m.status)
        : m.direction==="inbound" && clearReply(m,sms));
      const ids=[m.id,...[m.altId].filter(id)];
      const headers=m.headers??m.meta?.email?.headers;
      const header=(name:string)=>{
        const value=Array.isArray(headers) ? headers.find(h=>h?.name?.toLowerCase()===name)?.value
          : Object.entries(headers??{}).find(([k])=>k.toLowerCase()===name)?.[1];
        return typeof value==="string"?value.trim():undefined;
      };
      const messageId=header("message-id"), replyTo=header("in-reply-to");
      const signature=JSON.stringify([m.id,channel,conversationId,m.threadId,endpoint,m.direction,+at,verified,messageId,replyTo]);
      const repeated=occurrences.get(m.id)===signature;
      for (const key of ids) {
        if (occurrences.has(key) && occurrences.get(key)!==signature) conflict=true;
        occurrences.set(key,signature);
      }
      if (repeated) return;
      parts.push({ids,at,channel,messageId,replyTo,
        thread:JSON.stringify([conversationId,channel,sms?null:m.threadId,endpoint]),outbound,verified});
    },
    exchanges():Exchange[] {
      if (stopped || conflict) return [];
      const sent=new Map<string,Part>(), result:Exchange[]=[];
      for (const part of parts.sort((a,b)=>+a.at-+b.at)) {
        if (part.outbound) {sent.set(part.thread,part);continue;}
        const first=sent.get(part.thread);
        if (first?.verified && part.verified && (!part.replyTo || part.replyTo===first.messageId) && !part.ids.some(i=>first.ids.includes(i)) &&
            +part.at>+first.at && +part.at- +first.at<7*86400000)
          result.push({outbound:first.ids[0],inbound:part.ids[0],sent:first.at,replied:part.at,channel:part.channel});
      }
      return result;
    },
  };
}
