/** Preserve the first abort reason on browsers without AbortSignal.any or timeout. */
export function readDeadline(parent: AbortSignal | undefined, ms: number): AbortSignal {
  if (parent?.aborted) return parent;
  if (typeof AbortSignal.timeout === "function" && typeof AbortSignal.any === "function") {
    const timer = AbortSignal.timeout(ms);
    return parent ? AbortSignal.any([parent, timer]) : timer;
  }
  const controller = new AbortController();
  const cancel = () => controller.abort(parent?.reason);
  const timer = setTimeout(() => controller.abort(new DOMException("Request timed out", "TimeoutError")), ms);
  parent?.addEventListener("abort", cancel, {once: true});
  controller.signal.addEventListener("abort", () => {
    clearTimeout(timer);
    parent?.removeEventListener("abort", cancel);
  }, {once: true});
  return controller.signal;
}
