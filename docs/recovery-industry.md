# Offline classification and website review

Run `bash scripts/reports/local-business-snapshot.sh SOCKET_DIRECTORY PORT DATABASE` against an isolated local copy. The report reads the snapshot in a read-only transaction and emits aggregate counts. It never calls providers, checks live websites, updates CRM records or grants outreach eligibility.

The baseline and extended run use identical safety filters. The baseline omits registry labels and linked websites. The extended run includes both and recomputes shared hosts across the inventory. Use the stored status breakdown to separate missing, conflicting and unresolved records from mapped or excluded businesses. The general directory classifier and campaign eligibility answer different questions.

* Preserved means an existing manual or verified classification remains authoritative. Check conflicting evidence separately.
* High means a substantiated proposal supported by verified retained evidence with proof references. No proposals are applied.
* Suggestion means review is required. Accepted Sunbiz claims must match the business name, city and state. Their inferred labels remain suggestions even when those fields agree.
* Hold includes conflicting, unclassified and excluded outcomes.

Only active production contacts with an unambiguous verified business link may contribute a website or corporate email domain. Review holds, staff markers and quarantines filter those links. A linked website is a candidate host with unknown liveness. Shared and conflicting hosts are reported separately. A hash or signal count alone cannot identify a host. Missing provider rows cannot be reconstructed from those aggregates.
