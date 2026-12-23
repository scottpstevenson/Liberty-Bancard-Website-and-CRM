import assert from "node:assert/strict";
import {stage3BHttpFixture} from "../fixtures/stage3-b-http";
import {applyCertificationProviderDenyBoundary} from "../certification-provider-deny";
applyCertificationProviderDenyBoundary({fatal:true});
const h=await stage3BHttpFixture(async app=>(await import("../../server/routes/live-chat")).registerLiveChatRoutes(app),undefined,{backgroundProfile:"off"});
try{
 const {rows}=await h.pool.query("INSERT INTO contacts(first_name,last_name,phone,assigned_to,record_class,archived_at) VALUES ($1,'Sample','5551112001',$2,'production',NULL),($1,'Sample','5551112002',NULL,'production',NULL),($1,'Sample','5551112003',$3,'production',NULL),($1,'Sample','5551112004',$2,'production',now()) RETURNING id",[h.prefix,h.email("agent"),h.email("other")]);
 for(const [role,ids] of [["agent",[rows[0].id]],["other",[rows[2].id]],["manager",rows.slice(0,3).map(r=>r.id)]] as const){
  const response=await h.request(role,"GET","/api/live-chat/contacts/search?q="+encodeURIComponent(h.prefix));
  assert.equal(response.status,200);
  assert.deepEqual(response.body.map((r:any)=>r.id).sort(),[...ids].sort(),role);
 }
 console.log("PASS live-chat linker hides unassigned, foreign and archived contacts from reps");
}finally{await h.close()}
