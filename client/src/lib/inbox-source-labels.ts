/** Plain names for the CRM inbox sources. */
export const inboxSourceLabels:Record<string,string>={email_audit:'CRM email records',ghl_email:'HighLevel email',ghl_sms:'HighLevel SMS',ghl_chat:'HighLevel web chat',ghl_voicemail:'HighLevel voicemail',live_chat:'Website chat'};
export const inboxSourceLabel=(source:string)=>inboxSourceLabels[source]??'Another source';
