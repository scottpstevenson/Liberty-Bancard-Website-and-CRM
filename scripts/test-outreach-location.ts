/** Pure rules: which state a business is in, from a stated state, a ZIP or an address printed on its own page. */
import assert from "node:assert/strict";
import { resolveOutreachLocation, stateFromZip, statesPrintedOnPage, usStateCode, usStateName } from "../server/services/outreach-location";

const at = (o: Partial<{ id: number; primary: boolean; city: string; state: string; zip: string; fips: string }>) => ({
  locationId: o.id ?? null, isPrimary: o.primary ?? false, city: o.city ?? null, state: o.state ?? null, postalCode: o.zip ?? null, countyFips: o.fips ?? null });

assert.deepEqual(["TX", " texas ", "District of Columbia", "Ontario", "PR", "", null].map(usStateCode), ["TX", "TX", "DC", null, null, null, null]);
assert.deepEqual(["TX", "WV", "DC"].map(usStateName), ["Texas", "West Virginia", "District of Columbia"]);
for (const [zip, state] of [["33130", "FL"], ["75201", "TX"], ["10001", "NY"], ["02108", "MA"], ["02903", "RI"], ["03101", "NH"], ["04101", "ME"], ["05401", "VT"],
  ["06103", "CT"], ["07102", "NJ"], ["19103", "PA"], ["19801", "DE"], ["20001", "DC"], ["20147", "VA"], ["21201", "MD"], ["25301", "WV"], ["28202", "NC"], ["29201", "SC"],
  ["30303", "GA"], ["39901", "GA"], ["35203", "AL"], ["37201", "TN"], ["39201", "MS"], ["40202", "KY"], ["43215", "OH"], ["46204", "IN"], ["48226", "MI"], ["50309", "IA"],
  ["53202", "WI"], ["55401", "MN"], ["57104", "SD"], ["58102", "ND"], ["59101", "MT"], ["60614", "IL"], ["63101", "MO"], ["66101", "KS"], ["68102", "NE"], ["70112", "LA"],
  ["72201", "AR"], ["73102", "OK"], ["80202", "CO"], ["82001", "WY"], ["83702", "ID"], ["84101", "UT"], ["85001", "AZ"], ["87101", "NM"], ["79901", "TX"], ["88510", "TX"],
  ["89501", "NV"], ["90012", "CA"], ["96813", "HI"], ["97204", "OR"], ["98101", "WA"], ["99501", "AK"], ["33130-1234", "FL"]] as const)
  assert.equal(stateFromZip(zip), state, zip);
for (const zip of ["00901", "09012", "34012", "96201", "96910", "3313", "", null, "ABCDE", "00000", "99999-1"]) assert.equal(stateFromZip(zip), null, String(zip));

// A stated state decides; the primary location first, then the oldest location, then the business itself.
assert.equal(resolveOutreachLocation([at({ id: 5, state: "GA" }), at({ id: 9, primary: true, state: "Texas" }), at({ state: "OH" })], "US").stateCode, "TX");
assert.equal(resolveOutreachLocation([at({ id: 9, state: "GA" }), at({ id: 5, state: "NV" }), at({ state: "OH" })], "US").stateCode, "NV");
assert.equal(resolveOutreachLocation([at({ id: 5, city: "Somewhere" }), at({ state: "OH" })], null).stateCode, "OH");
// South Florida wins wherever it appears, exactly as before.
const sofla = resolveOutreachLocation([at({ id: 1, primary: true, state: "NY" }), at({ id: 2, city: "Miami", state: "FL", zip: "33130" })], "US");
assert.deepEqual([sofla.countyFips, sofla.stateCode, sofla.eligible], ["12086", "FL", true]);
assert.deepEqual([at({ zip: "75201" }), at({ city: "Dallas" }), at({ state: "Ontario" }), at({})].map(c => resolveOutreachLocation([c], "US").stateCode), [null, null, null, null]);
assert.equal(resolveOutreachLocation([], "US").stateCode, null);
assert.equal(resolveOutreachLocation([at({ state: "CA" })], "Canada").stateCode, null);
assert.equal(resolveOutreachLocation([at({ state: "CA" })], " united states ").stateCode, "CA");

// Addresses printed on a page: the state and ZIP must agree, and template placeholders do not count.
const printed = (html: string) => [...statesPrintedOnPage(html)].sort();
assert.deepEqual(printed("<p>1 Main St, Denver, CO 80202</p>"), ["CO"]);
assert.deepEqual(printed("1 Main St<br/>Denver,&nbsp;Colorado&#160;80202-1234"), ["CO"]);
assert.deepEqual(printed("<span>Charleston</span>, <span>West Virginia</span> <span>25301</span>"), ["WV"]);
assert.deepEqual(printed("Reno, NV 89501 | Boise, ID 83702"), ["ID", "NV"]);
assert.deepEqual(printed("Denver, CO 10001"), [], "the ZIP is in another state");
assert.deepEqual(printed("<script>var a='Denver, CO 80202'</script><style>/* Reno, NV 89501 */</style><!-- Boise, ID 83702 -->"), []);
assert.deepEqual(printed("we sold it in 46204 units or 97204 parts"), [], "ordinary words are not states");
assert.deepEqual(printed("500 Terry Francine St, San Francisco, CA 94158"), [], "website builder placeholder");
assert.deepEqual(printed("123 Demo Street, New York, NY 12345"), [], "website builder placeholder");
assert.deepEqual(printed("Call (305) 555-0100 in Texas"), []);

console.log("PASS: outreach location rules");
