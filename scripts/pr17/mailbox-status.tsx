import assert from 'node:assert/strict';import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {MailboxReadStatus} from '../../client/src/components/communications/MailboxReadStatus';
const html=renderToStaticMarkup(<MailboxReadStatus sources={[{id:'crm',label:'CRM channels',state:'Read successful',failed:false,partial:false,lastSyncAt:null},{id:'sales',label:'Sales mailbox',state:'Read failed',failed:true,partial:false,lastSyncAt:null}]} onRetry={()=>{}}/>);
assert.match(html,/<details[ >]/,'Source detail cards must start collapsed so they cannot displace the first message');assert.ok(!/<details[^>]*\sopen/.test(html));
assert.match(html,/Sales mailbox unavailable/,'A failed mailbox must remain visible outside the collapsed diagnostics');
const outside=html.replace(/<details[\s\S]*?<\/details>/g,'');assert.match(outside,/Retry mailboxes/);assert.match(outside,/Sales mailbox unavailable/);
console.log('PASS compact mailbox status keeps Retry and failed-source identity visible while source checkpoint details start collapsed');
