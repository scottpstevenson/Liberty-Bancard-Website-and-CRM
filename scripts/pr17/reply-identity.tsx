import assert from 'node:assert/strict';
import React from 'react';import {renderToStaticMarkup} from 'react-dom/server';
import {ReplyIdentityNotice} from '../../client/src/components/communications/InboxReplyIdentity';
const ready=renderToStaticMarkup(<ReplyIdentityNotice identity={{channel:'email',from:'support@libertybancard.com',displayName:'Liberty Bancard Support',state:'Policy selected; transport unverified',canSend:false}}/>);
assert.match(ready,/support@libertybancard.com/);assert.match(ready,/nothing is sent from here/);
const unknown=renderToStaticMarkup(<ReplyIdentityNotice identity={{channel:'sms',from:null,displayName:'Provider sender not observed',state:'Not verified',canSend:false}}/>);assert.match(unknown,/Provider sender not observed/);assert.ok(!unknown.includes('support@'));
console.log('PASS composer shows the selected email identity and honest unknown SMS identity without sending authority');
