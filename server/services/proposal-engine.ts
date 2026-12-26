import { storage } from "../storage";
import { markProposalSent } from "./deal-stage-service";
import { getEmailSignatureHtml } from "./email-signatures";

interface ProposalPlan {
  name: string;
  shortName: string;
  headline: string;
  effectiveRate: string;
  monthlyFees: number;
  monthlySavings: number;
  annualSavings: number;
  savingsPercent: number;
  howItWorks: string;
  pros: string[];
  cons: string[];
  bestFor: string;
  libertyMarginBps?: number;
  libertyMonthlyRevenue?: number;
}

interface ProposalPayload {
  merchantName: string;
  generatedAt: string;
  currentState: {
    monthlyVolume: number;
    effectiveRate: string;
    monthlyFees: number;
    annualFees: number;
    avgTicket: number;
    topIssues: string[];
  };
  plans: ProposalPlan[];
  recommendedPlan: string;
  recommendedReason: string;
  recommendedTerminal: string;
  urgencyCtas: string[];
  complianceDisclaimer: string;
  feeBreakdown?: {
    currentInterchange: string;
    currentMarkup: string;
    currentMonthlyFees: string;
    currentPciFees: string;
    hiddenFees: string[];
  };
}

interface DealBlueprint {
  repOpener?: string;
  likelyObjections?: string[];
}

