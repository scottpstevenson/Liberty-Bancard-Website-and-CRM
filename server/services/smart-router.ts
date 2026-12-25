import { storage } from "../storage";
import type { Contact } from "@shared/schema";

interface RoutingResult {
  sequenceIds: number[];
  sequenceNames: string[];
  reason: string;
  complianceBlocked: boolean;
  complianceReason?: string;
}

function checkCompliance(contact: Contact): { allowed: boolean; reason?: string; channelsAllowed: string[] } {
  const channelsAllowed: string[] = [];

  if (contact.doNotContact) {
    return { allowed: false, reason: "Contact flagged as Do Not Contact", channelsAllowed: [] };
  }

  if (contact.coolingUntil && new Date(contact.coolingUntil) > new Date()) {
    return { allowed: false, reason: `Contact in cooling period until ${new Date(contact.coolingUntil).toLocaleDateString()}`, channelsAllowed: [] };
  }

  if (contact.contactAttempts && contact.contactAttempts >= 10) {
    const lastContact = contact.lastContactedAt ? new Date(contact.lastContactedAt) : null;
    const daysSinceContact = lastContact ? (Date.now() - lastContact.getTime()) / 86400000 : 999;
    if (daysSinceContact < 30) {
      return { allowed: false, reason: "Contact attempt limit reached (10 in 30 days). Cooling required.", channelsAllowed: [] };
    }
  }

  if (contact.consentEmail !== false) {
    channelsAllowed.push("email");
  }

  if (contact.consentSms && contact.smsOptInAt) {
    channelsAllowed.push("sms");
  }

  channelsAllowed.push("task");
  channelsAllowed.push("call_reminder");

  if (channelsAllowed.length === 0) {
    return { allowed: false, reason: "No communication channels consented", channelsAllowed: [] };
  }

  return { allowed: true, channelsAllowed };
}

// Historical thresholds never grant permission to enroll a contact.
export async function routeContact(_contactId:number):Promise<RoutingResult>{
  return {sequenceIds:[],sequenceNames:[],reason:"Manual review required. Priorities never enroll contacts.",complianceBlocked:true};
}

export async function getRoutingRecommendation(contactId: number): Promise<{
  recommendations: { sequenceName: string; reason: string }[];
  complianceStatus: { allowed: boolean; reason?: string; channelsAllowed: string[] };
  currentEnrollments: { sequenceName: string; status: string }[];
}> {
  const contact = await storage.getContact(contactId);
  if (!contact) {
    return { recommendations: [], complianceStatus: { allowed: false, reason: "Contact not found", channelsAllowed: [] }, currentEnrollments: [] };
  }

  const compliance = checkCompliance(contact);
  const allSequences = await storage.getFollowUpSequences();

  const enrollments = await storage.getContactEnrollments(contactId);
  const currentEnrollments = await Promise.all(
    enrollments.filter(e => e.status === "active").map(async e => {
      const seq = allSequences.find(s => s.id === e.sequenceId);
      return { sequenceName: seq?.name || `Sequence #${e.sequenceId}`, status: e.status || "unknown" };
    })
  );

  return {
    recommendations: [],
    complianceStatus: compliance,
    currentEnrollments,
  };
}

export { checkCompliance };
