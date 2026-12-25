#!/usr/bin/env tsx
/**
 * Pure checks for the nationwide Serper matcher: no database, no network. Every record is made up.
 * Run: npx tsx scripts/test-serper-nationwide-matcher.ts
 */
import {
  evaluateNationwidePlaces, parseUsAddress, planNationwideRequests, sameStreet, usPhoneDigits, isUsableStreet,
  type NationwideLookupInput,
} from "../server/services/serper-nationwide-matcher";

let passed = 0, failed = 0;
function check(label: string, ok: boolean, detail?: unknown) {
  if (ok) { passed++; console.log(`  ✓ ${label}`); } else { failed++; console.error(`  ✗ ${label}`, detail ?? ""); }
}
const base: NationwideLookupInput = {
  businessName: "Cedar Dental LLC", streetAddress: "101 Health Avenue", city: "Tulsa", state: "OK", postalCode: "74103", phone: "(918) 555-0123",
};
const place = (over: Record<string, unknown> = {}) => ({
  title: "Cedar Dental", address: "101 Health Ave, Tulsa, OK 74103", phoneNumber: "(918) 555-0123",
  website: "https://www.cedar-dental.test/home", category: "Dentist", cid: "111", rating: 4.5, ratingCount: 37, ...over,
});

console.log("Inputs");
check("a formatted US phone becomes ten digits", usPhoneDigits("+1 (918) 555-0123") === "9185550123");
check("a repeated-digit placeholder phone is not a phone", usPhoneDigits("5555555555") === null && usPhoneDigits("000-000-0000") === null);
check("a short or foreign phone is not a phone", usPhoneDigits("555-0123") === null && usPhoneDigits("+44 20 7946 0123") === null);
check("a numbered street is usable, a PO box and a bare city are not",
  isUsableStreet("101 Health Avenue") && !isUsableStreet("PO Box 12") && !isUsableStreet("P.O. Box 12") && !isUsableStreet("Tulsa") && !isUsableStreet(null));

console.log("Returned address parsing");
{
  const a = parseUsAddress("101 Health Ave, Suite 4, Tulsa, OK 74103, United States");
  check("a trailing country and a suite do not hide city, state and ZIP", a.city === "Tulsa" && a.state === "ok" && a.zip === "74103" && !!a.street?.startsWith("101 Health Ave"), a);
  const b = parseUsAddress("74103 Ranch Road, Bend, OR");
  check("a five-digit house number is never read as the ZIP", b.zip === null && b.city === "Bend" && b.state === "or", b);
  const c = parseUsAddress("Tulsa, OK 74103");
  check("an address without a street has no street", c.street === null && c.city === "Tulsa" && c.zip === "74103", c);
  check("a missing address is empty", parseUsAddress(null).state === null);
}
check("abbreviated and spelled-out streets agree", sameStreet("101 Health Avenue", "101 Health Ave") && sameStreet("20 North Main Street, Suite 5", "20 N Main St"));
check("a different number, name or direction is a different street",
  !sameStreet("101 Health Avenue", "103 Health Avenue") && !sameStreet("101 Health Avenue", "101 Harbor Avenue") && !sameStreet("20 North Main St", "20 South Main St"));

console.log("Requests");
{
  const plan = planNationwideRequests(base);
  check("location first, then phone, never more than two and never /search",
    plan.length === 2 && plan[0].strategy === "places_name_location" && plan[1].strategy === "places_phone" && plan.every(p => p.endpoint === "/places"), plan);
  check("the first request carries name, city, state and ZIP", /cedar dental/i.test(plan[0].payload.q) && /Tulsa/.test(plan[0].payload.q) && /74103/.test(plan[0].payload.q));
  check("the location bias is the business's own state", plan[0].payload.location === "Oklahoma, United States");
  const noState = planNationwideRequests({ ...base, state: null, city: null });
  check("a missing state is never replaced by Florida", noState.length === 2 && noState.every(p => p.payload.location === "United States" && !/florida|\bfl\b/i.test(JSON.stringify(p.payload))), noState);
  const phoneOnly = planNationwideRequests({ businessName: "Cedar Dental", phone: "9185550123" });
  check("a phone-only business gets one phone request", phoneOnly.length === 1 && phoneOnly[0].strategy === "places_phone");
  const noPhone = planNationwideRequests({ ...base, phone: null });
  check("a business without a phone gets one request", noPhone.length === 1 && noPhone[0].strategy === "places_name_location");
  check("a name alone is never searched", planNationwideRequests({ businessName: "Cedar Dental" }).length === 0);
  check("a name and state alone are never searched", planNationwideRequests({ businessName: "Cedar Dental", state: "OK" }).length === 0);
  check("a name and city without a state are never searched", planNationwideRequests({ businessName: "Cedar Dental", city: "Tulsa" }).length === 0);
  check("a street without a city or ZIP is not a usable location", planNationwideRequests({ businessName: "Cedar Dental", streetAddress: "101 Health Ave", state: "OK" }).length === 0);
}

