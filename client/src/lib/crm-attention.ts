// A notification and a conversation may describe the same event. Keep them separate.
export function confirmedCount(value:unknown, failed=false):number|null {
  return !failed && typeof value==="number" && Number.isSafeInteger(value) && value>=0 ? value : null;
}

export function attentionTitle(notifications:number|null, sms:number|null, page?:string|null) {
  const labels:string[]=[];
  if (notifications) labels.push(notifications+" unread notification"+(notifications===1?"":"s"));
  if (sms) labels.push(sms+" unread message"+(sms===1?"":"s"));
  return [...labels,...(page?[page]:[]),"Liberty Bancard"].join(" · ");
}
