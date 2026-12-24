import vm from 'node:vm';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {walkthroughState,walkthroughExpression} from './fixtures/walkthrough-state';
for(const html of ['<main><p role="alert">Merchant page unavailable. No empty Portfolio is inferred.</p></main>','<main><div data-crm-state="unavailable">Knowledge base articles could not be loaded. This is not an empty list.</div></main>','<main><div data-testid="datastate-error">Could not load records</div></main>'])assert.ok(walkthroughState(new JSDOM(html).window.document).errors.length,'normal-work captures must reject failed data reads');
assert.equal(walkthroughState(new JSDOM('<main><p>Nothing here yet</p><div hidden data-crm-state="unavailable">Hidden old state</div><details><p data-crm-state="unavailable">Diagnostic only</p></details></main>').window.document).errors.length,0);
assert.equal(walkthroughState(new JSDOM('<main><p role="status" aria-label="Loading knowledge">Loading</p></main>').window.document).loading,true);
for(const html of ['<main><details><summary>Source status · 1 not available</summary><p>Hidden details</p></details></main>','<main><p role="status">Sales mailbox unavailable. Messages from it may be missing.</p></main>','<main><details><summary>Mailbox status · 1 failed · 0 partial</summary><p>Hidden details</p></details></main>','<main><div role="status">Read failed</div></main>'])assert.ok(walkthroughState(new JSDOM(html).window.document).errors.length,'normal-work captures must reject mailbox read failures, including collapsed summaries');
assert.equal(walkthroughState(new JSDOM('<main><details><summary>Mailbox status · 0 failed · 0 partial</summary></details></main>').window.document).errors.length,0);
assert.equal(walkthroughState(new JSDOM('<main><details><summary>Source status · All sources read</summary></details></main>').window.document).errors.length,0);
console.log('PASS capture guard rejects page and mailbox failures, including collapsed failed summaries; valid empty/loading states remain distinct');

assert.ok(vm.runInNewContext(walkthroughExpression(),{document:new JSDOM('<main><p>Read failed</p></main>').window.document}).errors.length,'the actual serialized Chrome expression must execute without test-runtime helpers');
assert.ok(walkthroughState(new JSDOM('<main aria-hidden="true"></main><div role="dialog"><p role="alert">Could not load linked records</p></div>').window.document).errors.length,'a portaled dialog must also block capture');
