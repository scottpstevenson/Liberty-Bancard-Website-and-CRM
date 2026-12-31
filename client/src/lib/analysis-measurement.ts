// Only expose the safe measurement result. Never return the opaque CRM receipt to the page.
export async function readAnalysisMeasurement(response: Response) {
  if (response.status !== 201) return null;
  try {
    const data = await response.json();
    if (data?.leadCountable !== true) return null;
    const reviewed = data.metaLeadEligible === true && ["completed", "accepted"].includes(data.status);
    const ticket = reviewed ? data.metaLeadTicket : undefined;
    return {
      counts: reviewed ? "all" as const : "google" as const,
      ticket:
        typeof ticket === "string" &&
        /^[a-f0-9-]{36}\.\d{13}\.[\w-]{43}$/.test(ticket)
          ? ticket
          : undefined,
    };
  } catch {
    return null;
  }
}
