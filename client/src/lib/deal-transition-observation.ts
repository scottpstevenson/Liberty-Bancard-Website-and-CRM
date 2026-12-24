export class DealTransitionObservationError extends Error {
  constructor(message:string, readonly scope?:string){super(message);this.name="DealTransitionObservationError";}
}

/** Consumes the command owner's structural read. Never grants role, object,
 * readiness, version or pause authority; the actual command must recheck those. */
export function requireDealTransitionObservation(value:unknown,id:number,expectedStage:string,target:string):void {
  const v=value as {dealId?:number;stage?:string;stages?:unknown;capability?:string}|null;
  if(!v || v.dealId!==id || v.stage!==expectedStage || v.capability!=="structural_policy_observation_only" ||
    !Array.isArray(v.stages) || v.stages.some(s=>typeof s!=="string"))
    throw new DealTransitionObservationError("The current stage of this deal could not be confirmed. Nothing was changed. Reload the board, then try again.");
  if(target!==expectedStage && !v.stages.includes(target))
    throw new DealTransitionObservationError(`A deal in ${expectedStage} cannot move to ${target}. Nothing was changed. Choose a different stage.`);
}

const BULK_REASONS: Record<string, string> = {
  DEAL_STAGE_ILLEGAL: "This deal cannot move to that stage from where it is now. Nothing was changed.",
  DEAL_STAGE_STALE: "Someone else moved this deal after the board loaded. Check its current stage, then try again.",
  "Record unavailable": "This deal is no longer available to you.",
  "Go-live prerequisites not met": "This deal is not ready to go live. Finish its onboarding checklist first.",
  "Earlier outcome unresolved": "Not tried, because an earlier deal in this group could not be confirmed.",
  "Read back this deal before retrying": "The move could not be confirmed. Check its current stage before you try again.",
};
/** The bulk route answers with short codes; people read a sentence. An unknown code is never shown as it is. */
export const bulkStageReason = (reason: string | null | undefined) =>
  !reason ? null : BULK_REASONS[reason] ?? (/^[A-Z0-9_]+$/.test(reason) ? "This deal was not moved. Open it to see its current stage." : reason);
