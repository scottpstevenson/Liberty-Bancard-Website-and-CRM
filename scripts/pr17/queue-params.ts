import assert from 'node:assert/strict';
import {queueMailboxParams} from '../../client/src/lib/communication-queue';
import {emptyConversationFilter} from '../../client/src/lib/conversation-source-filter';
assert.equal(queueMailboxParams('crm','stored needle',true,emptyConversationFilter).get('filter'),'unread');
assert.equal(queueMailboxParams('crm','stored needle',true,emptyConversationFilter).get('q'),'stored needle');
assert.equal(queueMailboxParams('crm','',true,{...emptyConversationFilter,filter:'needs_reply'}).get('filter'),'needs_reply');
assert.equal(queueMailboxParams('gmail','native needle',false,undefined,'native-page').get('page'),'native-page');
console.log('PASS queue search and unread checkbox reach the stored reader; needs-reply and native cursor semantics are retained');
