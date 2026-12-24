import type { ContactReach } from "./contact-reach";
import type { TaskEvidence } from "./task-evidence";

/**
 * One plain sentence that tells the owner what to do next. It uses recorded facts only (the kind of request, the state of the
 * statement, the ways this person can be reached) and returns null when nothing recorded says what the work is.
 */
export function taskNextStep(input: { status: string | null; evidence: TaskEvidence | null; phone: string | null; email: string | null; reach?: ContactReach | null }): string | null {
  const { status, evidence, reach } = input, phone = reach?.call ? null : input.phone, email = reach?.email ? null : input.email;
  if (status === "completed") return "This task is done. Add a follow-up if there is more to do.";
  if (status === "cancelled") return "This task was cancelled.";
  // A stop is checked before anything else, whether or not the request behind the task can be read.
  if (reach?.call?.refused && reach.email?.refused) return "This person is marked do not contact. Check with a manager before doing anything else.";
  if (!phone && !email && (input.phone || input.email)) return `There is no way left to reach them. ${(reach?.email ?? reach?.call)?.reason}. Check with a manager before doing anything else.`;
  const request = evidence?.state === "linked" ? evidence.request : null;
  if (!request) return null;
  const verb = phone && email ? "Call or email" : phone ? "Call" : email ? "Email" : null;
  if (!verb) return "There is no phone number or email on this request. Open the request to see if it can be matched to someone.";
  switch (request.sourceType) {
    case "statement_upload": {
      const file = evidence!.file;
      if (!file || file.state === "none_recorded" || file.state === "missing") return `${verb} them and ask for the statement again. No file is saved with this request.`;
      if (file.state === "unavailable" || file.review.state === "unavailable") return "Check that the statement opens, then add it to the review queue.";
      if (file.review.state === "none") return "Add the statement to the review queue, then tell them when to expect an answer.";
      return file.review.proposalReady ? `The statement review is finished. Prepare the proposal, then ${verb.toLowerCase()} them.` : "The statement is being reviewed. Follow up when the savings are ready.";
    }
    case "equipment_inquiry": case "equipment_request": case "equipment_order": return `${verb} them about the equipment they asked for.`;
    case "callback_form": return phone ? "Call them back." : "They asked for a call but left no number. Email them to get one.";
    case "estimate_form": case "free_analysis": return `${verb} them about the savings estimate they asked for.`;
    case "support_form": return `${verb} them about their support request.`;
    case "appointment_booked": return "Get ready for the appointment, then record what happened.";
    case "privacy_request": return "Handle this privacy request before its deadline.";
    case "partner_application": case "referral_submission": return `${verb} them about their partner request.`;
    case "merchant_application": return "Check the application, then tell them what is still needed.";
    default: return `${verb} them to answer their question and find out what they need.`;
  }
}