export async function sendProposalEmail(dealId: number): Promise<boolean> {
  try {
    const deal = await storage.getDeal(dealId);
    if (!deal || !deal.savingsProposal || !deal.proposalToken) {
      console.error(`[ProposalEngine] Cannot send email - no proposal for deal ${dealId}`);
      return false;
    }

    const contact = deal.contactId ? await storage.getContact(deal.contactId) : null;
    if (!contact?.email) {
      console.error(`[ProposalEngine] No email for contact on deal ${dealId}`);
      return false;
    }

    let ghlContactId = contact.ghlContactId;
    if (!ghlContactId) {
      try {
        const { upsertGhlContact, isGhlConfigured: ghlOk } = await import("./ghl");
        if (ghlOk()) {
          ghlContactId = await upsertGhlContact({
            firstName: contact.firstName || "",
            lastName: contact.lastName || "",
            email: contact.email,
          } as any);
          if (ghlContactId) {
            await storage.updateContact(contact.id, { ghlContactId });
            console.log(`[ProposalEngine] GHL contact upserted for contact #${contact.id}`);
          }
        }
      } catch (upsertErr: any) {
        console.warn("[ProposalEngine] GHL contact upsert failed (non-critical):", upsertErr.message);
      }
    }

    const proposal = deal.savingsProposal as ProposalPayload;
    const bestPlan = proposal.plans?.find((p) => p.shortName === proposal.recommendedPlan) || proposal.plans?.[0];
    const baseUrl = process.env.APP_URL
      || (process.env.REPLIT_DOMAINS ? `https://${process.env.REPLIT_DOMAINS.split(",")[0]}` : null)
      || "https://libertybancard.com";
    const proposalUrl = `${baseUrl}/proposal/${deal.proposalToken}`;

    const isWrittenQuote = bestPlan?.shortName === "written_quote";
    const annualDifference = bestPlan?.annualSavings ?? 0;
    const annualAmount = Math.abs(annualDifference).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const quoteComparison = annualDifference > 0 ? `${annualAmount} lower modeled annual cost`
      : annualDifference < 0 ? `${annualAmount} higher modeled annual cost` : "Same modeled annual cost";
    const subject = isWrittenQuote
      ? "Your payment processing cost comparison"
      : `Your Savings Breakdown is Ready — ${contact.companyName || contact.firstName}`;

    const body = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
<div style="background: #0f172a; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
  <h1 style="color: #ffffff; font-size: 24px; margin: 0;">Liberty Bancard</h1>
  <p style="color: #94a3b8; margin: 8px 0 0;">Your Processing Statement Review</p>
</div>

<div style="padding: 30px; background: #ffffff; border: 1px solid #e2e8f0;">
  <p style="font-size: 16px; color: #1e293b;">Hi ${contact.firstName || "there"},</p>

  <p style="font-size: 15px; color: #475569; line-height: 1.6;">
    We've completed a detailed analysis of your processing statement. Here's what we found:
  </p>

  <div style="background: #fef2f2; border-left: 4px solid #ef4444; padding: 16px; margin: 20px 0; border-radius: 4px;">
    <p style="font-size: 14px; color: #991b1b; margin: 0; font-weight: 600;">Current Effective Rate: ${proposal.currentState?.effectiveRate || "N/A"}</p>
    <p style="font-size: 14px; color: #991b1b; margin: 4px 0 0;">Monthly Processing Fees: $${proposal.currentState?.monthlyFees?.toLocaleString() || "N/A"}</p>
  </div>

  ${bestPlan ? `
  <div style="background: #f0fdf4; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0; border-radius: 4px;">
    <p style="font-size: 14px; color: #166534; margin: 0; font-weight: 600;">
      ${isWrittenQuote ? quoteComparison : `With ${bestPlan.name}: Save up to $${bestPlan.annualSavings?.toLocaleString() || "0"}/year`}
    </p>
    <p style="font-size: 14px; color: #166534; margin: 4px 0 0;">
      Proposed Effective Rate: ${bestPlan.effectiveRate || "N/A"}${isWrittenQuote ? "" : ` (${bestPlan.savingsPercent || 0}% lower)`}
    </p>
  </div>
  ` : ""}

  <div style="text-align: center; margin: 30px 0;">
    <a href="${proposalUrl}" style="display: inline-block; background: #0ea5e9; color: #ffffff; padding: 14px 32px; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 6px;">
      ${isWrittenQuote ? "View Your Cost Comparison" : "View Your Full Savings Breakdown"}
    </a>
  </div>

  <p style="font-size: 14px; color: #64748b; line-height: 1.5;">
    ${isWrittenQuote
      ? "The comparison uses the same monthly card volume on both sides. Review the written quote for one-time charges, equipment terms and exit costs."
      : `We've prepared ${proposal.plans?.length || 3} pricing options for you to compare side-by-side.`
    }
  </p>

  <div style="border-top: 1px solid #e2e8f0; margin-top: 24px; padding-top: 16px;">
    <p style="font-size: 14px; color: #475569; margin: 0;">
      <strong>Ready to discuss?</strong> Schedule a 10-minute walkthrough call:
    </p>
    <p style="font-size: 14px; color: #475569; margin: 4px 0;">
      📞 <a href="tel:9542668214" style="color: #0ea5e9;">954-266-8214</a> | 
      📧 <a href="mailto:accounts@libertybancard.com" style="color: #0ea5e9;">accounts@libertybancard.com</a>
    </p>
  </div>
</div>

<div style="padding: 16px 30px; background: #f8fafc; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
  <p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">
    ${proposal.complianceDisclaimer || "Eligibility, underwriting, card brand rules, and applicable laws apply. Savings estimates based on statement data provided. Actual results may vary."}
  </p>
</div>
${getEmailSignatureHtml("accounts")}
</div>`;

    const { sendGhlEmail, sendGhlEmailForMerchant, isGhlConfigured } = await import("./ghl");

    let emailSent = false;
    let emailChannel = "none";
    if (isGhlConfigured()) {
      // GHL-Direct: contact ID-based send (upserts GHL contact internally)
      try {
        const ghlDirectResult = await sendGhlEmail({
          contactId: contact.id,
          dealId,
          subject,
          body,
          fromEmail: "accounts@libertybancard.com",
          fromName: "Your Liberty Bancard Account Team",
        });
        if (ghlDirectResult.success) {
          emailSent = true;
          emailChannel = "GHL-Direct";
        } else {
          console.warn(`[ProposalEngine] GHL-Direct returned failure for deal ${dealId}: ${ghlDirectResult.error}`);
        }
      } catch (sendErr) {
        console.error("[ProposalEngine] GHL-Direct email error:", sendErr);
      }

      // GHL-Workflow: by-email fallback when direct fails
      if (!emailSent) {
        try {
          const ghlResult = await sendGhlEmailForMerchant({
            email: contact.email,
            subject,
            body,
            contactId: contact.id,
          });
          if (ghlResult.success) {
            emailSent = true;
            emailChannel = "GHL-Workflow";
          } else {
            console.warn(`[ProposalEngine] GHL-Workflow returned failure for deal ${dealId}: ${ghlResult.error}`);
          }
        } catch (sendErr) {
          console.error("[ProposalEngine] GHL-Workflow email error:", sendErr);
        }
      }
    }

    if (!emailSent) {
      const { isSmtpConfigured, sendSmtpEmail } = await import("./smtp-email");
      if (isSmtpConfigured()) {
        try {
          const smtpResult = await sendSmtpEmail({ to: contact.email, subject, html: body, category: "accounts", contactId: contact.id, commercialPurpose: "transactional_response" });
          if (smtpResult.success) {
            emailSent = true;
            emailChannel = "SMTP-Fallback";
            console.log(`[ProposalEngine] Proposal email sent via SMTP-Fallback for deal ${dealId}`);
          } else {
            console.warn(`[ProposalEngine] SMTP-Fallback failed for deal ${dealId}: ${smtpResult.error}`);
          }
        } catch (smtpErr: any) {
          console.error(`[ProposalEngine] SMTP-Fallback threw for deal ${dealId}:`, smtpErr.message);
        }
      } else {
        console.warn(
          `[ProposalEngine] Neither GHL nor SMTP is configured — proposal email NOT delivered for deal ${dealId}. ` +
          "Set GHL credentials or SMTP_HOST/SMTP_USER/SMTP_PASS to enable email delivery.",
        );
      }
    }

    if (!emailSent) {
      await storage.updateDeal(deal.id, { proposalStatus: "generated" });
      return false;
    }

    await storage.updateDeal(deal.id, {
      proposalEmailSentAt: new Date(),
      proposalStatus: "sent",
    });
    // The email has left, so a stage problem is reported in the log and never as a failed send.
    await markProposalSent(deal.id, "proposal_engine_email_sent").catch((err: Error) =>
      console.error(`[ProposalEngine] Deal ${deal.id} was not moved to Proposal Sent:`, err.message));

    // #1397 — record to canonical communication_events table
    if (contact.id) {
      const { recordOutboundSend } = await import("./communication-events");
      recordOutboundSend({
        contactId: contact.id,
        dealId: deal.id,
        channel: "email",
        provider: emailChannel.startsWith("GHL") ? "ghl" : "smtp",
        subject,
        status: "sent",
        metadata: { proposalEngine: "initial_send", emailChannel, dealId: deal.id },
      }).catch(err => console.warn("[ProposalEngine] recordOutboundSend failed:", err.message));
    }

    await storage.createAuditLog({
      action: "proposal_email_sent",
      entityType: "deal",
      entityId: deal.id,
      details: {
        email: contact.email,
        proposalUrl,
        channel: emailChannel,
      },
    });

    console.log(`[ProposalEngine] Proposal email sent to ${contact.email} for deal ${dealId}`);
    return true;
  } catch (err) {
    console.error("[ProposalEngine] Email send failed:", err);
    return false;
  }
}

/**
 * Sends a follow-up email for a proposal that hasn't been opened.
 * Uses a different subject line per attempt number to avoid looking like duplicates.
 * Updates proposalEmailSentAt so the re-send window resets correctly.
 * Does NOT update proposalStatus — the calling worker handles that.
 */
export type ProposalFollowUpResult = { state: "accepted" | "refused" | "unknown"; channel?: string; detail?: string };

/**
 * One proposal follow-up email. The result is typed, never a boolean: `unknown` means a transport may have accepted the
 * message (lost response/timeout), and an unknown outcome STOPS the fallback chain so a second transport can never send a
 * duplicate. Only a definite refusal moves on to the next transport.
 */
export async function sendProposalFollowUpEmail(dealId: number, attemptNumber: number): Promise<ProposalFollowUpResult> {
  try {
    const deal = await storage.getDeal(dealId);
    if (!deal || !deal.savingsProposal || !deal.proposalToken) {
      console.error(`[ProposalEngine] Cannot send follow-up — no proposal for deal ${dealId}`);
      return { state: "refused", detail: "no_proposal" };
    }

    const contact = deal.contactId ? await storage.getContact(deal.contactId) : null;
    if (!contact?.email) {
      console.error(`[ProposalEngine] No email for contact on deal ${dealId}`);
      return { state: "refused", detail: "no_contact_email" };
    }

    const proposal = deal.savingsProposal as ProposalPayload;
    const bestPlan = proposal.plans?.find((p) => p.shortName === proposal.recommendedPlan) || proposal.plans?.[0];
    const isWrittenQuote = bestPlan?.shortName === "written_quote";
    const baseUrl = process.env.APP_URL
      || (process.env.REPLIT_DOMAINS ? `https://${process.env.REPLIT_DOMAINS.split(",")[0]}` : null)
      || "https://libertybancard.com";
    const proposalUrl = `${baseUrl}/proposal/${deal.proposalToken}`;
    const recipientName = contact.companyName || contact.firstName || "there";

    const subjects: Record<number, string> = {
      1: `Quick check-in: Have you seen your savings breakdown? — ${recipientName}`,
      2: `Last chance to review your savings analysis — ${recipientName}`,
    };
    const subject = isWrittenQuote ? "Following up on your processing cost comparison"
      : subjects[attemptNumber] ?? `Following up on your savings proposal — ${recipientName}`;

    const body = `<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
<div style="background: #0f172a; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
  <h1 style="color: #ffffff; font-size: 24px; margin: 0;">Liberty Bancard</h1>
  <p style="color: #94a3b8; margin: 8px 0 0;">Your Processing Statement Review</p>
</div>

<div style="padding: 30px; background: #ffffff; border: 1px solid #e2e8f0;">
  <p style="font-size: 16px; color: #1e293b;">Hi ${contact.firstName || "there"},</p>

  <p style="font-size: 15px; color: #475569; line-height: 1.6;">
    ${isWrittenQuote ? "Your processing cost comparison is ready. Let us know if you’d like to review the written terms together."
      : attemptNumber === 2
      ? "We wanted to reach out one final time — your personalized savings breakdown is ready and waiting for you."
      : "We noticed you haven't had a chance to review your personalized savings breakdown yet. We wanted to make sure it didn't get buried in your inbox."}
  </p>

  ${bestPlan && !isWrittenQuote ? `
  <div style="background: #f0fdf4; border-left: 4px solid #22c55e; padding: 16px; margin: 20px 0; border-radius: 4px;">
    <p style="font-size: 14px; color: #166534; margin: 0; font-weight: 600;">
      Your analysis shows up to $${bestPlan.annualSavings?.toLocaleString() || "0"}/year in potential savings
    </p>
    <p style="font-size: 14px; color: #166534; margin: 4px 0 0;">
      Proposed Effective Rate: ${bestPlan.effectiveRate || "N/A"} (${bestPlan.savingsPercent || 0}% lower)
    </p>
  </div>
  ` : ""}

  <div style="text-align: center; margin: 30px 0;">
    <a href="${proposalUrl}" style="display: inline-block; background: #0ea5e9; color: #ffffff; padding: 14px 32px; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 6px;">
      View Your Savings Breakdown
    </a>
  </div>

  <p style="font-size: 14px; color: #64748b; line-height: 1.5;">
    ${isWrittenQuote ? "Compare the entered costs at the same monthly card volume." : `Your proposal includes ${proposal.plans?.length || 3} pricing options and a fee analysis.`}
  </p>

  <div style="border-top: 1px solid #e2e8f0; margin-top: 24px; padding-top: 16px;">
    <p style="font-size: 14px; color: #475569; margin: 0;">
      <strong>Questions?</strong> We're happy to walk you through it:
    </p>
    <p style="font-size: 14px; color: #475569; margin: 4px 0;">
      📞 <a href="tel:9542668214" style="color: #0ea5e9;">954-266-8214</a> | 
      📧 <a href="mailto:accounts@libertybancard.com" style="color: #0ea5e9;">accounts@libertybancard.com</a>
    </p>
  </div>
</div>

<div style="padding: 16px 30px; background: #f8fafc; border-radius: 0 0 8px 8px; border: 1px solid #e2e8f0; border-top: none;">
  <p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">
    ${proposal.complianceDisclaimer || "Eligibility, underwriting, card brand rules, and applicable laws apply. Savings estimates based on statement data provided. Actual results may vary."}
  </p>
</div>
${getEmailSignatureHtml("accounts")}
</div>`;

    const { sendGhlEmail, sendGhlEmailForMerchant, isGhlConfigured } = await import("./ghl");

    const { isAmbiguousDispatchMessage } = await import("./ghl-dispatch-recorder");
    let emailSent = false;
    let emailChannel = "none";
    let unknownDetail: string | null = null;
    const ambiguous = (message: unknown) => isAmbiguousDispatchMessage(message instanceof Error ? message.message : String(message ?? ""));
    if (isGhlConfigured()) {
      try {
        const ghlDirectResult = await sendGhlEmail({
          contactId: contact.id,
          dealId,
          subject,
          body,
          fromEmail: "accounts@libertybancard.com",
          fromName: "Your Liberty Bancard Account Team",
        });
        if (ghlDirectResult.success) {
          emailSent = true;
          emailChannel = "GHL-Direct";
        } else if (ambiguous(ghlDirectResult.error)) unknownDetail = `GHL-Direct:${String(ghlDirectResult.error).slice(0, 120)}`;
      } catch (sendErr) {
        console.error("[ProposalEngine] GHL-Direct follow-up email error:", sendErr);
        if (ambiguous(sendErr)) unknownDetail = `GHL-Direct:${(sendErr as Error).message.slice(0, 120)}`;
      }

      if (!emailSent && !unknownDetail) {
        try {
          const ghlResult = await sendGhlEmailForMerchant({ email: contact.email, subject, body, contactId: contact.id });
          if (ghlResult.success) {
            emailSent = true;
            emailChannel = "GHL-Workflow";
          } else if (ambiguous((ghlResult as any).error)) unknownDetail = `GHL-Workflow:${String((ghlResult as any).error).slice(0, 120)}`;
        } catch (sendErr) {
          console.error("[ProposalEngine] GHL-Workflow follow-up email error:", sendErr);
          if (ambiguous(sendErr)) unknownDetail = `GHL-Workflow:${(sendErr as Error).message.slice(0, 120)}`;
        }
      }
    }

    // An unknown outcome from any earlier transport blocks every later one.
    if (!emailSent && unknownDetail) return { state: "unknown", detail: unknownDetail };

    if (!emailSent) {
      const { isSmtpConfigured, sendSmtpEmail } = await import("./smtp-email");
      if (isSmtpConfigured()) {
        try {
          const smtpResult = await sendSmtpEmail({ to: contact.email, subject, html: body, category: "accounts", contactId: contact.id, commercialPurpose: "transactional_response" });
          if (smtpResult.success) {
            emailSent = true;
            emailChannel = "SMTP-Fallback";
          } else {
            console.warn(`[ProposalEngine] SMTP follow-up failed for deal ${dealId}: ${smtpResult.error}`);
            if (ambiguous(smtpResult.error)) return { state: "unknown", detail: `SMTP:${String(smtpResult.error).slice(0, 120)}` };
          }
        } catch (smtpErr: any) {
          console.error(`[ProposalEngine] SMTP follow-up threw for deal ${dealId}:`, smtpErr.message);
          return { state: "unknown", detail: `SMTP:${String(smtpErr.message).slice(0, 120)}` };
        }
      }
    }

    if (!emailSent) {
      console.warn(
        `[ProposalEngine] Neither GHL nor SMTP is configured — follow-up email NOT delivered for deal ${dealId}.`,
      );
      return { state: "refused", detail: "no_transport_accepted" };
    }

    // Reset the sent-at timestamp so the resend window is measured from this follow-up.
    // The receipt, not this timestamp, is the touch identity; a failed reset must not turn an accepted send into a failure.
    await storage.updateDeal(deal.id, { proposalEmailSentAt: new Date() }).catch(err =>
      console.warn("[ProposalEngine] follow-up sent but proposalEmailSentAt reset failed:", err instanceof Error ? err.message : err));

    // #1397 — record to canonical communication_events table
    if (contact.id) {
      const { recordOutboundSend } = await import("./communication-events");
      recordOutboundSend({
        contactId: contact.id,
        dealId,
        channel: "email",
        provider: emailChannel.startsWith("GHL") ? "ghl" : "smtp",
        subject,
        status: "sent",
        metadata: { proposalEngine: "followup", attempt: attemptNumber, emailChannel, dealId },
      }).catch(err => console.warn("[ProposalEngine] recordOutboundSend (followup) failed:", err.message));
    }

    console.log(
      `[ProposalEngine] Follow-up email (attempt ${attemptNumber}) sent to ${contact.email} for deal ${dealId} via ${emailChannel}`,
    );
    return { state: "accepted", channel: emailChannel };
  } catch (err) {
    console.error("[ProposalEngine] Follow-up email send failed:", err);
    // Every transport call is handled above, so this is a failure before any dispatch: nothing was sent.
    return { state: "refused", detail: `unexpected:${err instanceof Error ? err.message.slice(0, 120) : "error"}` };
  }
}

