import type { LifecycleState } from "./lifecycle-service";

/** The lifecycle stage a recorded contact status implies; null when it implies none. */
export function lifecycleForContactStatus(status: string | null | undefined): LifecycleState | null {
  const value = status?.toLowerCase() ?? "";
  if (value.includes("won")) return "APPLICATION_COMPLETE";
  if (value.includes("lost")) return "CLOSED_LOST";
  if (value.includes("active")) return "ACTIVE_PROCESSING";
  return null;
}

/** After a reviewed bulk status change commits, ask the lifecycle authority for the same transition a single edit asks for. */
export async function advanceLifecycleForStatus(contactIds: readonly number[], status: string | null | undefined, actorId: string): Promise<void> {
  const next = lifecycleForContactStatus(status);
  if (!next || !contactIds.length) return;
  const { LifecycleService } = await import("./lifecycle-service");
  for (const contactId of contactIds) {
    await LifecycleService.transition(contactId, next, {
      trigger: "contact_status_update", source: "records-bulk-review", actorType: "user", actorId,
    }).catch((error: Error) => console.warn(`[Lifecycle] Bulk status transition failed for contact #${contactId}:`, error.message));
  }
}
