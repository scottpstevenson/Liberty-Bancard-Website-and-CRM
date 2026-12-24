import { readDeadline } from "@/lib/read-deadline";
/** Custom query functions can ignore cancellation or stall while parsing a body.
 * Stop waiting in either case and never publish a late result into the cache. */
export async function boundedCrmRead<T>(
  parent: AbortSignal,
  read: (signal: AbortSignal) => T | Promise<T>,
  milliseconds = 10_000,
): Promise<T> {
  const signal = readDeadline(parent, milliseconds);
  if (signal.aborted) throw signal.reason ?? new DOMException("Aborted","AbortError");
  let abort!: () => void;
  const deadline = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([deadline, read(signal)]);
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
