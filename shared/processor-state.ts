export type ProcessorHealthState = "disabled" | "missing_contract" | "missing_credentials" | "configured_unverified" | "sandbox_verified" | "production_authorized" | "expired_or_drifted" | "held";
type State = { status: string; next: string; tone: "attention" | "off" | "ok" };
const PROCESSOR_STATE: Record<ProcessorHealthState, State> = {
  disabled: { status: "Turned off", next: "Applications are not sent to it.", tone: "off" },
  missing_contract: { status: "Agreement not recorded", next: "An administrator records what this processor allows before it can be used.", tone: "off" },
  missing_credentials: { status: "Not connected", next: "Its sign-in details have not been added. Applications stay in the CRM.", tone: "off" },
  configured_unverified: { status: "Set up, not tested", next: "Use Test connections to check it.", tone: "off" },
  sandbox_verified: { status: "Working in test mode", next: "No real application is sent.", tone: "ok" },
  production_authorized: { status: "Connected", next: "Approved for real applications.", tone: "ok" },
  expired_or_drifted: { status: "Needs attention", next: "Its access has expired or its settings changed. Ask your processor contact to renew it.", tone: "attention" },
  held: { status: "On hold", next: "Someone paused it. Applications wait.", tone: "attention" },
};
/** The server keeps connection mode apart from its check result: a processor verified on its live address is connected, not in test mode. */
export function processorState(adapter: { healthState?: ProcessorHealthState | string; connectionEnvironment?: "sandbox" | "production" | null; configured: boolean }): State {
  if (adapter.connectionEnvironment === "production" && adapter.healthState === "sandbox_verified") return { status: "Connected", next: "Verified on the processor's live address.", tone: "ok" };
  return PROCESSOR_STATE[(adapter.healthState ?? (adapter.configured ? "configured_unverified" : "missing_credentials")) as ProcessorHealthState] ?? PROCESSOR_STATE.configured_unverified;
}
