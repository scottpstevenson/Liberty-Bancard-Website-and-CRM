import assert from "node:assert/strict";
import { createMetaEvent, quoteTicket } from "../server/services/meta-capi";
import { fixtureLedger } from "./meta-web-fixture";
const metaEvent = createMetaEvent(fixtureLedger());

async function main() {
  const originalFetch = global.fetch;
  const config = {META_CAPI_ENABLED:"true", VITE_FB_PIXEL_ID:"1569730127713593", META_CAPI_ACCESS_TOKEN:"isolated-fixture"};
  const before = new Map(Object.keys(config).map(key => [key, process.env[key]]));
  Object.assign(process.env, config);
  let sent = 0;
  global.fetch = async (_url, init) => {
    const event = JSON.parse(String(init?.body)).data[0];
    assert.equal(event.event_name, "Lead");
    assert.equal(event.event_source_url, "https://libertybancard.com/");
    sent++;
    return new Response('{"events_received":1}');
  };
  try {
    assert.deepEqual(quoteTicket({success:true,status:"review_required"}), {});
    for (const path of ["/payment-processing", "/free-smart-terminal"]) {
      const ticket = quoteTicket({success:true,status:"accepted"}).metaLeadTicket;
      assert.ok(ticket);
      const body = {ticket, path, id:ticket.split(".")[0], consent:true, name:"Lead", fbp:"fb.1.1798000000000.123"};
      const submit = (overrides:object) => metaEvent({
        body:{...body,...overrides}, get:(key:string) => key==="origin" ? "https://libertybancard.com" : key==="user-agent" ? "Test" : undefined
      } as any, {set:()=>{},sendStatus:(status:number)=>status} as any);
      const previous = sent;
      assert.equal(await submit({consent:false}),403);
      assert.equal(await submit({ticket:undefined}),403);
      assert.equal(sent,previous);
      assert.equal(await submit({}),204);
      assert.equal(await submit({}),204);
      assert.equal(sent,previous+1);
      console.log("PASS",path,"signed lead, consent, invalid ticket and retry deduplication");
    }
  } finally {
    global.fetch = originalFetch;
    for (const [key,value] of before) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}
main().catch(error=>{console.error(error);process.exitCode=1});
