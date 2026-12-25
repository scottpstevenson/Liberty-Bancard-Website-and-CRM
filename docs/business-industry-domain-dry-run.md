# Offline business industry and domain recovery

This local tool evaluates the **entire supplied inventory** and prints only an
aggregate dry run. It cannot connect to a database, look up a business, fetch a
website, call a model/provider, apply a change, start a worker, or enroll/send.
SFP taxonomy, acceptance, cohorts and outreach eligibility are separate and
unchanged. The reported 75,521 unresolved businesses is **not** an expected result
or a measured count in this work.

## Run locally

Requires Node 22.22 or later, as declared by this repository. No dependency
installation or environment credentials are needed.

```sh
node --experimental-strip-types scripts/business-industry-dry-run.ts scripts/fixtures/business-industry-inventory.synthetic.jsonl
node --experimental-strip-types scripts/test-business-industry-recovery.ts
node --experimental-strip-types scripts/test-business-industry-recovery.ts --scale
```

The sample has six fabricated businesses and fabricated host strings. No hosts
are contacted. The optional scale check generates 80,003 synthetic records in a
temporary directory and removes them afterward. It does not use real inventory
or run other repository suites.

For a separately authorized local export:

```sh
node --experimental-strip-types scripts/business-industry-dry-run.ts /private/local/business-inventory.jsonl
```

Do not commit real exports or row-level decisions. Store private working exports
outside the repository or under its ignored `.local/` directory. Do not load
application `.env` files or production database clients to run this tool.

## Export contract and trust boundary

Input is UTF-8 JSONL: one header followed by exactly one business per line. The
header is `{ "type": "inventory", "schemaVersion": 1, "snapshotAt":
"2026-12-24T17:00:00Z", "expectedBusinesses": 6 }`. The count must come from the
same complete export snapshot. The tool verifies row accounting; it cannot prove
that an exporter omitted no database rows while also understating the count.

Each business requires `type: "business"`, a unique nonblank string `businessId`,
`recordClass`, `name`, and an `evidence` array. Optional fields are:

- `industryPrimary`, `industrySecondary`, `description`, `website` — original
  stored fields. These alone do not establish a new supported industry.
- `corporateEmailDomains` — extracted domains only, **never email addresses**.
- `existingIndustry: { label, authority: "manual" | "supported", sourceRef }` —
  the exporting owner must include every applicable existing protected decision.
  Unknown manual labels are preserved as `unmapped_existing` in aggregate counts.

Evidence has `kind` (`category`, `description`, `website`,
`corporate_email_domain`), `value`, `source` (`business_record`, `retained_import`,
`retained_website`, `source_history`, `corporate_email`), `sourceRef`, `binding`
(`verified`, `unverified`, `conflicting`), and `proofRefs` (an array of references).
Verified evidence requires at least one proof reference. Unknown input fields
fail validation, preventing silently ignored manual/protection fields.

**Binding is an attestation from the exporter, not verification performed by this
tool.** The exporter must verify identity against the exact business, original
import execution/row coordinates and retained payload hash, and current
non-superseded source/relationship decisions. Proof references must identify
that evidence. Do not mark name/city matches, unreviewed joins, discredited or
quarantined evidence, contact-derived assertions, or a bare source reference as
verified. Names, contact email domains and repeated copies are not independent
corroboration. No live export is included or authorized by this implementation.

`businessEvidenceFromRetainedImport()` reuses the existing provider column maps
to project category and website candidates from already-retained Maps/Apollo
rows. It requires explicit provenance and carries the caller's binding unchanged.
It does not import consent claims, person fields, keywords, email-validity
claims, or perform identity matching. Missing original rows require additional
evidence, not reconstructed values. A future exporter must perform the source
verification above before calling it with `binding: "verified"`.

## Decisions and protections

General industry uses its own versioned, finite taxonomy. It includes known
non-SFP industries (legal, food service, retail, etc.). Medical spa is a distinct
general industry; this does not change its SFP treatment. Arbitrary labels are
never emitted as aggregate keys.

