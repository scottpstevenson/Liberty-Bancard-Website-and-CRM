export const milestones = {
  Contacted: "Two-way contact confirmed",
  QualifiedLead: "Sales qualification confirmed",
  ApplicationSubmitted: "Application submitted",
  Approved: "Merchant approved",
  ConvertedLead: "Merchant activated",
} as const;
export type Milestone = keyof typeof milestones;
export const isMilestone = (s: unknown): s is Milestone =>
  typeof s === "string" && Object.hasOwn(milestones, s);
