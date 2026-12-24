/** Plain words for the reasons a sequence member is held or could not be checked. Policy services that already answer in a
 * sentence are shown as they are; only codes are translated here. */
const WORDS:Record<string,string>={
 sequence_retired:'The sequence is retired',sequence_paused:'The sequence is paused',membership_paused:'The member is paused',membership_held:'The member is on hold',
 membership_blocked:'The member is blocked',not_scheduled:'No next step is scheduled',contact_unavailable:'The contact is archived or no longer available',
 outbound_paused:'All outreach is paused',outbound_pause_unavailable:'The outreach pause setting could not be read',reply_stop:'The contact replied, so the sequence stopped',
 no_remaining_step:'There are no steps left',enrollment_policy_denied:'The contact does not meet the rules for this sequence',smtp_not_configured:'The sending mailbox is not connected',
 outreach_disabled:'Older outreach is turned off',email_channel_paused:'Email sending is paused',invalid_next_action:'The next step time is not valid',
 readiness_read_unavailable:'The check could not be completed',reply_read_unavailable:'Replies could not be checked',enrollment_time_unavailable:'The join date is not recorded',
 channel_readiness_not_observed:'This step type cannot be checked here',gmail_transport_readiness_not_observed:'Gmail sending cannot be checked here',
 legacy_sender_capacity_not_observed:'The sender limit cannot be checked here',stop_predicate_unavailable:'Stop rules could not be checked',
 CR06_PROMOTIONAL_EXECUTION_DISABLED:'Promotional sequences are turned off',AUTHORITY_UNREADABLE:'The release approval could not be read',
 RELEASE_REVOKED:'The release was withdrawn',RELEASE_NOT_FOUND:'No approved release was found',NO_RELEASE_MARKER:'The member is not part of an approved release',
 NOT_IN_RELEASE:'The member is not part of the approved release',NOT_CANONICAL_SEQUENCE:'The sequence is not part of an approved package',BINDING_MISSING:'The approved release is incomplete',
 release_not_admitted:'The release does not allow this member',DO_NOT_CONTACT:'The contact asked not to be contacted',EXISTING_CUSTOMER:'The contact is already a customer',
 CONTACT_NOT_FOUND:'The contact is archived or no longer available',JOURNEY_EXPIRED:'The follow-up window has ended',JOURNEY_ENDED:'The follow-up has ended',
 ADMISSION_WINDOW_CLOSED:'The time to start this follow-up has passed',WARM_DAILY_LIMIT:'The daily limit for follow-ups is used up',
 UNCERTAIN_DELIVERY:'An earlier email may have been sent and needs a decision',UNCERTAIN_DELIVERY_REQUIRES_DECISION:'An earlier email may have been sent and needs a decision',
 'sender_capacity:no_selected_sender':'No sending mailbox is chosen','sender_capacity:sender_unusable':'The sending mailbox is not ready',
 'sender_capacity:sender_limit':'The mailbox limit for today is used up','sender_capacity:global_ceiling':'The account limit for today is used up',
 'sender_capacity:committed_messages':'Today’s sending room is already committed',
};
const sentence=(value:string)=>{const text=value.replace(/[_:,]+/g,' ').replace(/\s+/g,' ').trim().toLowerCase();return text?text[0].toUpperCase()+text.slice(1):'';};
export function holdReasonWords(reason:string):string{
 if(Object.hasOwn(WORDS,reason))return WORDS[reason];
 if(reason.startsWith('coordinator:'))return `A sending hold is on: ${sentence(reason.slice(12))||'reason not recorded'}`;
 if(reason.startsWith('outbound_'))return 'All outreach is paused';
 if(reason.startsWith('sender_capacity:'))return 'No sending room is left';
 // Already a sentence from the contact or enrolment rules.
 return /\s/.test(reason)?reason:sentence(reason)||'Reason not recorded';
}
/** Different codes can mean the same thing to a reader, so counts are added together after translation. */
export function holdReasonList(reasons:Record<string,number>|null|undefined){
 const totals=new Map<string,number>();
 for(const [reason,count] of Object.entries(reasons??{})){const words=holdReasonWords(reason);totals.set(words,(totals.get(words)??0)+count);}
 return [...totals].map(([label,count])=>({label,count})).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label));
}