console.log("Acceptance");
const evalOne = (input: NationwideLookupInput, ...places: any[]) => evaluateNationwidePlaces(input, places);
{
  const r = evalOne(base, place());
  check("phone, street and ZIP agreement is accepted", r.kind === "accepted" && r.listing?.websiteDomain === "cedar-dental.test", r);
  check("the listing carries phone, address, category and review count",
    r.listing?.phone === "9185550123" && r.listing?.address?.zip === "74103" && r.listing?.category === "Dentist" && r.listing?.reviewCount === 37 && r.listing?.rating === 4.5, r.listing);
  check("the corroboration that justified acceptance is recorded", !!r.corroboration?.includes("phone") && !!r.corroboration?.includes("street") && !!r.corroboration?.includes("zip"), r.corroboration);
}
check("no listings is no_match", evalOne(base).kind === "no_match");
check("the first result is not accepted just because it is first",
  evalOne(base, place({ title: "Omega Hardware", address: "9 Oak St, Tulsa, OK 74103", phoneNumber: "(918) 555-9999" })).kind === "rejected");
{
  const r = evalOne(base, place({ title: "Omega Hardware", address: "9 Oak St, Tulsa, OK 74103", phoneNumber: "(918) 555-9999", cid: "9" }), place());
  check("a matching second result is chosen over a non-matching first", r.kind === "accepted" && r.listing?.cid === "111", r);
}
check("the same name in another state is rejected",
  evalOne(base, place({ address: "101 Health Ave, Austin, TX 78701", phoneNumber: null })).kind === "rejected");
check("the same name with no returned geography and no phone is rejected",
  evalOne(base, place({ address: null, phoneNumber: null })).kind === "rejected");
check("the same phone under an unrelated name is rejected (a shared or resold number)",
  evalOne(base, place({ title: "Omega Hardware" })).kind === "rejected");
check("a service-area listing with no address is accepted on phone and name",
  evalOne({ ...base, streetAddress: null }, place({ address: null })).kind === "accepted");
check("a phone-only business is accepted on phone and name",
  evalOne({ businessName: "Cedar Dental", phone: "9185550123" }, place()).kind === "accepted");
check("a longer trading name at the same phone is accepted",
  evalOne({ ...base, businessName: "Cedar Dental" }, place({ title: "Cedar Dental Family Implants and Orthodontics of Tulsa" })).kind === "accepted");
check("a neighbour in the same building with a different name is rejected",
  evalOne(base, place({ title: "Birch Dental Lab", phoneNumber: "(918) 555-7777" })).kind === "rejected");
{
  const weak: NationwideLookupInput = { businessName: "Cedar Dental", city: "Tulsa", state: "OK" };
  check("city and state alone still require a close name", evalOne(weak, place({ title: "Cedar Family Dental Center" })).kind === "rejected" && evalOne(weak, place()).kind === "accepted");
  check("a ZIP that contradicts the business is rejected without a phone or street match",
    evalOne({ ...weak, postalCode: "74199" }, place()).kind === "rejected");
}
{
  const input: NationwideLookupInput = { businessName: "Cedar Dental", city: "Tulsa", state: "OK" };
  const two = evalOne(input, place({ cid: "1" }), place({ cid: "2", address: "900 River Rd, Tulsa, OK 74104", phoneNumber: "(918) 555-0199", website: "https://other-cedar.test" }));
  check("two equally good listings with different websites are ambiguous", two.kind === "ambiguous", two);
  const branches = evalOne(input, place({ cid: "1" }), place({ cid: "2", address: "900 River Rd, Tulsa, OK 74104", phoneNumber: "(918) 555-0199" }));
  check("two branches of one website give the website only, not a guessed phone or address",
    branches.kind === "accepted" && branches.listing?.websiteDomain === "cedar-dental.test" && branches.listing.phone === null && branches.listing.address === null, branches);
  const same = evalOne(input, place({ cid: "1" }), place({ cid: "1" }));
  check("the same listing returned twice is one listing", same.kind === "accepted" && same.listing?.phone === "9185550123");
}
console.log("Websites");
for (const [label, site] of [["a social profile", "https://www.facebook.com/cedar"], ["an ordering site", "https://www.toasttab.com/cedar"], ["a site-builder page", "https://cedar-dental.square.site"], ["a government page", "https://www.ok.gov/cedar"]] as const) {
  const r = evalOne(base, place({ website: site }));
  check(`${label} is never stored as the business website, but the listing is still accepted`, r.kind === "accepted" && r.listing?.websiteDomain === null && r.listing?.websiteRejected !== null, r.listing);
}
check("a provider-supplied reviewsCount is still understood", evalOne(base, place({ ratingCount: undefined, reviewsCount: 12 })).listing?.reviewCount === 12);
check("malformed listings do not throw", evaluateNationwidePlaces(base, [null, 5, { title: 7 }, {}] as any).kind === "rejected");

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
