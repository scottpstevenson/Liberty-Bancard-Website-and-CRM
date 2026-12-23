/** Launched only by the operations disposable PostgreSQL/Redis harness. */
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {stage3BHttpFixture} from "./fixtures/stage3-b-http";
const mails:Array<{to:string;html:string}>=[];
const h=await stage3BHttpFixture(async app=>{
 const {registerActivationRoutes}=await import("../server/routes/activation");
 const {registerAdminRoutes}=await import("../server/routes/admin");
 registerActivationRoutes(app,{invitationMail:{isSmtpConfigured:()=>true,sendSmtpEmail:async(input:any)=>{mails.push(input);return {success:true,messageId:"fake-invite-only"}}}});
 registerAdminRoutes(app);
},{authMail:{sendAuthEmail:async()=>"sent",isGhlConfigured:()=>false,sendGhlEmail:async()=>({success:true}) as any}},{backgroundProfile:"off"});
try{
 const {issueAuthAction}=await import("../server/services/auth-actions");
 const {commandAccount}=await import("../server/services/account-lifecycle");
 const email=`rep-${randomUUID()}@example.test`,password=`Fixture-only-${randomUUID()}`;
 const provision=await h.request("admin","POST","/api/activation/provision-rep",{email,firstName:"Invited",lastName:"Fixture"});assert.equal(provision.status,200,JSON.stringify(provision.body));assert.equal(mails.length,1);
 assert.equal((await h.request("admin","POST","/api/activation/provision-rep",{email,firstName:"Invited",lastName:"Fixture"})).status,409);assert.equal(mails.length,1);
 const user=(await h.pool.query(`SELECT id,account_version FROM users WHERE email=$1`,[email])).rows[0];
 const agent=(await h.pool.query(`SELECT id FROM agents WHERE user_id=$1`,[user.id])).rows[0];
 assert.equal((await h.request("admin","GET",`/api/agents/${agent.id}/binding-status`)).body.status,"bound");
 const token=(html:string)=>decodeURIComponent(html.match(/activate-rep#token=([^"&<]+)/)![1]);
 const first=token(mails[0].html);
 assert.equal((await h.request("anonymous","POST","/api/auth/agent-invite/validate",{token:first})).status,200);
 const pendingLogin=await h.originalFetch(h.base+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});assert.equal(pendingLogin.status,401,"pending invitation has no password login");
 const expired=await issueAuthAction({purpose:"agent_rep_invite",subject:{type:"user",id:user.id},ttlMs:60000});
 await h.pool.query(`UPDATE auth_actions SET expires_at=now()-interval '1 minute' WHERE id=$1`,[expired.id]);
 assert.equal((await h.request("anonymous","POST","/api/auth/agent-invite/activate",{token:expired.token,password})).status,400);
 assert.equal((await h.request("anonymous","POST","/api/auth/agent-invite/validate",{token:first})).status,400,"new issuance invalidates previous invitation");
 assert.equal((await h.request("admin","POST","/api/activation/resend-rep-invite",{userId:user.id})).status,200);assert.equal(mails.length,2);
 const activeToken=token(mails[1].html);
 const activated=await h.request("anonymous","POST","/api/auth/agent-invite/activate",{token:activeToken,password});assert.equal(activated.status,200,JSON.stringify(activated.body));assert.equal(activated.body.user.id,user.id);
 const activationCookie=activated.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const self=await h.originalFetch(h.base+"/api/auth/user",{headers:{Cookie:activationCookie}});assert.equal(self.status,200,"activation establishes a real persisted Passport session");assert.equal((await self.json()).id,user.id);
 assert.equal((await h.request("anonymous","POST","/api/auth/agent-invite/activate",{token:activeToken,password})).status,400,"invitation is single-use");
 const login=await h.originalFetch(h.base+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})});assert.equal(login.status,200);
 const loginCookie=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const after=(await h.pool.query(`SELECT account_version FROM users WHERE id=$1`,[user.id])).rows[0];
 const disabledInvite=await issueAuthAction({purpose:"agent_rep_invite",subject:{type:"user",id:user.id},ttlMs:60000});
 await commandAccount({actorId:h.userId("admin"),userId:user.id,expectedVersion:after.account_version,action:"deactivate"});
 for(const cookie of [activationCookie,loginCookie])assert.equal((await h.originalFetch(h.base+"/api/auth/user",{headers:{Cookie:cookie}})).status,401,"deactivation invalidates both actual sessions");
 assert.equal((await h.originalFetch(h.base+"/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email,password})})).status,401,"disabled credentials cannot sign in");
 assert.equal((await h.request("anonymous","POST","/api/auth/agent-invite/activate",{token:disabledInvite.token,password})).status,400);
 assert.equal((await h.request("admin","POST","/api/activation/resend-rep-invite",{userId:user.id})).status,404);assert.equal(mails.length,2);
 assert.equal((await h.request("admin","GET",`/api/agents/${agent.id}/binding-status`)).body.status,"conflict","login-disabled status is distinct from retained agent profile");
 assert.equal((await h.pool.query(`SELECT count(*)::int n FROM users WHERE email=$1`,[email])).rows[0].n,1);assert.equal((await h.pool.query(`SELECT count(*)::int n FROM agents WHERE user_id=$1`,[user.id])).rows[0].n,1);
 assert.equal(h.externalCalls(),0);
 console.log("PASS DOC-12 pending login, actual invitation expiry/reissue, activation, persisted Passport session, password login, duplicate/consumed denial, disabled old/new sessions and invite denial, distinct retained agent binding; fake mail only, zero external calls");
}finally{await h.close()}
process.exit(0);
