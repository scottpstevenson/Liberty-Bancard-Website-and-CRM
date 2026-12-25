import { labelZeroBounceResult, type EmailCheckLabel } from "@shared/email-check-labels";

export interface ZeroBounceResult {
  status: "valid" | "invalid" | "unsafe" | "unverified" | "unknown";
  provider: "zerobounce";
  verifiedAt: string;
  subStatus?: string | null;
  /** ZeroBounce's own status word, before the coarse mapping. Present only for a completed check. */
  providerStatus?: string;
  /** Exact plain label (shared inbox, spam trap, catch-all...). Present only for a completed check. */
  label?: EmailCheckLabel;
  skipped?: boolean;
  /** Normalized only; never expose URLs, tokens, provider bodies, or raw errors. */
  reason?: "not_configured" | "http_4xx" | "http_5xx" | "timeout" | "transport" | "parse_error";
  outcome?: "completed" | "unavailable";
}

export type ZeroBounceFetch = (input: string, init?: RequestInit) => Promise<Response>;
/** Read-only account balance protocol. Callers retain their readiness/pause
 * gates; recipient validation and its durable dispatch authority are separate. */
export async function readZeroBounceCredits(apiKey:string,send:ZeroBounceFetch=fetch):Promise<number|null>{
  if(!apiKey.trim())return null;
  try{
    const response=await send('https://api.zerobounce.net/v2/getcredits',{
      method:'POST',body:new URLSearchParams({api_key:apiKey}),signal:AbortSignal.timeout(8000),
    });
    if(!response.ok)return null;
    const body=await response.json();
    const raw=body?.Credits??body?.credits;
    if((typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()==='')return null;
    const credits=Number(raw);
    return Number.isFinite(credits)&&credits>=0?credits:null;
  }catch{return null;}
}
export interface CanonicalZeroBounceDispatch {
  addressClaim: {emailTokenHash:string;claimToken:string};
  operationId: string;
}
async function assertPhysicalDispatch(email: string, context?: CanonicalZeroBounceDispatch) {
  if (!context) throw new Error("CANONICAL_ADDRESS_DISPATCH_CONTEXT_REQUIRED");
  const {createHash}=await import("node:crypto");
  if (createHash("sha256").update(email.trim().toLowerCase()).digest("hex")!==context.addressClaim.emailTokenHash) {
    throw new Error("CANONICAL_ADDRESS_DISPATCH_EMAIL_CHANGED");
  }
  const {assertCanonicalAddressDispatchClaim}=await import("../canonical-address-validation");
  await assertCanonicalAddressDispatchClaim(context.addressClaim,context.operationId);
}

/** Raw validation response used by the business-validation adapter. */
export interface ZeroBounceRawResponse {
  status: string;
  sub_status?: string;
  error?: string;
}

/**
 * Shared low-level ZeroBounce transport. Keeping provider URL construction in
 * this adapter prevents feature services from silently becoming alternate
 * paid-provider clients.
 */
export async function validateEmailRaw(
  email: string,
  apiKey: string,
  fetchImpl: ZeroBounceFetch = fetch,
  context?: CanonicalZeroBounceDispatch,
): Promise<ZeroBounceRawResponse> {
  // Injected protocol tests do not perform physical I/O. Production defaults
  // must prove the shared durable address owner before reaching the provider.
  if (fetchImpl===fetch) await assertPhysicalDispatch(email,context);
  const url = `https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(email)}&ip_address=`;
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(20_000) });
  const { recordPaidProviderCreditSignal } = await import("../provider-credit-alert");
  if (!res.ok) {
    await recordPaidProviderCreditSignal("zerobounce", { httpStatus: res.status, failure: true });
    throw new Error(`ZB_HTTP_${res.status}`);
  }
  const parsed = await res.json() as ZeroBounceRawResponse;
  // ZeroBounce can return HTTP 200 with a body-level error (e.g. an invalid
  // API key or an account that has run out of credits) instead of a non-2xx
  // status — that must not be recorded as a success.
  const bodyError = typeof parsed?.error === "string" && parsed.error.trim() ? parsed.error.trim() : null;
  await recordPaidProviderCreditSignal("zerobounce", { httpStatus: res.status, message: bodyError, failure: Boolean(bodyError) });
  return parsed;
}

