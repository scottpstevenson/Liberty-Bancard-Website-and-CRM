# Reviewed Payarc signature emails

Matt approved: inspect the GHL agreement, prevent duplicate agreements, enable production Payarc signatures only after staff review.

Production inspection: no GHL template configured, no recorded GHL documents, two legacy queued states, no Payarc cases. GHL code names its document Merchant Processing Agreement; no actual configured agreement text exists to inspect. Boarding policy is absent; owner document requirements remain required before any submission. Do not invent them.

Use the existing role-protected staff preparation and explicit Submit to Processor flow, current-revision/payload fences, durable signature claim, and uncertain-outcome hold. Enable only request_signature production authority plus the existing worker flag. Add a narrow processor-boarding capability so the selective production profile runs boarding and Payarc lifecycle workers without selecting the merchant-application GHL outbox or other queues. While Payarc signing is enabled, refuse new GHL agreement queue requests and suppress previously queued unsent GHL requests. Preserve historical documents and uncertain dispatch evidence. At the Payarc dispatch fence, block any historical GHL document or signature dispatch for staff reconciliation. Update the receipt to explain review before signing.

Verify capability isolation, GHL queue/dispatch suppression, legacy agreement holds, reviewed Payarc happy path and uncertain send behavior with targeted checks. Production verification must establish deployed source, enabled runtime selection and signature authority, no duplicate GHL lane, and no unrequested real test invitation. Keep patch_merchant unauthorized and all other worker groups unchanged.
