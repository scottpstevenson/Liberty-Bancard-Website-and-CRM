export const TRAINING_GUIDE_IDS = [
  "prospecting", "how-to-sell", "statement-review", "closing", "onboarding", "quick-start",
] as const;

export type TrainingGuideId = typeof TRAINING_GUIDE_IDS[number];

export interface EmployeeGuideProgress {
  userId: string;
  guideId: TrainingGuideId;
  assignedAt: string | null;
  dueOn: string | null;
  completedAt: string | null;
  signedOffAt: string | null;
}
