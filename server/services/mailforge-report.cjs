const field = (s,k) => s.replace(/\r?\n[ \t]+/g,' ').match(new RegExp('^'+k+': *([^\\r\\n]+)','im'))?.[1].trim();
const address = s => s?.match(/[^\s<>;]+@[^\s<>;]+/)?.[0].toLowerCase();
const safe = s => /^[a-z0-9._-]{1,255}$/i.test(s||'') ? s : null;
function reports(raw,original) {
  const [header,...parts]=raw.trim().split(/\r?\n\r?\n/);
  return parts.map(p=>{
    const action=field(p,'Action')?.toLowerCase(), status=field(p,'Status');
    const known={relayed:'2',delivered:'2',expanded:'2',delayed:'4',failed:'5'};
    const valid=/^[245]\.\d{1,3}\.\d{1,3}$/.test(status||'');
    const state=valid && (known[action]===status[0] || (action==='failed' && status==='4.4.7'))?action:'unknown';
    return {queue:safe(field(header,'X-Postcow-Queue-ID')||field(header,'X-Postfix-Queue-ID')),
      message:field(original,'Message-ID')||field(header,'Original-Message-ID'),sender:address(field(original,'From')||field(header,'X-Postcow-Sender')),
      recipient:address(field(p,'Original-Recipient')||field(p,'Final-Recipient')),
      state,status:valid?status:null,reporting:safe(field(header,'Reporting-MTA')?.split(';').pop().trim()),
      remote:safe(field(p,'Remote-MTA')?.split(';').pop().trim()),
      smtp:field(p,'Diagnostic-Code')?.match(/^smtp;\s*(\d{3}(?: [245]\.\d+\.\d+)?(?: \[[A-Z0-9]+\])?)/i)?.[1]||null};
  });
}
function match(d,id,rows,user,at) {
  if(rows.length>1 || (d.sender && d.sender!==user)) return false;
  const r=rows[0];
  if(!r) return d.queue===id && d.sender===user;
  if(r.sent>at || !d.recipient || d.recipient!==r.recipient || (d.message && r.message && d.message!==r.message))return false;
  return d.queue===id || !!(d.message && d.message===r.message && d.sender===user);
}
module.exports={reports,match,safe};
