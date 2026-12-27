import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import pg from "pg";
import {launchLocalPostgres16} from "../local-rehearsal-core";
import {comparisons,comparisonCopy,admitComparison,openComparison} from "../../server/services/sfp-comparison";
import {renderSfpLaunchBodyHtml,withSfpFirstEmailLinks,SFP_FIRST_EMAIL_CTA_REVISION,sfpLaunchRenderContext} from "../../server/services/sfp-launch-render";
process.env.EMAIL_ENGAGEMENT_TRACKING_SECRET=randomBytes(32).toString("hex");
const recipient={companyName:"Fixture Shop",firstName:"Seed"};
const original={subject:"Test costs",html:renderSfpLaunchBodyHtml(withSfpFirstEmailLinks("Hi {{firstName}},\n\nReview costs for {{companyName}}?",1,SFP_FIRST_EMAIL_CTA_REVISION),sfpLaunchRenderContext(recipient))};
const render=(key:string)=>comparisonCopy(key,original,"nonce",recipient,"trades");
const [a,b,c,d]=comparisons.map(render);
assert.throws(()=>render("unknown"));
assert.match(a.subject,/Maintenance/);
assert(!/http|Seed/.test(a.html));
assert.match(b.html,/Fixture Shop/);
assert(!/https?:|Book a call|statement review:/.test(b.html));
assert.match(c.html,/deposit/);
assert.match(d.html,/Fixture Shop/);
for (const item of [c,d]) {
 assert.equal(item.html.match(/utm_source=sfp/g)?.length,2);
 assert(!/email-engagement|<img/.test(item.html));
}
const cluster=await launchLocalPostgres16();
const pool=new pg.Pool({host:cluster.socket.realpath,port:cluster.port,user:process.env.USER,database:"postgres"});
const db=await pool.connect();
try {
 await db.query(`create table system_settings(key text primary key,value jsonb);
 create table outbound_send_log(channel text,sent_at timestamptz,from_address text);
 insert into system_settings values('sfp_delivery_clock:test','{"nextAt":"2026-01-01"}')`);
 const check=()=>admitComparison(db,"test");
 assert.equal(await check(),openComparison());
 await db.query("begin; update system_settings set value=value||'{\"hold\":true}'::jsonb");
 assert(!await check());await db.query("rollback");
 await db.query(`insert into system_settings values('sfp_seed_test_receipt:x',jsonb_build_object('claimedAt',now(),'state','uncertain','packageKey','staff.mailforge.1227a'))`);
 assert(!await check());
 await db.query(`update system_settings set value=value||jsonb_build_object('finishedAt',now(),'state','sent') where key like 'sfp_seed%'`);
 assert(!await check());
 await db.query(`delete from system_settings where key like 'sfp_seed%';insert into outbound_send_log select 'email_smtp',now(),'test' from generate_series(1,30)`);
 assert(!await check());
 console.log("Comparison copy, route limits, cooldown and hold checks passed");
}finally{db.release();await pool.end();await cluster.stop()}
