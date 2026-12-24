/** The words the signed inbound webhook already treats as a stop request. One list, so a message linked later is held the
 * same way as one that matched a contact on arrival. */
export const OPT_OUT_WORDS=["unsubscribe","stop","opt out","remove me","do not contact","take me off","don't contact","stop contacting","stop emailing","stop texting"];
export const isOptOutMessage=(message:string)=>{const lower=message.toLowerCase();return OPT_OUT_WORDS.some(word=>lower.includes(word));};
