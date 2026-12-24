import { useCallback, useSyncExternalStore } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";

/** True while a visible read under any of these key prefixes has failed and has nothing earlier to show. */
export function useFailedReads(prefixes: readonly QueryKey[]): boolean {
  const cache = useQueryClient().getQueryCache();
  const id = JSON.stringify(prefixes);
  const subscribe = useCallback((notify: () => void) => cache.subscribe(notify), [cache]);
  const read = useCallback(() => (JSON.parse(id) as QueryKey[]).some((queryKey) =>
    cache.findAll({ queryKey, type: "active" }).some((query) => query.state.status === "error" && query.state.data === undefined)), [cache, id]);
  return useSyncExternalStore(subscribe, read, () => false);
}
