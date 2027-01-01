/**
 * The ten education emails, in plain words. The lead follow-up series sends them; the Sequences page shows a paused copy.
 * Differences from the reviewed draft: no claim that equipment can come without upfront cost, no "glad you reached out"
 * weeks after the inquiry, and the business name replaces an interest the CRM cannot fill in.
 */
const UPLOAD = "https://libertybancard.com/upload-statement";
export interface EducationEmail { delayDays: number; subject: string; paragraphs: readonly string[] }
const mail = (delayDays: number, subject: string, ...paragraphs: string[]): EducationEmail => ({ delayDays, subject, paragraphs });

/** `{{companyName}}` is the business name. Waits add up to days 0, 2, 5, 8, 12, 16, 21, 27, 34 and 42. */
export const EDUCATION_COPY: readonly EducationEmail[] = [
  mail(0, "What are you actually paying to take cards?",
    "Before we talk rates, I'd like to understand what {{companyName}} is actually paying now. Interchange, network charges and the processor's own fees aren't the same thing. I'll separate them for you.",
    `Would you like me to take a look at a recent statement? You can upload it securely here: ${UPLOAD}`),
  mail(2, "One simple calculation every owner should know",
    "One thing I always suggest to owners: divide the processing fees by the card sales on the same statement. If you paid $3,000 on $100,000, that's 3% all in. The actual rate may look very different from the one you were quoted.",
    "If you know roughly what {{companyName}} processes each month, reply with the range. I can help you put the numbers in context."),
  mail(3, "Before you compare two processing quotes",
    "Before you compare two quotes, check whether both include the same fees: interchange, assessments, markup, monthly charges, equipment and gateways. A lower headline percentage isn't always a lower bill.",
    `If you'd like me to compare quotes like-for-like, use our secure upload at ${UPLOAD}. Please don't email a statement or financial document.`),
  mail(3, "A terminal should fit your business",
    "I don't want you buying a terminal that doesn't fit how your customers pay. A busy counter, a mobile service business and an online shop need different setups.",
    "What are you using at {{companyName}} now? Just reply with the terminal or POS name."),
  mail(4, "Why your $2,000 invoice deserves a closer look",
    "On a $2,000 card payment, 3% is $60. At 2.5% it's $50. That's an illustration, not my quote to you, but it's why I ask about average tickets and how you take cards before suggesting a rate.",
    "What's a typical sale at {{companyName}}? A rough range is fine."),
  mail(4, "Cash discount and surcharging aren't the same",
    "I get asked about cash discounting a lot. It's not the same as surcharging: debit and prepaid cannot be surcharged, and location, signage and the card mix matter. I'd rather explain the rules than sell you a \"zero fee\" promise.",
    "Are you looking to lower your current cost or change how the fee is presented to customers?"),
  mail(5, "What happens when a payment is disputed?",
    "If a customer disputes a payment, you need to know exactly where the record is and who's going to help you meet the deadline. Nobody can honestly guarantee a win.",
    "Has {{companyName}} had any chargebacks recently? If so, let's discuss how the current process works."),
  mail(6, "How quickly do card sales reach your bank?",
    "Getting paid promptly is important, especially when you're covering payroll or buying inventory. Funding depends on cutoffs, weekends, bank timing and approval; I want you to know the actual terms upfront.",
    "How long does it normally take for your card sales to hit your account?"),
  mail(7, "Switching processors shouldn't mean starting over",
    "Switching shouldn't mean starting from scratch. Before anything changes, I want to check what can stay: POS, terminal, gateway, payment links, recurring billing and reporting. Compatibility is specific to your setup.",
    "What's the one piece of your payment setup you absolutely need to keep?"),
  mail(8, "Still want a second opinion on your payment costs?",
    "I know running a business leaves little time to revisit processing. If you still want a second opinion, I'll take a look at the actual costs and explain the options. No obligation to switch.",
    `If the timing is better later, just let me know. Or upload a statement securely whenever you're ready: ${UPLOAD}`),
];
