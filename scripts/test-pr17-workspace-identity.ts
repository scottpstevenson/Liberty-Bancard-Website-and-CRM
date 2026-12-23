import assert from 'node:assert/strict';
import {resolveWorkspaceIdentity} from '../client/src/lib/workspace-identity';
for(const role of ['admin','manager']){
 const current=resolveWorkspaceIdentity(role,'/dashboard/reporting?tab=movement');
 assert.equal(current?.areaLabel,'Reports');assert.equal(current?.tabLabel,'Opportunity movement');
 assert.equal(current?.pageTitle,'Reports');
 assert.deepEqual(current?.crumbs.map(c=>c.label),['Reports','Opportunity movement']);
 assert.equal(current?.crumbs.at(-1)?.href,null);
 assert.equal(resolveWorkspaceIdentity(role,'/dashboard/reporting?tab=constructor')?.tabLabel,null);
}
assert.equal(resolveWorkspaceIdentity('merchant','/dashboard/reporting?tab=movement'),null);
assert.equal(resolveWorkspaceIdentity('partner','/dashboard/reporting?tab=movement'),null);
console.log('PASS reporting movement resolves to its actual registered title and bounded breadcrumb; unknown selectors and portal roles do not gain a tab');
