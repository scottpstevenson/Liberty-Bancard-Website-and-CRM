/**
 * Published website email policy, page extraction and structured data (pure: no database, no network).
 * All businesses, people and addresses are made up.
 */
import assert from "node:assert/strict";
import {
  classifyPublishedEmail, extractPublishedEmails, isBusinessInboxLocal, labelStoredEmail,
  selectPublishedEmails, cleanSourceUrl,
} from "../server/services/sdr/published-email-policy";
import { extractJsonLdEmails } from "../server/services/sdr/jsonld-enrichment";
import { extractCandidatesFromPage, isRoleInboxEmail, selectContactDiscoveryEmail } from "../server/services/sdr/contactpage-enrichment";

let checks = 0;
const check = (value: unknown, message: string) => { assert(value, message); checks++; };
const site = "acmedental.test";
const page = `https://${site}/contact`;
const kind = (email: string, host = site, context = "") => {
  const r = classifyPublishedEmail(email, host, context);
  return r.ok ? r.kind : `rejected:${r.reason}`;
};

// 1. Business inboxes on the business's own site are kept and labelled.
for (const local of ["info", "sales", "office", "contact", "hello", "support", "admin", "billing", "frontdesk", "front.desk",
  "appointments", "customerservice", "customer-service", "info.miami", "sales2", "service", "reservations", "team", "hi"]) {
  check(kind(`${local}@${site}`) === "business_inbox", `${local}@ is a business inbox, got ${kind(`${local}@${site}`)}`);
}
check(kind(`info@mail.${site}`) === "business_inbox", "Own subdomain counts as the business's domain");
check(kind(`acmedental@${site}`) === "business_inbox", "An address named after the site is a business inbox");
check(kind(`info@${site}`, `www.${site}`) === "business_inbox", "www on the site makes no difference");

// 2. Named people and Gmail-type addresses are accepted, each with its own label.
for (const local of ["jane.doe", "jdoe", "maria", "officer.lee", "informal", "salesman.bob"]) {
  check(kind(`${local}@${site}`) === "named_person", `${local}@ is a named person, got ${kind(`${local}@${site}`)}`);
}
for (const d of ["gmail.com", "yahoo.com", "outlook.com", "icloud.com", "comcast.net"]) {
  check(kind(`acmesmiles@${d}`) === "provider_mailbox", `${d} is a provider mailbox`);
}
check(kind("info.fixture.not.real.0001@gmail.com") === "provider_mailbox", "A role word at a mailbox provider is still a provider mailbox");

// 2b. Junk, placeholders, designers, platforms and unrelated domains stay out.
const rejected: Array<[string, string]> = [
  [`noreply@${site}`, "junk_address"], [`no-reply@${site}`, "junk_address"], [`postmaster@${site}`, "junk_address"],
  [`webmaster@${site}`, "junk_address"], [`abuse@${site}`, "junk_address"], [`privacy@${site}`, "junk_address"],
  [`0123456789abcdef0123456789abcdef@${site}`, "junk_address"], [`no-email-12@${site}`, "junk_address"],
  ["logo@2x.png", "not_an_address"], [`a..b@${site}`, "not_an_address"], [`jane@${site}.`, "not_an_address"],
  ["you@example.com", "placeholder"], [`yourname@${site}`, "placeholder"], ["name@gmail.com", "placeholder"],
  ["johndoe@gmail.com", "placeholder"], ["user@yourdomain.com", "placeholder"],
  ["abc@sentry.io", "platform"], ["x@sentry-next.wixpress.com", "platform"], ["support@wix.com", "platform"],
  ["help@squarespace.com", "platform"], ["info@facebook.com", "platform"],
  ["hello@pixelagency.test", "unrelated_domain"], [`info@not${site}`, "unrelated_domain"], [`info@${site}.evil.test`, "unrelated_domain"],
];
for (const [email, reason] of rejected) check(kind(email) === `rejected:${reason}`, `${email} → ${reason}, got ${kind(email)}`);
check(kind("fixture.pixel.not.real.0003@gmail.com", site, "Website designed by Pixel Bob") === "rejected:web_designer", "Designer credit rejects a provider mailbox");
check(kind("fixture.acme.not.real.0001@gmail.com", site, "Powered by great people. Email us") === "provider_mailbox", "A finished sentence is not a designer credit");
check(kind("fixture.acme.not.real.0001@gmail.com", site, "Contact Acme Dental") === "provider_mailbox", "Ordinary context is accepted");

// Hosted-platform sites: only the business's own exact host is its domain.
check(kind("support@wixsite.com", "acme.wixsite.com") === "rejected:platform", "The platform's own address never belongs to the tenant");
check(kind("info@other.wixsite.com", "acme.wixsite.com") !== "business_inbox", "Another tenant's address is rejected");
check(kind("fixture.acme.not.real.0001@gmail.com", "acme.wixsite.com") === "provider_mailbox", "A tenant can still publish a provider mailbox");

// Labels for evidence stored without page context.
check(labelStoredEmail(`info@${site}`) === "business_inbox" && labelStoredEmail(`jane.doe@${site}`) === "named_person"
  && labelStoredEmail("fixture.acme.not.real.0001@gmail.com") === "provider_mailbox", "Stored evidence gets a label from the address alone");