export async function verifyEmail(
  email: string,
  opts: { fetchImpl?: ZeroBounceFetch; timeoutMs?: number; dispatch?: CanonicalZeroBounceDispatch } = {},
): Promise<ZeroBounceResult> {
  const apiKey = process.env.ZEROBOUNCE_API_KEY ?? process.env.ZEROBOUNCE_APi_KEY;
  if (!apiKey) {
    return {
      status: "unknown",
      provider: "zerobounce",
      verifiedAt: new Date().toISOString(),
      skipped: true,
      reason: "not_configured",
      outcome: "unavailable",
    };
  }

  try {
    if (!opts.fetchImpl || opts.fetchImpl===fetch) await assertPhysicalDispatch(email,opts.dispatch);
    const url = `https://api.zerobounce.net/v2/validate?api_key=${encodeURIComponent(apiKey)}&email=${encodeURIComponent(email)}`;
    const fetchImpl = opts.fetchImpl ?? fetch;
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000) });
    if (!res.ok) {
      const { recordPaidProviderCreditSignal } = await import("../provider-credit-alert");
      await recordPaidProviderCreditSignal("zerobounce", { httpStatus: res.status, failure: true });
      return {
        status: "unknown",
        provider: "zerobounce",
        verifiedAt: new Date().toISOString(),
        reason: res.status >= 500 ? "http_5xx" : "http_4xx",
        outcome: "unavailable",
      };
    }
    let data: { status: string; sub_status?: string; error?: string };
    try {
      data = (await res.json()) as { status: string; sub_status?: string; error?: string };
    } catch {
      return {
        status: "unknown",
        provider: "zerobounce",
        verifiedAt: new Date().toISOString(),
        reason: "parse_error",
        outcome: "unavailable",
      };
    }
    // ZeroBounce can return HTTP 200 with a body-level error (invalid API key,
    // account out of credits) instead of a non-2xx status — don't record that
    // as a success, or a real outage never accumulates a failure streak.
    const bodyError = typeof data.error === "string" && data.error.trim() ? data.error.trim() : null;
    const { recordPaidProviderCreditSignal } = await import("../provider-credit-alert");
    await recordPaidProviderCreditSignal("zerobounce", {
      httpStatus: res.status, message: bodyError, failure: Boolean(bodyError),
    });
    if (bodyError) {
      return {
        status: "unknown",
        provider: "zerobounce",
        verifiedAt: new Date().toISOString(),
        reason: "http_4xx",
        outcome: "unavailable",
      };
    }
    const raw = (data.status || "").toLowerCase();
    const subStatus = data.sub_status || null;

    const label = labelZeroBounceResult(raw, subStatus);

    let mapped: ZeroBounceResult["status"];
    // ZeroBounce reports a role address on an accept-all domain as "valid". Shared inboxes stay blocked
    // until the owner chooses a policy for them, however they were reported.
    if (label === "shared_inbox") {
      mapped = "unsafe";
    } else if (raw === "valid") {
      mapped = "valid";
    } else if (["invalid", "abuse", "spamtrap", "do_not_mail"].includes(raw)) {
      mapped = "unsafe";
    } else if (["catch-all", "unknown"].includes(raw)) {
      mapped = "unverified";
    } else {
      mapped = "unknown";
    }

    return {
      status: mapped,
      provider: "zerobounce",
      verifiedAt: new Date().toISOString(),
      subStatus,
      providerStatus: raw,
      label,
      outcome: "completed",
    };
  } catch (err: any) {
    return {
      status: "unknown",
      provider: "zerobounce",
      verifiedAt: new Date().toISOString(),
      reason: err?.name === "TimeoutError" || err?.name === "AbortError" ? "timeout" : "transport",
      outcome: "unavailable",
    };
  }
}
