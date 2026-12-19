import { markLanding } from "./landing-check";
// Ephemeral eligibility is never saved as an affirmative consent or offline upload permission.
export type Mode = "opt-in" | "opt-out" | "blocked";
let mode: Mode | undefined;
export function awaitingPolicy() { return mode === undefined && !blocked(); }
export function browserOptOut() {
  return typeof navigator !== "undefined" && (navigator.doNotTrack === "1" || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true);
}
export function blocked() { return browserOptOut() || mode === "blocked"; }
export function defaultMeasurement() { return !blocked() && mode === "opt-out"; }
export function setMode(next: Mode) { mode = next; }
export async function resolveMode(): Promise<Mode> {
  if (browserOptOut()) return "blocked";
  try {
    const response = await fetch("/api/public/measurement-policy", { cache: "no-store", signal: AbortSignal.timeout(3500) });
    if (!response.ok) throw new Error("policy unavailable");
    const { mode } = await response.json();
    return mode === "opt-out" || mode === "blocked" ? mode : "opt-in";
  } catch { markLanding("policyFallback"); return "opt-in"; }
}