export async function notifyRepWithBriefing(dealId: number): Promise<void> {
  try {
    const deal = await storage.getDeal(dealId);
    if (!deal) return;

    const contact = deal.contactId ? await storage.getContact(deal.contactId) : null;
    const proposal = deal.savingsProposal as ProposalPayload;
    if (!proposal) return;

    const bestPlan = proposal.plans?.find((p) => p.shortName === proposal.recommendedPlan) || proposal.plans?.[0];
    const proposalUrl = `/dashboard/pipeline?id=${deal.id}`;

    const blueprint = deal.dealBlueprint as DealBlueprint | null;

    const briefingLines = [
      `**New Proposal Ready: ${contact?.companyName || contact?.firstName || "Unknown"}**`,
      ``,
      `📊 **Key Numbers:**`,
      `• Monthly Volume: $${proposal.currentState?.monthlyVolume?.toLocaleString() || "N/A"}`,
      `• Current Rate: ${proposal.currentState?.effectiveRate || "N/A"}`,
      `• Recommended Plan: ${bestPlan?.name || "N/A"}`,
      `• Modeled Annual Cost Difference: $${bestPlan?.annualSavings?.toLocaleString() || "0"}`,
      `• Liberty Monthly Revenue: $${bestPlan?.libertyMonthlyRevenue?.toLocaleString() || "0"}`,
      ``,
    ];

    if (blueprint?.repOpener) {
      briefingLines.push(`💬 **Recommended Opener:**`);
      briefingLines.push(`"${blueprint.repOpener}"`);
      briefingLines.push(``);
    }

    if (deal.likelyObjections && deal.likelyObjections.length > 0) {
      briefingLines.push(`⚠️ **Likely Objections:**`);
      deal.likelyObjections.forEach((obj, i) => {
        briefingLines.push(`${i + 1}. ${obj}`);
      });
      briefingLines.push(``);
    } else if (blueprint && blueprint.likelyObjections && blueprint.likelyObjections.length > 0) {
      briefingLines.push(`⚠️ **Likely Objections:**`);
      blueprint.likelyObjections.forEach((obj: string, i: number) => {
        briefingLines.push(`${i + 1}. ${obj}`);
      });
      briefingLines.push(``);
    }

    if (proposal.recommendedTerminal) {
      briefingLines.push(`🖥️ **Terminal:** ${proposal.recommendedTerminal}`);
      briefingLines.push(``);
    }

    briefingLines.push(`🔗 Proposal Link: ${proposalUrl}`);

    await storage.createNotification({
      channel: "internal",
      title: `Proposal Ready: ${contact?.companyName || contact?.firstName || "Deal #" + dealId}`,
      message: briefingLines.join("\n"),
      type: "alert",
      metadata: {
        dealId: deal.id,
        contactId: deal.contactId,
        annualSavings: bestPlan?.annualSavings,
      },
    });

    if (deal.owner) {
      await storage.createAuthorityTask({
        dealId: deal.id,
        contactId: deal.contactId || undefined,
        title: `Follow up on proposal — ${contact?.companyName || contact?.firstName || "Unknown"}`,
        assignedTo: deal.owner,
        dueDate: new Date(Date.now() + 4 * 60 * 60 * 1000),
        priority: "high",
        description: `Proposal sent. Modeled annual cost difference: $${bestPlan?.annualSavings?.toLocaleString() || "N/A"}. Recommended plan: ${bestPlan?.name || "N/A"}.`,
      });

      if (contact?.ghlContactId) {
        const { createGhlTask: ghlTask } = await import("./ghl");
        ghlTask({
          contactId: contact.ghlContactId,
          title: `Follow up on proposal — ${contact?.companyName || contact?.firstName || "Unknown"}`,
          description: `Proposal sent. Modeled annual cost difference: $${bestPlan?.annualSavings?.toLocaleString() || "N/A"}. Plan: ${bestPlan?.name || "N/A"}.`,
          taskType: "FOLLOW_UP",
          assignedTo: deal.owner || undefined,
          dueDate: new Date(Date.now() + 4 * 60 * 60 * 1000),
        }).catch(err => console.warn("[ProposalEngine] createGhlTask (non-critical):", err.message));
      }
    }

    console.log(`[ProposalEngine] Rep notified for deal ${dealId}`);
  } catch (err) {
    console.error("[ProposalEngine] Rep notification failed:", err);
  }
}
