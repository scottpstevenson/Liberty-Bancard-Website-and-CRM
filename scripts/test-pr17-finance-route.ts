import assert from 'node:assert/strict';
import {financeWorkspaceUrl} from '../client/src/lib/crm-destination-state';
import {activeDestination,showWorkspaceTabs} from '../client/src/lib/liberty-navigation';
const url=financeWorkspaceUrl('financialTab=forecasting&dealId=42&unknown=discard','#history');
assert.equal(url,'/dashboard/finance?dealId=42&financialTab=forecasting#history');
assert.equal(activeDestination('admin','/dashboard/finance','financialTab=forecasting').area,'Finance');
assert.equal(activeDestination('admin','/dashboard/reporting','tab=operations').area,'Reports');
assert.match(financeWorkspaceUrl('financialTab=bad'),/selectionIssue=invalid/);
assert.equal(new URL(financeWorkspaceUrl('financialTab=forecasting&dealId=42','','revenue'),'https://fixture.test').searchParams.get('dealId'),'42');
console.log('PASS Finance has its own workspace destination and retains safe record, child, error and anchor context');
const drill=financeWorkspaceUrl('tab=financial&financialTab=revenue&reviewPeriod=2026-11&reviewLine=17&financeStep=receipt&payoutMonth=2026-10&payoutStatus=paid&reviewImport=21');
const drillParams=new URL(drill,'https://fixture.test').searchParams;
for(const [key,value] of Object.entries({reviewPeriod:'2026-11',reviewLine:'17',financeStep:'receipt',payoutMonth:'2026-10',payoutStatus:'paid',reviewImport:'21'}))assert.equal(drillParams.get(key),value,'Finance redirect must retain '+key);
console.log('PASS Finance exception, source journey, import and payout drill-through context survives redirects');

assert.equal(showWorkspaceTabs("/dashboard/finance"),false,"Finance shows its own five tabs, so the area row with the same names stays away");
