import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {walkthroughState} from './fixtures/walkthrough-state';
for(const html of ['<main><p role="alert">Merchant page unavailable. No empty Portfolio is inferred.</p></main>','<main><div data-crm-state="unavailable">Knowledge base articles could not be loaded. This is not an empty list.</div></main>','<main><div data-testid="datastate-error">Could not load records</div></main>'])assert.ok(walkthroughState(new JSDOM(html).window.document).errors.length,'normal-work captures must reject failed data reads');
assert.equal(walkthroughState(new JSDOM('<main><p>Nothing here yet</p><div hidden data-crm-state="unavailable">Hidden old state</div><details><p data-crm-state="unavailable">Diagnostic only</p></details></main>').window.document).errors.length,0);
assert.equal(walkthroughState(new JSDOM('<main><p role="status" aria-label="Loading knowledge">Loading</p></main>').window.document).loading,true);
console.log('PASS screenshot audit rejects Merchant/Resources load errors, detects pending work and ignores hidden diagnostics/valid emptiness');