check(isBusinessInboxLocal("office") && !isBusinessInboxLocal("jane"), "Inbox words");
check(isRoleInboxEmail(`office@${site}`) && !isRoleInboxEmail(`jane@${site}`), "Shared role check uses the same words");

// 3. Page extraction.
const html = `<!-- old@${site} --><script>var a="tracker@${site}"</script><style>.x{background:url(bg@2x.png)}</style>
  <p>Call us</p><a href="mailto:Info@${site}?subject=Hi">Email</a>
  <a href='mailto:%20jane.doe@${site},billing@${site}'>Jane</a> <a href=mailto:unquoted@${site}>u</a>
  <span>office&#64;${site}</span><b>sales@${site}</b>Call
  <footer>Website designed by <a href="https://pixel.test">Pixel</a> <a href="mailto:fixture.pixel.not.real.0004@gmail.com">fixture.pixel.not.real.0004@gmail.com</a></footer>`;
const raw = extractPublishedEmails(html, page);
const got = new Map(raw.map(r => [r.email, r]));
check(got.get(`info@${site}`)?.evidenceKind === "mailto" && got.get(`info@${site}`)?.sourceUrl === page, "mailto is read, lowercased, without its query, and keeps its page");
check(got.has(`jane.doe@${site}`) && got.has(`billing@${site}`) && got.has(`unquoted@${site}`), "Encoded, multiple and unquoted mailto links are read");
check(got.get(`office@${site}`)?.evidenceKind === "visible_text" && got.has(`sales@${site}`), "Visible text, including HTML entities, is read");
check(!got.has(`old@${site}`) && !got.has(`tracker@${site}`) && ![...got.keys()].some(e => e.includes("2x")), "Comments, scripts and styles are not published text");
const chosen = selectPublishedEmails(raw, site, 10);
check(!chosen.some(c => c.email === "fixture.pixel.not.real.0004@gmail.com"), "A web designer's credit in the footer is not staged");
check(chosen[0].kind === "business_inbox" && chosen.some(c => c.email === `jane.doe@${site}` && c.kind === "named_person"), "Business inboxes rank first; people follow");
check(selectPublishedEmails(raw, site, 2).length === 2, "The cap holds");
check(extractPublishedEmails(`Email info [at] ${site}`, page).length === 0
  && extractPublishedEmails(`<a class="__cf_email__" data-cfemail="543d">[email&#160;protected]</a>`, page).length === 0,
  "Addresses a site deliberately hides from collection are left alone");
check(extractPublishedEmails(`<p>${"a".repeat(200000)}</p>`, page).length === 0, "Long text without addresses finishes");
check(cleanSourceUrl(`https://${site}/contact?x=1#top`) === `https://${site}/contact?x=1`
  && cleanSourceUrl(`https://${site}/c?e=info%40${site}`) === `https://${site}/c`, "Source pages never carry an address in the link");

// 4. Structured data: any business type, nested graphs and contact points; people and authors are not businesses.
const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
const e = (o: unknown) => extractJsonLdEmails(ld(o), page).map(x => x.email);
check(e({ "@type": "NailSalon", email: `mailto:Hello@${site}` })[0] === `hello@${site}`, "Any business type; mailto prefix removed");
check(e({ "@graph": [{ "@type": "WebSite" }, { "@type": ["Organization", "Dentist"], email: `info@${site}` }] })[0] === `info@${site}`, "@graph is read");
check(e({ "@type": "Organization", contactPoint: [{ "@type": "ContactPoint", email: `sales@${site}` }] })[0] === `sales@${site}`, "Contact points are read");
check(e({ "@type": "Organization", email: [`a@${site}`, `b@${site}`] }).length === 2, "Several addresses are read");
check(e({ "@type": "Article", author: { "@type": "Person", email: `writer@${site}` }, publisher: { "@type": "Organization", email: `info@${site}` } })
  .join() === `info@${site}`, "Article authors are skipped; the publishing business is read");
check(extractJsonLdEmails(`<script type="application/ld+json">{bad</script>${ld({ "@type": "Store", email: `info@${site}` })}`, page).length === 1, "Broken structured data is skipped");
let survived = false;
try { extractJsonLdEmails(`<script type="application/ld+json">${"[".repeat(3000)}${"]".repeat(3000)}</script>`, page); survived = true; } catch { /* reported below */ }
check(survived, "Deep nesting is bounded");

// 5. Contact-level discovery keeps its own ranking but uses the same platform rule.
const c = extractCandidatesFromPage(`<a href="mailto:support@wixsite.com">x</a>`, "https://acme.wixsite.com/");
check(selectContactDiscoveryEmail(c, "acme.wixsite.com").email === null, "Contact discovery never picks the platform's own address");
check(selectContactDiscoveryEmail(extractCandidatesFromPage(`<a href="mailto:info@${site}">x</a>`, page), site).email === `info@${site}`, "Contact discovery still picks the business inbox");

console.log(`Published email policy: ${checks} checks passed`);
