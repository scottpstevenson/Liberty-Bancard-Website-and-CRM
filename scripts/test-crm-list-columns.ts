/** Real routes, sessions and database: column sorts and filters on Contacts, Leads and Companies cover every page, refuse unknown
 * values, and never show a rep a record or a next step that belongs to someone else. */
import assert from "node:assert/strict";
import { stage3BHttpFixture } from "./fixtures/stage3-b-http";
import { applyCertificationProviderDenyBoundary } from "./certification-provider-deny";
import { companySortFields, contactSortFields, lastContactChoices, leadSortFields, nextStepChoices } from "../shared/crm-list-filters";
applyCertificationProviderDenyBoundary({ fatal: true });
const h = await stage3BHttpFixture(async app => {
  (await import("../server/routes/contacts")).registerContactsRoutes(app);
  (await import("../server/routes/routes-revenue")).registerRevenueRoutes(app);
  (await import("../server/routes/records-workspace")).registerRecordsWorkspaceRoutes(app);
}, undefined, { backgroundProfile: "off" });
const q = async (s: string, p: unknown[] = []) => (await h.pool.query(s, p)).rows;
const day = 86_400_000, at = (days: number) => new Date(Date.now() + days * day);
try {
  const people: Record<string, number> = {}, companies: Record<string, number> = {};
  const owners = { agent: h.email("agent"), other: h.email("other"), none: null } as const;
  // Name, owner, status, last contacted (days ago), deal [stage, owner, follow-up in days], task [owner, due in days], company steward.
  type Seed = [string, keyof typeof owners, string, number | null, [string, keyof typeof owners, number | null] | null, [keyof typeof owners, number] | null, keyof typeof owners];
  const seed: Seed[] = [
    ["Avery", "agent", "New", 2, ["New Lead", "agent", -3], null, "agent"],
    ["Blake", "agent", "Contacted", 45, ["Proposal Sent", "agent", null], ["agent", 3], "agent"],
    ["Casey", "agent", "New", null, ["Statement Received", "other", -9], null, "agent"],
    ["Drew", "other", "Qualified", 120, ["Call Booked", "other", 5], null, "other"],
    ["Ellis", "none", "New", 10, null, null, "none"],
    ["Flynn", "other", "Contacted", null, ["Verbal Commit", "other", null], ["other", -1], "other"],
  ];
  for (const [name, owner, status, touched, deal, task, steward] of seed) {
    const [person] = await q("INSERT INTO contacts(first_name,last_name,email,phone,company_name,assigned_to,status,last_contacted_at,record_class) VALUES($1,'Column',$2,$3,$4,$5,$6,$7,'production') RETURNING id",
      [name, `${name.toLowerCase()}@example.test`, `+1555555${1000 + seed.findIndex(row => row[0] === name)}`, `${name} Shop`, owners[owner], status, touched === null ? null : at(-touched)]);
    people[name] = person.id;
    const [company] = await q("INSERT INTO companies(legal_name,steward_user_id,record_class) VALUES($1,$2,'production') RETURNING id", [`${name} Shop`, steward === "none" ? null : h.userId(steward)]);
    companies[name] = company.id;
    await q("INSERT INTO contact_companies(contact_id,company_id,is_primary) VALUES($1,$2,true)", [person.id, company.id]);
    if (deal) await q("INSERT INTO deals(contact_id,company_id,name,stage,owner,pipeline,next_follow_up,record_class) VALUES($1,$2,$3,$4,$5,'sales',$6,'production')", [person.id, company.id, `${name} deal`, deal[0], owners[deal[1]], deal[2] === null ? null : at(deal[2])]);
    if (task) await q("INSERT INTO tasks(title,contact_id,assigned_to,status,due_date) VALUES($1,$2,$3,'pending',$4)", [`${name} task`, person.id, owners[task[0]], at(task[1])]);
  }
  const nameOf = (ids: Record<string, number>, id: number) => Object.keys(ids).find(key => ids[key] === id) ?? `#${id}`;
  /** Every page of a list, two rows at a time where the route allows it, so an order that only sorts one page fails. */
  const lists = {
    contacts: async (role: string, query = "") => {
      const names: string[] = [];
      for (let offset = 0; ; offset += 2) {
        const page = await h.request(role, "GET", `/api/contacts?recordClass=production&limit=2&offset=${offset}${query && `&${query}`}`);
        assert.equal(page.status, 200, JSON.stringify(page.body)); names.push(...page.body.data.map((row: any) => nameOf(people, row.id)));
        if (page.body.data.length < 2) {
          const facets = await h.request(role, "GET", `/api/contacts/facets?recordClass=production${query && `&${query}`}`);
          assert.equal(facets.status, 200, JSON.stringify(facets.body)); assert.equal(facets.body.total, names.length, `contacts ${query}: the count is the list`); return names;
        }
      }
    },
    leads: async (role: string, query = "") => {
      const names: string[] = [];
      for (let offset = 0; ; offset += 2) {
        const page = await h.request(role, "GET", `/api/revenue/leads?limit=2&offset=${offset}${query && `&${query}`}`);
        assert.equal(page.status, 200, JSON.stringify(page.body)); names.push(...page.body.data.map((row: any) => nameOf(people, row.id)));
        if (page.body.data.length < 2) { assert.equal(page.body.total, names.length, `leads ${query}: the count is the list`); return names; }
      }
    },
    companies: async (role: string, query = "") => {
      const page = await h.request(role, "GET", `/api/records/companies${query && `?${query}`}`);
      assert.equal(page.status, 200, JSON.stringify(page.body)); assert.equal(page.body.total, page.body.items.length, `companies ${query}: the count is the list`);
      return page.body.items.map((row: any) => nameOf(companies, row.id)) as string[];
    },
  };
  const same = async (list: keyof typeof lists, role: string, query: string, expected: string[], ordered = false) => {
    const got = await lists[list](role, query);
    assert.deepEqual(ordered ? got : [...got].sort(), ordered ? expected : [...expected].sort(), `${list} as ${role}: ${query || "all"}`);
  };
  const all = seed.map(row => row[0]);

  // Who sees which records at all, before any column control is used.
  for (const role of ["admin", "manager"]) { await same("contacts", role, "", all); await same("leads", role, "", all.filter(name => name !== "Ellis")); await same("companies", role, "", all); }
  const mine = { contacts: await lists.contacts("agent"), leads: await lists.leads("agent"), companies: await lists.companies("agent") };
  assert.deepEqual([...mine.contacts].sort(), ["Avery", "Blake", "Casey"]);
  for (const names of Object.values(mine)) assert.ok(names.length > 0 && !names.some(name => ["Drew", "Ellis", "Flynn"].includes(name)), names.join());
  for (const role of ["merchant", "affiliate", "partner"]) for (const path of ["/api/contacts?sort=name.asc", "/api/revenue/leads?sort=name.asc", "/api/records/companies?sort=name.asc"])
    assert.ok([401, 403].includes((await h.request(role, "GET", path)).status), `${role} ${path}`);
  console.log("PASS managers and admins see every record, a rep sees only their own, and portal accounts see none");

  // A sort reorders the same records for each role. It adds none, drops none, and holds across pages.
  const fields = { contacts: contactSortFields, leads: leadSortFields, companies: companySortFields };
  for (const list of Object.keys(lists) as (keyof typeof lists)[]) for (const role of ["admin", "agent"]) {
    const base = await lists[list](role);
    for (const field of fields[list]) for (const direction of ["asc", "desc"]) await same(list, role, `sort=${field}.${direction}`, base);
  }
  await same("contacts", "admin", "sort=name.asc", all, true); await same("contacts", "admin", "sort=name.desc", [...all].reverse(), true);
  await same("companies", "admin", "sort=name.desc", [...all].reverse(), true);
  assert.deepEqual((await lists.contacts("admin", "sort=lastContacted.desc")).slice(0, 4), ["Avery", "Ellis", "Blake", "Drew"], "Contacts with no date come last");
  assert.deepEqual((await lists.contacts("admin", "sort=lastContacted.asc")).slice(0, 4), ["Drew", "Blake", "Ellis", "Avery"], "and stay last the other way round");
  assert.deepEqual((await lists.contacts("admin", "sort=nextStep.asc")).slice(0, 5), ["Casey", "Avery", "Flynn", "Blake", "Drew"]);
  await same("leads", "admin", "sort=stage.asc", ["Avery", "Casey", "Drew", "Blake", "Flynn"], true);
  console.log("PASS every column sorts the whole list in both directions, with blanks last and stages in pipeline order");

  const agentId = encodeURIComponent(h.userId("agent"));
  await same("contacts", "admin", `owner=${agentId}`, ["Avery", "Blake", "Casey"]); await same("contacts", "admin", "owner=none", ["Ellis"]);
  await same("contacts", "admin", "owner=nobody-here", []);
  await same("contacts", "admin", "nextStep=overdue", ["Avery", "Casey", "Flynn"]); await same("contacts", "admin", "nextStep=week", ["Blake", "Drew"]);
  await same("contacts", "admin", "nextStep=none", ["Ellis"]); await same("contacts", "admin", "nextStep=any", all.filter(name => name !== "Ellis"));
  await same("contacts", "admin", "lastContact=d7", ["Avery"]); await same("contacts", "admin", "lastContact=d30", ["Avery", "Ellis"]); await same("contacts", "admin", "lastContact=never", ["Casey", "Flynn"]);
  await same("contacts", "admin", "lastContact=not30", ["Blake", "Casey", "Drew", "Flynn"]); await same("contacts", "admin", "lastContact=not90", ["Casey", "Drew", "Flynn"]);
  await same("contacts", "admin", `owner=${agentId}&status=New&nextStep=overdue&sort=name.desc`, ["Casey", "Avery"], true);
  // A lead shows its deal's owner, so the filter reads that owner too.
  await same("leads", "admin", `owner=${agentId}`, ["Avery", "Blake"]); await same("leads", "admin", `stage=${encodeURIComponent("Verbal Commit")}`, ["Flynn"]);
  await same("leads", "admin", "nextStep=week&sort=name.desc", ["Drew", "Blake"], true); await same("leads", "admin", "lastContact=never", ["Casey", "Flynn"]);
  await same("companies", "admin", `owner=${agentId}`, ["Avery", "Blake", "Casey"]); await same("companies", "admin", "owner=none", ["Ellis"]);
  await same("companies", "admin", "stage=none", ["Ellis"]); await same("companies", "admin", `stage=${encodeURIComponent("Call Booked")}`, ["Drew"]);
  await same("companies", "admin", "nextStep=overdue", ["Flynn"]); await same("companies", "admin", "nextStep=week", ["Blake"]); await same("companies", "admin", "lastContact=never", all);
  console.log("PASS each filter returns exactly the matching records, alone and combined, and the count agrees");

  // A rep's filters narrow the rep's own list. Another person's deal date never shows, sorts or filters.
  for (const list of Object.keys(lists) as (keyof typeof lists)[]) {
    const other = encodeURIComponent(h.userId("other"));
    for (const query of [`owner=${other}`, "owner=none", ...Object.keys(nextStepChoices).map(key => `nextStep=${key}`), ...Object.keys(lastContactChoices).map(key => `lastContact=${key}`)])
      for (const name of await lists[list]("agent", query)) assert.ok(mine[list].includes(name), `${list}: ${query} showed a rep ${name}`);
  }
  await same("contacts", "agent", "nextStep=overdue", ["Avery"]); await same("contacts", "agent", "nextStep=none", ["Casey"]);
  const casey = (await h.request("agent", "GET", "/api/contacts?recordClass=production&limit=50&sort=nextStep.asc")).body.data;
  assert.equal(casey[casey.length - 1].id, people.Casey, "The hidden deal does not move the contact up the rep's list");
  console.log("PASS a rep's sorts and filters stay inside their own records, and another owner's next step stays hidden");

  for (const [path, bad] of [["/api/contacts", ["nextStep=soon", "lastContact=ever", "owner="]], ["/api/revenue/leads", ["nextStep=soon", "lastContact=ever", "stage=Closed%20Won", "sort=password.asc", "sort=name.sideways"]],
    ["/api/records/companies", ["nextStep=soon", "lastContact=ever", "stage=Anything", "sort=steward_user_id.asc", "sort=name.asc%3Bselect", "offset=-1"]]] as const)
    for (const query of bad) assert.equal((await h.request("admin", "GET", `${path}?${query}`)).status, 400, `${path}?${query}`);
  await same("contacts", "admin", `owner=${encodeURIComponent("' OR 1=1 --")}`, []);
  console.log("PASS an unknown column, direction or filter value is refused, and a quote in a value matches nothing");
} finally {
  await h.close();
}
