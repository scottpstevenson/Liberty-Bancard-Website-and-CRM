// Read-only. node scripts/trace-mailforge.cjs YYYY-MM-DD QUEUE_ID... [--crm]
// --crm also looks up message IDs in DATABASE_URL. No SMTP, writes or poll cursors.
const { ImapFlow } = require('imapflow');
const { createHash } = require('node:crypto');
const digest = s => createHash('sha256').update(s).digest('hex').slice(0,16);
const {reports,match,safe}=require('../server/services/mailforge-report.cjs');
async function lookup(ids,since,user) {
  const db=new (require('pg').Client)({connectionString:process.env.DATABASE_URL,statement_timeout:20000});
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    return (await db.query(`
      SELECT 'staff' AS source, e.smtp_receipt->>'queueId' AS queue, e.sent_at AS sent,
        lower(e.recipient) AS recipient,r.value->>'messageId' AS message
      FROM sfp_seed_sent_emails e LEFT JOIN system_settings r
        ON starts_with(r.key,'sfp_seed_test_receipt:') AND r.value->>'occurrenceId'=e.occurrence_id::text
      WHERE e.smtp_receipt->>'queueId'=ANY($1::text[]) AND e.sent_at >= $2 AND lower(e.sender)=$3
      UNION ALL SELECT 'outbound',smtp_receipt->>'queueId',sent_at,lower(to_address),provider_message_id
      FROM outbound_send_log WHERE smtp_receipt->>'queueId'=ANY($1::text[]) AND sent_at >= $2 AND lower(from_address)=$3`,[ids,since,user])).rows;
  } finally {await db.end()}
}
async function main(args) {
  const [date,...rest]=args, ids=[...new Set(rest.filter(x=>x!=='--crm'))], since=new Date(date+'T00:00:00Z');
  const {SFP_COLD_IMAP_HOST:host,SFP_COLD_SMTP_USER:user,SFP_COLD_SMTP_PASS:pass}=process.env;
  if(!host||!user||!pass||!ids.length||ids.length>50||ids.some(x=>!/^[a-zA-Z0-9_-]{5,128}$/.test(x))||!Number.isFinite(+since)||since.toISOString().slice(0,10)!==date)throw Error();
  const rows=rest.includes('--crm')?await lookup(ids,since,user):null;
  const traces=ids.map(queue=>({queue,rows:rows?.filter(r=>r.queue===queue)||[],events:[]}));
  const c=new ImapFlow({host,port:993,secure:true,auth:{user,pass},logger:false,disableAutoIdle:true});
  c.on('error',()=>{});
  await c.connect();
  const coverage=[];
  try {
    for(const f of await c.list()){
      if(f.flags.has('\\Noselect'))continue;
      const box=await c.mailboxOpen(f.path,{readOnly:true});
      const all=await c.search({since},{uid:true});
      if(!Array.isArray(all))throw Error();
      const folder=f.specialUse||digest(f.path);
      coverage.push({folder,total:all.length,scanned:Math.min(all.length,500)});
      for(let i=0;i<Math.min(all.length,500);i+=50){
        const page=all.slice(-500).slice(i,i+50);
        const messages=await c.fetchAll(page,{bodyStructure:true,internalDate:true,uid:true},{uid:true});
        if(messages.length!==page.length)throw Error();
        for(const m of messages){
          const parts=m.bodyStructure?.childNodes||[];
          const report=parts.find(p=>/^message\/(global-)?delivery-status$/.test(p.type));
          if(!report)continue;
          async function read(p){
            if(!p?.part)return '';
            const stream=await c.download(String(m.uid),p.part,{uid:true,maxBytes:32768});
            const chunks=[];for await(const b of stream.content)chunks.push(b);
            return Buffer.concat(chunks).toString();
          }
          const original=parts.find(p=>['message/rfc822','message/global','text/rfc822-headers'].includes(p.type));
          for(const d of reports(await read(report),await read(original))){
            for(const t of traces)if(match(d,t.queue,t.rows,user,m.internalDate)){
              const {recipient,sender,message,...event}=d;
              t.events.push({...event,folder,uid:m.uid,validity:String(box.uidValidity),at:m.internalDate,recipientHash:recipient&&digest(recipient),messageHash:message&&digest(message)});
            }
          }
        }
      }
    }
  }finally{await c.logout()}
  console.log(JSON.stringify({checked:new Date(),since,coverage,crmLookup:!!rows,
    traces:traces.map(t=>({queue:t.queue,receipts:t.rows.map(r=>({source:r.source,sent:r.sent,recipientHash:digest(r.recipient),messageHash:r.message&&digest(r.message)})),
    evidence:t.rows.length>1?'ambiguous':t.events.length?'mailbox report':'no matching report',events:t.events}))},null,2));
}
module.exports={reports,match};
if(require.main===module || (process.argv[1]==='-' && module.id==='[stdin]'))main(process.argv.slice(2)).catch(e=>{console.error('Read-only trace incomplete',safe(e.code));process.exitCode=1});
