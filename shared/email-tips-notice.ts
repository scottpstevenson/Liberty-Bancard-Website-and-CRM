/**
 * The line a quote form shows about the occasional tips emails. It is a notice, not a yes: it is kept apart from the
 * permission record, and an unsubscribe or do-not-contact mark always wins over it.
 * New wording means a new id, so every record keeps pointing at the words the person saw.
 */
export const EMAIL_TIPS_NOTICE = {
  id: "quote_form_email_tips@1",
  text: "We’ll email you about your request and send occasional payment tips. Unsubscribe anytime.",
} as const;

/** The same line for a Facebook or Instagram quote form. A form is listed in LIBERTY_META_TIPS_FORMS only once it shows exactly this. */
export const META_EMAIL_TIPS_NOTICE = {
  id: "meta_form_email_tips@1",
  text: "We’ll follow up about your quote and send occasional payment tips. Unsubscribe anytime.",
} as const;

/** What a form adds to its request when it shows the line. */
export const emailTipsPayload = { emailNoticeId: EMAIL_TIPS_NOTICE.id } as const;
