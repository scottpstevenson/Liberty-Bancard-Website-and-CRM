import assert from "node:assert/strict";
import pg from "pg";
import {launchLocalPostgres16} from "../local-rehearsal-core";
import {staffWindow} from "../../server/services/sfp-staff-window";
import {claimSfpSlot} from "../../server/services/sfp-delivery";
const cluster=await launchLocalPostgres16();
const pool=new pg.Pool({host:cluster.socket.realpath,port:cluster.port,user:process.env.USER,database:"postgres"});
const db=await pool.connect();
const a="e228f86d5a7ca77e84e9eeeeae95b69759130807a4138093aafc8731bdc82ac2", b="6996ac60eb3c27c896256ded8d8591ff9b846e37e9af6da048993635304fe606", c="02ffed9df08826e480a22245630f915e66a68db0a47dc378f17de7516ae4e0fc";
const reserve=(h:string)=>db.query("insert into system_settings values('sfp_direct_staff_1226:'||$1,to_jsonb($1::text),now())",[h]);
const receipt=(h:string)=>db.query("insert into system_settings values('sfp_seed_test_receipt:'||$1,jsonb_build_object('mailboxHash',$1::text,'occurrenceId',$1::text,'state','sent','workerEnrollmentId',1),now())",[h]);
try{
await db.query("create table system_settings(key text primary key,value jsonb,updated_at timestamp);begin");
await reserve(a);assert(await claimSfpSlot(db,"sales@meetlibertybancard.com"));await db.query("commit;begin");
await reserve(b);assert(!await staffWindow(db,b));await receipt(a);assert(!await staffWindow(db,"unknown"));
await db.query("savepoint x;update system_settings set updated_at=now() where key like 'sfp_delivery_clock%'");
assert(!await staffWindow(db,b));await db.query("rollback to x;release savepoint x");
const active=(await db.query("select now() >= timestamptz '2026-12-27 14:50:00+00' and now() < timestamptz '2026-12-27 17:00:00+00' as active")).rows[0].active;
assert.equal(await staffWindow(db,b),active);await db.query("commit;begin");await receipt(b);await reserve(c);
assert.equal(await staffWindow(db,c),active);assert(!await claimSfpSlot(db,"sales@meetlibertybancard.com"));await db.query('rollback');
console.log({active,passed:true});
}finally{db.release();await pool.end();await cluster.stop()}
