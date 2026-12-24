import {processorCardMetadata,safeProcessorError} from "../shared/processor-card-metadata";
/** Focused rendering and report-period checks; no browser, database or provider calls. */
import assert from "node:assert/strict";
import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {departmentReportBoundary,departmentReportQuery,rebuildMovementReport,type Movement} from "../shared/department-report";
(globalThis as any).React=React;
const {MerchantServiceSummary}=await import("../client/src/components/crm/PortalConversation");
const {PartnerOrganizationSummary}=await import("../client/src/components/crm/PartnerOrganizationWorkspace");
const merchant=renderToStaticMarkup(<MerchantServiceSummary data={{milestone:{milestone:"Terminal dispatch",equipment:"Countertop terminal",tracking:"TRACK-FIXTURE",contactName:"Support contact",contactEmail:"support@example.test",updatedAt:"2026-12-23T15:00:00Z"},nextAction:{title:"Terminal dispatch",detail:"Your support team recorded this next milestone.",destination:"onboarding"}}} onNavigate={()=>{}}/>);
for(const expected of ["Your next milestone","Terminal dispatch","Countertop terminal","TRACK-FIXTURE","Support contact","View next step","Secure documents","Get support"])assert.ok(merchant.includes(expected),expected);
const workspace=renderToStaticMarkup(<PartnerOrganizationSummary data={{org:{id:1,name:"Fixture organization",commissionRate:0},people:[],applications:[],contacts:[{id:1,firstName:"First",lastName:"Contact",companyName:"Fixture merchant"}],deals:[{id:1,stage:"Closed Won",companyId:null,contactId:1}],terms:"Recorded commercial terms only",asOf:"2026-12-23T15:00:00Z"}}/>);
for(const expected of ["Recorded commission rate: 0%","Reconciled earnings and payment status are unavailable","No partner contact or agreement summaries have been shared","Fixture merchant","Closed Won"])assert.ok(workspace.includes(expected),expected);
assert.ok(!workspace.includes("Total Earned"));assert.ok(!workspace.includes("Est. Revenue"));
assert.equal(departmentReportBoundary("2026-03-08"),"2026-03-08T05:00:00.000Z");
assert.equal(Date.parse(departmentReportBoundary("2026-03-09")!)-Date.parse(departmentReportBoundary("2026-03-08")!),23*3600000);
assert.equal(Date.parse(departmentReportBoundary("2026-11-02")!)-Date.parse(departmentReportBoundary("2026-11-01")!),25*3600000);
assert.equal(departmentReportBoundary("2026-02-30"),null);
const query={from:"2026-12-01T00:00:00Z",to:"2026-12-01T00:00:00.100Z",timezone:"America/New_York" as const,stage:"Closed Won",pipeline:"",owner:""};
assert.equal(departmentReportQuery.safeParse(query).success,true);
const state={stage:"New Lead",owner:"fixture@example.test",pipeline:"sales",recordClass:"production",archived:false};
const event:Movement={id:2,dealId:1,recordedAt:"2026-12-01T00:00:00.050Z",eventKind:"changed",before:state,after:{...state,stage:"Closed Won"}};
const result=rebuildMovementReport([{id:1,dealId:1,recordedAt:"2026-11-30T23:59:59Z",eventKind:"baseline",before:null,after:state},event,event,{id:3,dealId:1,recordedAt:query.to,eventKind:"changed",before:event.after,after:state}],query);
assert.equal(result.opening,0);assert.equal(result.entered.length,1);assert.equal(result.closing,1);assert.equal(result.reconciles,true);
console.log("PASS merchant landing actions and reviewed status render; partner zero-rate, private summary empty states and no modeled earnings claims");
console.log("PASS ET report boundaries, 23/25-hour DST days, invalid calendar dates, mixed ISO precision, duplicate events and exclusive closing edge");

const {ProcessorCardMetadata}=await import("../client/src/components/crm/ProcessorCardMetadata");
const provider=renderToStaticMarkup(<ProcessorCardMetadata metadata={processorCardMetadata("payarc")} lastSuccess="2026-12-01T12:00:00Z" lastError="2026-12-23T12:00:00Z"/>);
for(const expected of ["Merchant Operations","Write applications; read status","server process","activation contract","Not used:"])assert.ok(provider.includes(expected),expected);
assert.equal(processorCardMetadata("mock").owner,"Development");assert.ok(processorCardMetadata("unknown").direction.includes("Unknown"));assert.ok(!safeProcessorError("token=fixture-credential")!.includes("fixture-credential"));
console.log("PASS LB30 provider purpose/owner/direction/freshness/recovery/unused IDs; mock scope and safe error text");

const {IntegrationCardEvidence}=await import('../client/src/components/crm/IntegrationCardEvidence');
const {integrationCardDefinitions}=await import('../shared/integration-card-contract');
for(const kind of [...Object.keys(integrationCardDefinitions),'scott-gmail','mailforge','unknown-provider']){
 const markup=renderToStaticMarkup(<IntegrationCardEvidence kind={kind} configured lastError="token=fixture-credential"/>);
 for(const expected of ['Purpose / accountable team','Configured','Not verified by this observation','Read / write direction','Last successful operation','Not observed','Error / resolution'])assert.ok(markup.includes(expected),kind+': '+expected);
 assert.ok(!markup.includes('fixture-credential'));
}
console.log('PASS LB30 all settings and communication connector card definitions: purpose, team owner, configuration/connection separation, direction, unavailable success/freshness and safe recovery');

const {serviceQueueFilterHref}=await import('../shared/service-queue-state');
const retained=new URL(serviceQueueFilterHref('https://fixture.invalid/dashboard/tickets?ticketState=open&service_page=3&service_q=old#row','service_owner','mine'),'https://fixture.invalid');
assert.equal(retained.searchParams.get('ticketState'),'open');assert.equal(retained.searchParams.get('service_q'),'old');assert.equal(retained.searchParams.get('service_owner'),'mine');assert.equal(retained.searchParams.has('service_page'),false);assert.equal(retained.hash,'#row');
for(const q of ['all','any'])assert.equal(new URL(serviceQueueFilterHref(retained.href,'service_q',q),'https://fixture.invalid').searchParams.get('service_q'),q);
assert.equal(new URL(serviceQueueFilterHref(retained.href,'service_owner','any'),'https://fixture.invalid').searchParams.has('service_owner'),false);
console.log('PASS service list URL scope retention, atomic filter/page change, hash retention and literal all/any search terms');