- Manual/supported classifications are preserved. Contradictory verified
  categories are counted as preserved decisions with conflicting evidence.
- Only a verified exact category/alias substantiates a new industry proposal.
  Name matches, descriptions, unverified categories and stored industry fields
  supply suggestions. Negated, audience and supplier contexts are conservative
  exclusions from prose/name suggestions. Distinct industry signals conflict,
  including a verified category contradicted by a weaker suggestion;
  repeated imports never win a vote. Unknown categories remain unresolved.
- Domain recovery proposes only a host explicitly present in a recorded
  website. Verified source binding is required for `recoverable_recorded_domain`.
  A corporate email domain alone is only a suggestion, even if its affiliation is
  verified. No URL is invented; every result says liveness was not checked.
- Existing website fields are never replaced. Invalid, shared or contradictory
  existing hosts are marked for review. Multiple candidate hosts are held, even
  when one is from a weaker source. A host associated with more than one business
  anywhere in the inventory is held for shared-host review, including chains.
  This tool never selects a branch or modifies an affiliation.
- Directory/government hosts, known free email/shared hosting domains, IPs,
  private/local/reserved names, credentials, unsupported schemes and malformed
  hosts are rejected. Full hostnames are compared after removing `www.`; there
  is no guessed parent-domain match, public-suffix database or DNS check. Lists
  are finite: acceptance is a **candidate**, not independent ownership proof or
  a guarantee that a host is dedicated, public, current, registered or reachable.
- Only `recordClass: "canonical"` receives proposals. Other recognized classes
  count as excluded but still participate in shared-host detection. Opt-outs,
  customer/deal protection, provider billing, manual decisions, source history,
  contacts and SFP state are never changed or interpreted as outreach approval.

The pure decision retains source references in memory for owner review and
tests. The CLI prints none of them: only fixed industry IDs, status counts,
proposal counts by industry, unresolved/excluded counts, evidence source counts,
shared-host counts, input SHA-256 and snapshot time. It never prints business
names, identifiers, domains, raw labels/descriptions, person information, file
paths, or source/proof references. Error output uses fixed codes only.

## Completeness and repeatability

Two streaming passes first discover host sharing across the full inventory,
then aggregate decisions. Memory retains business IDs and host ownership, not
whole evidence records. Duplicate business IDs, unsupported fields, malformed
rows, count mismatches or a changed input hash fail the run before any report is
printed. No report is emitted for partial data. Stable input produces identical
JSON, including the snapshot time and input hash; there is no wall-clock field.

The report is advisory and has `appliedChanges: 0`. To turn a proposal into a CRM
change requires a separate decision, current source/ownership revalidation,
versioned evidence, preservation of existing manual decisions, and the existing
application authorities. There is no apply flag or mutation path here.

## Verification and limitations

Targeted tests cover classification boundaries, provenance, replay deduplication,
ambiguous names, contradictory sources, protected labels, chains/shared hosts,
excluded records, existing websites, generic hosts, malformed input, complete
count reconciliation, repeatability, CLI privacy, and the optional synthetic
scale case. The tool deliberately does not claim database/runtime integration
coverage or coverage of an actual inventory export.

Measured locally on 2026-12-24: all 18 focused check groups passed, including
80,003 synthetic records with matching industry/domain accounting. Targeted
strict TypeScript checking passed. The six-row committed synthetic example
produced one substantiated Healthcare proposal, one preserved manual Legal
classification with a conflict, one Construction/Home Services suggestion, two
unresolved industries and one excluded record. Its domain results were one
recorded-domain recovery proposal, two shared-host holds, one rejected host, one
missing domain and one excluded record. These are fixture results only.

Without a local export, real recovery totals and the composition of the reported
75,521 remain unknown. This implementation does not build a production exporter,
repair SFP's differing med-spa mappings, or add automatic jobs. Unknown/missing
evidence still requires owner review, a separately authorized source export, or
external research. No external research is attempted.
