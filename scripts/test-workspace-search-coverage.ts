/**
 * Search finds requests, deals by the people behind them and phones in any format, puts exact matches first, lists more
 * than five of one type, and never widens what a role can open. Real routes and SQL over a disposable database.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { routeApp } from "./fixtures/route-app";
import { phoneDigits } from "../server/services/search-match";

let checks = 0;
const eq = (actual: unknown, expected: unknown, what: string) => { assert.deepEqual(actual, expected, what); checks++; };
const ok = (value: unknown, what: string) => { assert.ok(value, what); checks++; };

for (const typed of ["(305) 555-0142", "305.555.0142", "+1 305 555 0142", "1-305-555-0142", "3055550142"]) eq(phoneDigits(typed), "3055550142", `${typed} is read as one number`);
for (const typed of ["Bakery 305", "0142", "12 Harbor Lane"]) eq(phoneDigits(typed), null, `${typed} is not a phone number`);

const h = await routeApp(async (app) => (await import("../server/routes/search")).registerSearchRoutes(app));
const one = async (text: string, values: unknown[] = []) => (await h.pool.query(text, values)).rows[0];
const tag = `Zq${randomUUID().slice(0, 6)}`;
type Row = { type: string; id: number | string; title: string; subtitle: string; href: string };
const search = async (role: Parameters<typeof h.request>[0], q: string, type?: string) => {
  const r = await h.request(role, "GET", `/api/search?q=${encodeURIComponent(q)}${type ? `&type=${encodeURIComponent(type)}` : ""}`);
  eq(r.status, 200, r.text);
  return r.body as { results: Row[]; more: string[] };
};
const ids = (found: { results: Row[] }, type: string) => found.results.filter((row) => row.type === type).map((row) => row.id);
const request = async (attribution: object, email: string, sourceClass = "sales_inquiry") => {
  const key = randomUUID();
  return (await one(`INSERT INTO inbound_requests(idempotency_key,occurrence_key,request_fingerprint,source_category,source_type,source_class,caller_scope,actor_type,source_received_at,attribution_refs,manifest_version,manifest_hash,lifecycle_state,submitted_email)
    VALUES($1,$1,$5,'website','general_inquiry',$2,'public','anonymous',now(),$3,'1',$5,'accepted',$4) RETURNING id`, [key, sourceClass, attribution, email, key.replaceAll("-", "").repeat(2)])).id as string;
};
try {
  // Owner emails are stored in whatever case somebody typed.
  const mine = await one("INSERT INTO contacts(first_name,last_name,company_name,phone,record_class,assigned_to) VALUES('Marisol',$1,$2,'(305) 555-0142','production',$3) RETURNING id", [tag, `${tag} Bakery`, h.email("agent").toUpperCase()]);
  const theirs = await one("INSERT INTO contacts(first_name,last_name,company_name,phone,record_class,assigned_to) VALUES('Marisol',$1,$2,'+13055550142','production',$3) RETURNING id", [tag, `${tag} Bakery Two`, h.email("other")]);
  const company = await one("INSERT INTO companies(legal_name,dba,record_class) VALUES($1,$2,'production') RETURNING id", [`${tag} Holdings LLC`, `${tag} Cafe`]);
  const deal = await one("INSERT INTO deals(contact_id,company_id,owner,pipeline,stage,record_class) VALUES($1,$2,$3,'sales','New Lead','production') RETURNING id", [mine.id, company.id, h.email("agent").toUpperCase()]);
  const otherDeal = await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id", [theirs.id, h.email("other")]);
  // The agent owns this deal but not its contact.
  const crossDeal = await one("INSERT INTO deals(contact_id,owner,pipeline,stage,record_class) VALUES($1,$2,'sales','New Lead','production') RETURNING id", [theirs.id, h.email("agent")]);

  eq(ids(await search("agent", `Marisol ${tag}`), "contact"), [mine.id], "An agent finds their own contact whatever the letter case of the stored owner");
  eq(ids(await search("agent", `${tag} Bakery`), "deal"), [deal.id], "A deal is found by its contact's business, and only when the person may open that contact");
  eq(ids(await search("agent", `${tag} marisol`), "deal"), [deal.id], "A deal is found by its contact's name in any word order");
  eq(ids(await search("agent", `${tag} Holdings`), "deal"), [deal.id], "A deal is found by its company's legal name");
  eq(ids(await search("manager", `Marisol ${tag}`), "deal").sort(), [deal.id, otherDeal.id, crossDeal.id].sort(), "A manager finds every production deal");
  ok((await search("agent", `${tag} Holdings`)).results.find((row) => row.type === "deal")?.title === `${tag} Holdings LLC`, "An unnamed deal is titled by its business");
  for (const typed of ["305-555-0142", "+1 (305) 555 0142", "3055550142"]) {
    eq(ids(await search("agent", typed), "contact"), [mine.id], `${typed} finds the agent's contact only`);
    const all = ids(await search("manager", typed), "contact");
    ok(all.includes(mine.id) && all.includes(theirs.id), `${typed} finds both stored formats for a manager`);
  }

  // Exact first, then "See all".
  const exact = await one("INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES('Exact',$1,'3055550100','production',$2) RETURNING id", [`${tag}m`, h.email("agent")]);
  for (let n = 0; n < 7; n++) await one("INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES($1,$2,'3055550101','production',$3) RETURNING id", [`Not Exact`, `${tag}more${n}`, h.email("agent")]);
  await one("INSERT INTO contacts(first_name,last_name,phone,record_class,assigned_to) VALUES('Exact',$1,'3055550102','production',$2) RETURNING id", [`${tag}m hidden`, h.email("other")]);
  const quick = await search("agent", `exact ${tag}m`);
  eq(ids(quick, "contact").length, 5, "The search box shows five of a type");
  eq(ids(quick, "contact")[0], exact.id, "The exact name comes first although newer partial matches exist");
  ok(quick.more.includes("contact"), "The search box says there are more");
  const all = await search("agent", `exact ${tag}m`, "contact");
  eq(ids(all, "contact").length, 8, "See all lists every match the agent may open");
  eq(all.results.every((row) => row.type === "contact") && all.more.length === 0, true, "See all lists one type and says when that is everything");
  eq(ids(await search("manager", `exact ${tag}m`, "contact"), "contact").length, 9, "A manager's See all includes other owners");

  // Requests.
  const form = await request({ businessName: `${tag} Market`, submittedName: `Dana ${tag}` }, `dana.${tag}@merchant.example`);
  const privacy = await request({ submittedName: `Private ${tag}` }, `private.${tag}@merchant.example`, "privacy_request");
  const trashed = await request({ businessName: `${tag} Trash` }, `trash.${tag}@merchant.example`);
  await one(`INSERT INTO crm_intake_accountability(source_kind,source_id,next_action,owner_id,escalation_owner_id,updated_by,trashed_by,response_due_at,closed_at,trashed_at)
    VALUES('forms',$1,'Closed',$2::varchar,$2::varchar,$2::varchar,$2::varchar,now(),now(),now()) RETURNING source_id`, [trashed, h.userId("admin")]);
  const partner = await one("INSERT INTO partners(company_name,contact_name,email,password_hash) VALUES($1,$2,$3,'x') RETURNING id", [`${tag} Partners`, `Pat ${tag}`, `pat.${tag}@partner.example`]);
  const referral = await one("INSERT INTO referrals(partner_id,referred_name,referred_company,referred_phone) VALUES($1,$2,$3,'305 555 0177') RETURNING id", [partner.id, `Robin ${tag}`, `${tag} Diner`]);
  const reference = form.replaceAll("-", "").slice(0, 8);
  for (const typed of [`${tag} Market`, `dana ${tag}`, `dana.${tag}@merchant.example`, reference, `#${reference.toUpperCase()}`]) {
    for (const role of ["admin", "manager"] as const) ok(ids(await search(role, typed), "request").includes(`forms:${form}`), `${role} finds the request by ${typed}`);
    eq(ids(await search("agent", typed), "request"), [], "Agents cannot open requests, so search never shows one");
  }
  const found = (await search("manager", reference)).results;
  eq(found[0].type, "request", "An exact reference comes before other types");
  const link = new URL(found[0].href, "http://localhost");
  eq([link.pathname, link.searchParams.get("reviewKind"), link.searchParams.get("reviewId")], ["/dashboard/intake", "forms", form], "The result opens that request");
  eq(ids(await search("manager", "3055550177"), "request"), [`referrals:${referral.id}`], "A referral is found by the referred business phone");
  eq(ids(await search("manager", `Private ${tag}`), "request"), [], "A manager never sees a privacy request");
  eq(ids(await search("admin", `Private ${tag}`), "request"), [`forms:${privacy}`], "An admin does");
  eq(ids(await search("admin", `${tag} Trash`), "request"), [], "A trashed request is not found");

  // Access rules, per role and per type.
  for (const type of ["request", "ticket", "prospect", "location", "mid"]) eq((await search("agent", tag, type)).results, [], `See all of ${type} stays empty for an agent`);
  for (const role of ["merchant", "partner"] as const) for (const type of ["", "&type=request"]) eq((await h.request(role, "GET", `/api/search?q=${tag}${type}`)).status, 403, `${role} has no CRM search`);
  eq((await h.request(null, "GET", `/api/search?q=${tag}`)).status, 401, "Signed-out search is refused");
  eq((await h.request("admin", "GET", `/api/search?q=${tag}&type=user`)).status, 400, "An unknown type is refused");

  // Advanced search: the owner filter ignores letter case, and accepts a name.
  await h.pool.query("UPDATE users SET first_name='Avery',last_name=$2 WHERE id=$1", [h.userId("agent"), `Owner${tag}`]);
  for (const typed of [h.email("agent"), h.email("agent").toUpperCase(), `avery owner${tag}`]) {
    const r = await h.request("manager", "GET", `/api/search/advanced?entityType=contact&q=Marisol&assignedTo=${encodeURIComponent(typed)}`);
    eq(r.body.contacts.map((row: Row) => row.id), [mine.id], `The owner filter accepts ${typed}`);
  }
  const forced = await h.request("agent", "GET", `/api/search/advanced?entityType=contact&q=Marisol&assignedTo=${encodeURIComponent(h.email("other"))}`);
  eq(forced.body.contacts.map((row: Row) => row.id), [mine.id], "An agent cannot use the owner filter to see someone else's contacts");
  console.log(`PASS ${checks} search coverage, ranking and access checks`);
} finally { await h.close(); }
