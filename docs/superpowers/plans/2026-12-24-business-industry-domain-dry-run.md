# Business industry and domain recovery implementation

Approved design: `docs/superpowers/specs/2026-12-24-crm-enrichment-design.md`
(shared design commit `1e8841b3`). Base: `2835fd79`.

1. Add a pure, versioned general-industry classifier, separate from SFP, that
   preserves manual/supported labels and distinguishes evidence, suggestions,
   conflicts, missing evidence and excluded records. Keep decision provenance.
2. Add conservative domain candidate recovery from stored websites, verified
   retained source history and corporate email domains. Never construct a URL,
   infer liveness, overwrite an existing website, or choose a branch from a
   shared host. Deduplicate evidence without counting repeated imports as votes.
3. Add an offline JSONL inventory reader with an expected-count/snapshot header,
   duplicate-ID checks, full-inventory shared-host detection, and aggregate-only
   output. No DB client, provider transport, worker, mutation or SFP integration.
4. Test pure decisions, ambiguous names, conflicting categories, repeated
   imports, chains/shared hosts, excluded hosts, existing decisions, complete
   inventory accounting, invalid input, CLI privacy and unchanged reruns.
5. Document the export contract, execution, evidence trust boundary and limits.
   Commit only code, documentation and synthetic fixtures. Real inventory counts
   require a separately supplied local export; do not access production.
