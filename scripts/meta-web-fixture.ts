import type { WebLedger } from "../server/services/meta-web-ledger";
export function fixtureLedger(): WebLedger {
  const seen = new Set<string>();
  return {
    async claim(name, id) {
      return seen.has(name + id) ? "done" : { lease: "fixture" };
    },
    async finish(name, id, _lease, delivered) {
      if (delivered) seen.add(name + id);
    },
  };
}
