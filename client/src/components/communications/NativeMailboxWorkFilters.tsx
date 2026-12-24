import {ConversationFilterBar,useConversationSourceFilters} from './ConversationSourceFilters';
import {InternalConversationWork} from './InternalConversationWork';
import {InboxRecordPanel} from './InboxRecordPanel';
import {nativeFilterParams} from '@/lib/conversation-source-filter';
import {formatAge} from '@shared/crm-format';
import type {NativeMessageWork} from '@shared/native-mailbox-work';
/** Gmail and Sales use the same filters, and the same saved choice, as the CRM inbox. */
export function useNativeMailboxWorkFilters(){
 const shared=useConversationSourceFilters();
 return {value:shared.filters,set:shared.apply,active:shared.active,params:Object.fromEntries(nativeFilterParams(shared.filters))};
}
export {ConversationFilterBar};
/** Record beside a Gmail or Sales message. Only an exact saved link counts; a name or subject never does. */
export function NativeMessageRecordContext({context}:{context?:NativeMessageWork|null}){
 if(!context)return <section aria-label="Linked record"><h2 className="mb-2 text-sm font-semibold">Linked record</h2><p className="text-sm text-muted-foreground">No contact is linked to this message.</p></section>;
 return <div className="space-y-4"><InboxRecordPanel contactId={context.contactId}/>
  <p className="text-sm"><span className="block text-xs text-muted-foreground">Last reply</span>{context.lastReplyAt?`${context.lastReplyDirection==='inbound'?'From the customer':'From us'}, ${formatAge(context.lastReplyAt)} ago`:'Not recorded'}</p>
  {context.workSourceKey?<div className="-mx-4"><InternalConversationWork sourceKey={context.workSourceKey} showReplyIdentity={false}/></div>:null}
 </div>;
}
