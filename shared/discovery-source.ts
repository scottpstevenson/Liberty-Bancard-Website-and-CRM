// Fixed ASCII choices only. A declaration is never a click ID or advertising consent.
export const discoveryOptions = [
  "Google Search", "Google ad", "Facebook", "Instagram", "ChatGPT or another AI tool",
  "Friend or business referral", "Other", "Not sure",
] as const;

export function discoverySource(value: unknown) {
  return discoveryOptions.find(option => option === value);
}
