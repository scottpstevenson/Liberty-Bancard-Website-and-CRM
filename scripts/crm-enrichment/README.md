# CRM directory organic pilot

One authorized cohort of 1,000 businesses. Use only the private pilot24 clone of the historical inventory on the local Unix socket. The clone includes norm, tel, hostof, selected, bound, directory and scoring views, plus local migrations 0140 and 0298. Keep this database for the entire pilot. Never recreate it to retry work. The CRM connection is read-only and used for eligibility, provider controls, billing holds and outreach checks. Legacy lookup and quarantine tables are exclusion sources only. No campaign, enrollment or provider worker is started.

Set S to the private socket directory. The private Terminal session supplies read-only connection parameters and the prepaid key through a restricted local socket. Do not put secrets in flags, logs or Git. Run with the repository tsx binary.

- check.ts runs a transaction-rolled-back gateway fixture and simulated 1,000-business run.
- pilot.ts with no argument inventories local candidates only. --preflight freezes a cohort after live checks. --first sends a single organic search from the frozen cohort. --run resumes the remaining slots.
- report.ts shows aggregate outcomes. --project applies only corroborated, unique hosts to the private clone after all 1,000 receipts and refreshes directory matches and scores. No live promotion or assertion of website availability.

Each slot is reserved durably before its only request. A session advisory lock serializes runners. The first 1,000 single-page organic searches at one credit each leave 250 credits unallocated. There are no retries or alternative endpoints. A missing, abnormal or ambiguous charge stops subsequent requests. Reconcile interrupted slots manually against provider evidence, never clear the ledger. Production controls refresh every 20 slots. Pilot accounting is local and separate from unrelated provider activity.

The query contains only normalized business name, city, state and the words official website. No search snippets or raw responses are persisted. A place ID or registry record alone cannot promote a domain. Require a name, local geography and matching phone or business street. Multiple candidate sites and previously known or shared domains stay on hold.

A business that fails the live recheck can be replaced only before reservation. The transaction saves its ID and slot in crm_pilot_exclusions and uses the next eligible unused candidate. The projection also requires a distinctive name token in the domain label and holds suspected directories. Review outcomes are candidates only. No pages were fetched to confirm ownership or liveness. Multi-host conflicts are counted without retaining the raw results.

Where provider_controls has no defined period, its cumulative consumption spans months. The pilot compares the current Serper reporting window against both configured limits and deducts outstanding reservations. For a dated period it also checks that period's consumption. No production counters are updated.

## Operating inventory revision

Run inventory.ts on the isolated clone for the Dec 24 snapshot. Supply an ISO date to change the reference time. This path opens a read-only transaction and never requests credentials or uses a provider.

Use the most recent historical observation of each unique Maps place, with a 90-day freshness assumption. A closure wins tied timestamps. Require a matching city, state, recorded phone and numbered operating address, then a merchant sector with more than registry or name inference. Strict candidates also require a normalized name match. A repeated listing phone does not prove the number works today. Neither a registry address nor a place ID alone qualifies.

Potential contacts have an unmatched, reviewable leadership record with a first and last name, a unique business domain matching the email, plus matching phone or company and city. Suggestions cannot authorize paid discovery. Separate website gaps from records with retained evidence, holds and previous pilot charges. The priority selector additionally requires linked, reviewable leadership evidence. No padding with weaker candidates. Preserve the original completed ledger. No further spending is authorized.

Future queries may use the public business phone when corroborated. Results need a matching name and geography with phone, street or an exact place ID. A weak competing listing no longer vetoes a single strong match. Multiple strong hosts and shared domains remain for review. Past raw responses cannot be replayed.

## CRM-wide reconciliation

Run reconcile.ts before inventory.ts on the local pilot24 clone. This replaces only derived v3 tables, within one transaction. It preserves source rows, direct links, parent affiliations, review decisions and the paid ledger. Inventory writes an aggregate CSV in the private pilot directory. No provider or outbound calls are involved.

The operating evidence column now accepts a matching company email and domain, a saved site extraction signal, local address and phone, local phone and domain, a named leader with matching organization and domain, or corroborated Maps evidence. A known closure takes precedence. These are indicators, not proof of current operations. The narrower priority view still applies industry, identity and outreach holds.

Business labels and contact labels are separate. Do not add them. Parent-only affiliations are included in contacts without a direct link. Contact-only groups share normalized company, corporate domain, city, state and street beyond the existing domain inventory. They require an aligned email, usable phone, and consistent industry. They may represent multiple locations or duplicates and are never inserted as new businesses.
