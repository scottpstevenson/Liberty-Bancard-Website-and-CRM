/**
 * The one renderer for SFP launch step wording. The sequence worker and the operator seed test both call it, so a
 * seed message is rendered exactly as a real recipient's message would be.
 */
import { renderTemplate, plainHtmlToEmailHtml } from "./message-render";
import { resolveSfpColdSenderPolicy } from "./sender-policy";
import { FIRST_PARTY_BOOK_URL, SECURE_UPLOAD_URL } from "./message-cta-contract";
import { SFP_LAUNCH_ALLOWED_HOSTS, SFP_LAUNCH_PHONE, applySfpLaunchPresentation } from "./cro03/sfp-launch-presentation";

export const SFP_FIRST_EMAIL_CTA_REVISION = "booking-and-statement-review-v1";

/** A release pins this wording for its first email without editing the shared sequence. */
export function withSfpFirstEmailLinks(body: string | null | undefined, stepOrder: number | null, revision: unknown) {
  if (!body?.trim() || stepOrder !== 1 || revision !== SFP_FIRST_EMAIL_CTA_REVISION) return body;
  const links = [
    ["Book a call", FIRST_PARTY_BOOK_URL],
    ["Request a free statement review", SECURE_UPLOAD_URL],
  ];
  const lines = links.filter(([, url]) => !body.includes(url)).map(([label, url]) => `${label}: ${url}`);
  return lines.length ? `${body.trimEnd()}\n\n${lines.join("\n")}` : body;
}

export interface SfpLaunchRecipientFacts {
  firstName?: string | null; lastName?: string | null; companyName?: string | null; email?: string | null;
}

export function sfpLaunchRenderContext(contact: SfpLaunchRecipientFacts | null | undefined) {
  const sender = resolveSfpColdSenderPolicy();
  return {
    firstName: contact?.firstName ?? null, lastName: contact?.lastName ?? null,
    companyName: contact?.companyName ?? null, email: contact?.email ?? null,
    agentName: sender.displayName, agentEmail: sender.replyTo, agentPhone: SFP_LAUNCH_PHONE,
  };
}

type Ctx = ReturnType<typeof sfpLaunchRenderContext>;

export const renderSfpLaunchSubject = (text: string | null | undefined, ctx: Ctx) =>
  renderTemplate(text ?? "", ctx, { format: "subject", required: ["companyName"] }).output;

/**
 * Finished launch body: the step's paragraphs plus the shared signature and logo. The step text itself carries no
 * signature (the presentation owns it, so it can never appear twice) and the transport adds the one footer.
 */
export const renderSfpLaunchBodyHtml = (text: string | null | undefined, ctx: Ctx) => {
  const body = plainHtmlToEmailHtml(
    renderTemplate(text ?? "", ctx, { format: "html", required: ["companyName"] }).output,
    SFP_LAUNCH_ALLOWED_HOSTS,
  );
  return applySfpLaunchPresentation(body, { agentName: ctx.agentName, agentPhone: ctx.agentPhone });
};
