/**
 * Serve the last good result at once and refresh it in the background.
 *
 * One section is one independently timed read. A slow or failed section never
 * blanks its neighbours: the last good value stays available with the time it
 * was read, and a value that has never been read is reported as such, never as
 * zero. Authorize the request before reading; a section holds no actor scope.
 */
export type SectionStatus = "current" | "refreshing" | "stale" | "preparing" | "unavailable";
export interface SectionRead<T> {
  value: T | null;
  /** When the value being served was read; null when nothing has been read yet. */
  asOf: string | null;
  status: SectionStatus;
}
export interface SectionOptions<T> {
  key: string;
  /** Younger than this is served without starting a refresh. */
  freshMs: number;
  /** A refresh that has not finished by then is reported as failed. */
  timeoutMs: number;
  /** Pause after a failure so a broken read is not repeated on every request. */
  retryMs?: number;
  /** Full-table reads share a small queue so they do not slow each other down. */
  heavy?: boolean;
  load: () => Promise<T>;
}
export interface LiveSection<T> {
  readonly key: string;
  /** Resolves with what is known after at most `waitMs`; the refresh carries on. */
  read(waitMs: number): Promise<SectionRead<T>>;
  /** The next read refreshes, still serving the last good value meanwhile. */
  invalidate(): void;
}

const HEAVY_LIMIT = 2;
let heavyRunning = 0;
const heavyQueue: Array<() => void> = [];
async function withHeavySlot<T>(work: () => Promise<T>): Promise<T> {
  if (heavyRunning >= HEAVY_LIMIT) await new Promise<void>((resolve) => heavyQueue.push(resolve));
  else heavyRunning++;
  try {
    return await work();
  } finally {
    const next = heavyQueue.shift();
    if (next) next();
    else heavyRunning--;
  }
}

export function liveSection<T>(options: SectionOptions<T>): LiveSection<T> {
  const retryMs = options.retryMs ?? 15_000;
  let value: T | null = null;
  let readAt = 0;
  let failedAt = 0;
  let generation = 0;
  let loadedGeneration = -1;
  let flight: Promise<void> | null = null;

  const fail = (error: unknown) => {
    failedAt = Date.now();
    console.error(`[live-section] ${options.key} not refreshed:`, (error as { code?: string })?.code ?? (error as Error)?.message ?? "read_failed");
  };
  const refresh = (): Promise<void> => {
    if (flight) return flight;
    const startedGeneration = generation;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((resolve) => {
      timer = setTimeout(() => { fail(new Error("read_timeout")); resolve(); }, options.timeoutMs);
      timer.unref?.();
    });
    // `flight` is held until the read itself settles, so a slow read never runs twice at once.
    const settled = (options.heavy ? withHeavySlot(options.load) : Promise.resolve().then(options.load))
      .then((next) => {
        value = next;
        readAt = Date.now();
        failedAt = 0;
        loadedGeneration = startedGeneration;
      }, fail)
      .finally(() => { clearTimeout(timer); flight = null; });
    flight = Promise.race([settled, limit]);
    return flight;
  };

  return {
    key: options.key,
    invalidate() { generation++; failedAt = 0; },
    async read(waitMs) {
      const now = Date.now();
      const known = readAt > 0;
      const due = !known || loadedGeneration < generation || now - readAt >= options.freshMs;
      const coolingDown = failedAt > 0 && now - failedAt < retryMs;
      if (due && (flight || !coolingDown)) {
        const work = refresh();
        if (!known && waitMs > 0) {
          let timer: ReturnType<typeof setTimeout> | undefined;
          await Promise.race([work, new Promise<void>((resolve) => { timer = setTimeout(resolve, waitMs); })]).finally(() => clearTimeout(timer));
        }
      }
      if (readAt === 0) return { value: null, asOf: null, status: failedAt > 0 ? "unavailable" : "preparing" };
      const current = loadedGeneration === generation && Date.now() - readAt < options.freshMs;
      return {
        value,
        asOf: new Date(readAt).toISOString(),
        status: current ? "current" : failedAt > 0 ? "stale" : "refreshing",
      };
    },
  };
}

/** Oldest read time among the sections actually shown; null when none is. */
export function oldestAsOf(reads: ReadonlyArray<SectionRead<unknown>>): string | null {
  const times = reads.flatMap((read) => (read.asOf ? [read.asOf] : []));
  return times.length ? times.reduce((a, b) => (a < b ? a : b)) : null;
}
