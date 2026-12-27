import assert from "node:assert/strict";
import { conversation } from "../server/services/meta-exchange";
import { libertyLocation as locationId } from "../server/services/meta-lead-history";

const identity={email:"person@example.test",phone:"3055550123",ghlId:"remote",since:new Date(Date.now()-60000)};
const common={contactId:"remote",conversationId:"thread",locationId};
const out={...common,id:"out",altId:"alias",direction:"outbound",userId:"staff",source:"app",status:"sent",
  from:"3055551111",to:identity.phone,dateAdded:new Date(Date.now()-5000)};
const reply={...common,id:"in",direction:"inbound",source:"sms",from:identity.phone,to:out.from,
  body:"Yes, please call me",status:"received",dateAdded:new Date(Date.now()-1000)};
function match(sender={},answer={},earlier?:object,email=false,parent?:object) {
  const pair=conversation(identity,"remote",locationId);
  const channel=email?"email":"sms";
  pair.observe({...reply,...answer},channel,"thread");
  if(earlier)pair.observe(earlier,channel,"thread");
  pair.observe({...out,...sender},channel,"thread",parent);
  return pair.exchanges().length;
}
assert.equal(match(),1);
for (const patch of [{source:"workflow"},{isAutomated:true},{type:"TYPE_CAMPAIGN_SMS"},{userId:null},{status:"failed"}])
  assert.equal(match(patch),0);
for (const patch of [{source:"workflow"},{source:"campaign"},{id:"alias"},{body:"Thanks for your email, I am currently away."},
  {body:"STOP"},{body:""},{body:"Yes, this is an automated response"},{from:"1111111111"},{locationId:"wrong"},{contactId:"other"}])
  assert.equal(match({},patch),0);
assert.equal(match({},{},{...out,id:"middle",source:"workflow",dateAdded:new Date(Date.now()-2500)}),0);
assert.equal(match({},{},{...reply,id:"stop",body:"STOP",to:null}),0);
const from="staff@libertybancard.com",threadId="mail";
const email={from,to:identity.email,threadId,headers:{"Message-ID":"<sent>"}};
const answer={from:identity.email,to:from,threadId,headers:{"In-Reply-To":"<sent>"},source:"email"};
assert.equal(match(email,answer,undefined,true),1);
for(const patch of [{threadId:"other"},{headers:{"In-Reply-To":"<mismatch>"}},{headers:{"X-Failed-Recipients":"bad"}},{headers:{Precedence:"list"}},{headers:undefined},{from:"other@else.test, Owner <person@example.test>"}])
  assert.equal(match(email,{...answer,...patch},undefined,true),0);
assert.equal(match(email,answer,undefined,true,{messageType:"TYPE_CAMPAIGN_EMAIL"}),0);
assert.equal(match({},{},{...reply,source:"workflow"}),0);
assert.equal(match({},{},{...out,id:reply.id,dateAdded:new Date(Date.now()-8000)}),0);
assert.equal(match({},{},reply),1);
const ambiguous=conversation(identity,"remote",locationId);
ambiguous.observe({...out,from:null},"sms","thread");
ambiguous.observe({...out,from,to:identity.email},"email","thread");
assert.equal(ambiguous.stopped(),false);
assert.equal(ambiguous.exchanges().length,0);
ambiguous.observe({...reply,to:null,body:"STOP"},"sms","thread");
assert.equal(ambiguous.stopped(),true);
console.log("PASS HighLevel matched replies and exclusions across SMS and email");
