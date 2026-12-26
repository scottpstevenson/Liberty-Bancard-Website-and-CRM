type Team = "admin" | "manager" | "agent";
type Access = "staff" | "all" | Team;
type Destination = [string, string, Access?];
type Area = [string, string, Destination[]];

// The one complete menu: areas, then pages. Nothing sits deeper than that. A page's name here is also its heading and its
// breadcrumb. Pages that left the menu are listed in `insidePages` below, with the entry that now leads to them.
// Keep entry-point permissions narrower than or equal to the route wrapper.
// Object and command authorization remains on the server.
const areas: Area[] = [
  ["Today","Home", [["Home","","staff"],["My day","my-day","agent"],["Notifications","notifications","all"]]],
  ["Today","Work", [["Tasks","tasks-appointments?tab=tasks&taskState=open&taskOwner=mine","all"],["Calendar","tasks-appointments?tab=calendar","all"],["Shared with me","shared","all"],["Submissions","intake"]]],
  ["Today","Inbox", [["Inbox","comms-hub","all"],["Unread SMS","comms-hub?channel=sms&filter=unread"],["Email","comms-hub?channel=email","all"],["Sales inbox","comms-hub?view=sales","admin"],["Sent emails","comms-hub?view=sent"]]],
  ["Relationships","Records", [["Contacts","contacts-leads?tab=people","all"],["Companies","contacts-leads?tab=companies","all"],["Directory","contacts-leads?tab=directory","admin"]]],
  ["Relationships","Sales", [["Pipeline","pipeline","all"],["Leads","contacts-leads?tab=leads"],["My leads","my-leads","agent"],["Statement Analysis","statement-review","all"],["Proposals","co-branded-proposals"],["Log a call","call-outcome","all"],
    ["Ready for outreach","outreach-queue","all"],["Prospecting","lead-ops?tab=businesses"],["Source prospects","lead-ops?tab=prospects"],["Imports","lead-ops?tab=imports"],["Lead intelligence","lead-ops?tab=intelligence"],["Data quality","lead-ops?tab=quality"],["Enrichment","canonical-enrichment"],["Lead database","lead-ops?tab=staging&stagingTab=master-leads","admin"],["Sales assistant","sdr-hub"]]],
  ["Relationships","Marketing", [["Campaigns","outbound-center?tab=campaigns"],["Sequences","outbound-center?tab=sequences"],["Content","content-hub"],["Sending","deliverability-hub"]]],
  ["Relationships","Partners", [["Partners","referral-program","all"],["Recruitment","partner-recruitment"],["Widgets","widget-generator"]]],
  ["Merchant lifecycle","Merchants", [["Accounts","portfolio","all"],["My merchants","my-merchants","agent"],["Applications","merchant-applications"],["Underwriting","underwriting"],["Boarding & Activation","boarding","all"],["Onboarding","onboarding"],["Document vault","document-vault"]]],
  ["Merchant lifecycle","Service", [["Support Hub","support-hub"],["Merchant risk","merchant-risk"],["Merchant success","merchant-success"]]],
  ["Merchant lifecycle","Finance", [["Revenue","finance?financialTab=revenue"],["Forecast","finance?financialTab=forecasting"],["Terminal payback","finance?financialTab=terminal-roi"],["My earnings","my-earnings","agent"]]],
  ["Insights & tools","Reports", [["This week","executive"],["Sales","reporting?tab=overview"],["Marketing","reporting?tab=growth"],["Operations","reporting?tab=operations"],["Team","leaderboard","all"]]],
  ["Insights & tools","Resources", [["Knowledge base","knowledge-base","all"],["Training","training","all"],["Playbooks","playbooks","all"],["Collateral","collateral","all"],["AI knowledge","knowledge-admin"],["Card BIN lookup","bin-lookup","all"]]],
  ["Insights & tools","Settings", [["People","admin-hub?tab=users","admin"],["People","admin-hub?tab=agents","manager"],["Permissions","admin-hub?tab=permissions","admin"],["Security","security","all"],
    ["Integrations","admin-hub?tab=integrations"],["GoHighLevel","ghl-integration"],["Information flow","admin-hub?tab=info-flow","admin"],
    ["Automations","automations"],["AI and chat bot","automation"],
    ["Data health","data-health"],["Record matching","identity-crosswalk","admin"],["Consent history","admin-hub?tab=consent"],["Privacy requests","data-requests","admin"],["Audit log","admin-hub?tab=audit-log","admin"],["PCI self-assessment","admin-hub?tab=pci"],["Trash","trash","all"],
    ["System status","system-health"],["Weekly check","system-audit"],["Work on hold","queue-holds","admin"]]],
];

/**
 * Pages that are no longer menu entries. Their addresses still work. Each one names the area and the menu entry it belongs to,
 * so the menu stays highlighted and the breadcrumb shows where the page really sits.
 * The address may carry one query value; a rule with a query wins over the same address without one. A null entry means the page
 * sits directly in the area.
 */
const insidePages: Array<[address:string,area:string,entry:string|null,name:string]> = [
  ["chat","Home",null,"AI Advisor"],
  ["merchant-opportunities","Sales","Leads","Merchant opportunities"],["review-complete","Sales","Statement Analysis","Record a statement review"],
  ["prospects/import","Sales","Imports","Import prospects"],["lead-gen","Sales","Imports","Clean a lead list"],
  ["outbound-center?tab=release","Marketing","Campaigns","Review and release"],["outbound-center?tab=governance","Marketing","Campaigns","Approvals"],
  ["outbound-center?tab=prospects","Marketing","Campaigns","Re-engagement"],["outbound-center?tab=analytics","Marketing","Campaigns","Results"],
  ["case-study-intake","Marketing","Content","Case study intake"],
  ["outbound-center?tab=command","Marketing","Sending","Counts and signatures"],["blocked-contacts","Marketing","Sending","Blocked contacts"],["outbound-readiness","Marketing","Sending",""],
  ["outbound-preflight","Marketing","Sending",""],["deliverability-settings","Marketing","Sending",""],
  ["partner-orgs","Partners","Partners","Partner organizations"],["partner-referral-pipeline","Partners","Partners",""],["partner-portal","Partners","Partners",""],
  ["onboarding-kickoff","Merchants","Onboarding","New onboarding"],
  ["reporting?tab=movement","Reports","Sales","Opportunity movement"],["reporting?tab=win-loss","Reports","Sales","Win/Loss"],
  ["reporting?tab=outreach-analytics","Reports","Marketing","Outreach"],["sequence-report","Reports","Marketing","Sequence report"],
  ["admin-hub?tab=users","Settings","People",""],["admin-hub?tab=agents","Settings","People",""],["agent-management","Settings","People",""],
  ["settings/integrations","Settings","Integrations",""],["admin-hub?tab=ghl","Settings","GoHighLevel",""],["ghl-conflicts","Settings","GoHighLevel","Contact conflicts"],
  ["admin-hub?tab=automations","Settings","Automations","Background jobs"],["automation-registry","Settings","Automations","Background jobs"],["workflows","Settings","Automations","Workflows"],
  ["stage-rules","Settings","Automations","Stage rules"],["round-robin","Settings","Automations","Lead assignment"],["settings/arbitration","Settings","Automations","Waiting times"],
  ["contact-census","Settings","Data health","Contact check"],
  ["admin-hub?tab=gate-result","Settings","System status","Checks before an update"],["activation","Settings","System status","Go-live controls"],["setup-wizard","Settings","System status","Setup and tests"],
  ["launch-readiness","Settings","System status","Launch readiness"],
];

export function libertyNavigation(role:string) {
  if (!["admin","manager","agent"].includes(role)) return [];
  return areas.map(([group,name,items])=>({
    group,name,items:items.filter(([, , access="staff"])=>access==="all" || access===role || (access==="staff" && role!=="agent"))
      .map(([label,path])=>({label,href:path.startsWith("/")?path:path?"/dashboard/"+path:"/dashboard"}))
  })).filter(area=>area.items.length);
}

export type ActiveDestination={area:string|undefined;label:string;href:string;
  /** Name of a page that sits inside the menu entry rather than being one. */
  inside?:string};
export function activeDestination(role:string,path:string,search:string):ActiveDestination{
  const nav=libertyNavigation(role);
  const parameters=new URLSearchParams(search);
  // The Tasks entry opens on your own open tasks. Changing those filters is still the Tasks page.
  const startingFilters=["taskState","taskOwner"];
  const carries=(query:string|undefined)=>Array.from(new URLSearchParams(query)).every(([k,v])=>startingFilters.includes(k)||parameters.getAll(k).length===1&&parameters.get(k)===v);
  const candidates=nav.flatMap(area=>area.items.map(item=>({area:area.name,...item})))
    .filter(item=>item.href.split("?")[0]===path);
  const exact=candidates.find(item=>item.href.includes("?")&&carries(item.href.split("?")[1]));
  if(exact)return exact;
  const rule=insidePages.filter(([address])=>"/dashboard/"+address.split("?")[0]===path&&carries(address.split("?")[1]))
    .sort((a,b)=>Number(b[0].includes("?"))-Number(a[0].includes("?")))[0];
  if(rule){
    const [,name,entry,inside]=rule,group=nav.find(item=>item.name===name),parent=group?.items.find(item=>item.label===entry);
    // A settings page is only named for someone whose menu leads to it.
    const area=name==="Settings"&&entry&&!parent?undefined:group;
    return {area:area?.name,label:parent?.label??"",href:parent?.href??"",...(area&&inside?{inside}:{})};
  }
  const plain=candidates.find(item=>item.href===path);
  if(plain)return plain;
  // A hub address with a view that is not in the menu belongs to the hub's area, but no menu entry is claimed for it.
  if(candidates[0])return parameters.has("tab")||path==="/dashboard/reporting"?{area:candidates[0].area,label:"",href:""}:candidates[0];
  const area=/^\/dashboard\/(companies|contacts)(\/|$)/.test(path)?"Records":
    /^\/dashboard\/(deals|lead-ops\/business)\//.test(path)?"Sales":undefined;
  return {area,label:"",href:""};
}

/** The area row shows on every page of an area. It is left out where it would crowd the work: the inbox fills the
 * window with its own lists, and a single contact, company or deal has its own sections. Reports and Finance have one
 * row of their own that already lists every page of the area, so a second row would only repeat it. */
const ownRow = new Set(["/dashboard/comms-hub", "/dashboard/finance", "/dashboard/reporting", "/dashboard/executive", "/dashboard/sequence-report", "/dashboard/leaderboard"]);
export function showWorkspaceTabs(path: string) {
  return !ownRow.has(path) && !/^\/dashboard\/(contacts|companies|deals)\//.test(path);
}

export type NavItem = {label:string;href:string};
export type NavSection = {label:string;items:NavItem[]};
/** Settings is one list of pages in five plain groups. */
const settingsLayout: Array<[string,string[]]> = [
  ["People",["People","Permissions","Security"]],
  ["Connections",["Integrations","GoHighLevel","Information flow"]],
  ["Automation",["Automations","AI and chat bot"]],
  ["Data",["Data health","Record matching","Consent history","Privacy requests","Audit log","PCI self-assessment","Trash"]],
  ["System status",["System status","Weekly check","Work on hold"]],
];
/** Release and go-live pages keep their addresses. They join the menu only with the developer tools setting on. */
const releaseTools: NavItem[] = [
  {label:"Checks before an update",href:"/dashboard/admin-hub?tab=gate-result"},
  {label:"System readiness",href:"/dashboard/system-health?tab=readiness"},
  {label:"Go-live controls",href:"/dashboard/activation"},
  {label:"Setup and tests",href:"/dashboard/setup-wizard"},
];
export function areaSections(role:string,areaName:string,developer=false):NavSection[]{
  if(areaName!=="Settings")return [];
  const items=libertyNavigation(role).find(area=>area.name===areaName)?.items??[];
  const sections=settingsLayout.map(([label,names])=>({label,items:names.flatMap(name=>items.filter(item=>item.label===name))}));
  if(developer&&role!=="agent")sections.push({label:"Release tools",items:releaseTools.filter(item=>role==="admin"||!item.href.includes("gate-result"))});
  return sections.filter(section=>section.items.length);
}
/** Tabs that stay visible in a long area. The rest move into the named menus, so one row always fits. */
const tabLayout: Record<string,{primary:string[];menus:Array<[string,string[]?]>}> = {
  Sales:{primary:["Pipeline","Leads","My leads","Statement Analysis","Proposals"],menus:[["Find leads",["Ready for outreach","Prospecting","Source prospects","Imports"]],["More sales tools"]]},
};
export function areaTabs(areaName:string,items:NavItem[]):{primary:NavItem[];menus:NavSection[]}{
  const layout=tabLayout[areaName];
  if(!layout||(items.length<=6&&areaName!=="Sales"))return {primary:items,menus:[]};
  const primary=items.filter(item=>layout.primary.includes(item.label));
  let rest=items.filter(item=>!primary.includes(item));
  const menus=layout.menus.map(([label,names])=>{
    const picked=names?rest.filter(item=>names.includes(item.label)):rest;
    rest=rest.filter(item=>!picked.includes(item));
    return {label,items:picked};
  }).filter(menu=>menu.items.length);
  return {primary,menus};
}

/** Record lists and boards use the full window. Every other page shares one readable width. */
const widePages = new Set(["contacts","contacts-leads","my-leads","pipeline","lead-ops","outreach-queue","master-lead-database","merchant-opportunities",
  "tasks-appointments","shared","intake","comms-hub","support-hub","portfolio","merchant-applications","boarding","underwriting","onboarding","document-vault",
  "partner-orgs","partner-referral-pipeline","co-branded-proposals","partner-recruitment","referral-program","outbound-center","blocked-contacts","canonical-enrichment",
  "data-requests","ghl-conflicts","queue-holds","identity-crosswalk","automations","automation-registry","sequence-report","trash","statement-review"]);
const wideSettingsTabs = new Set(["users","agents","permissions","audit-log","consent","automations"]);
export function isWidePage(path:string,search=""):boolean{
  const page=path.replace(/^\/dashboard\/?/,"").replace(/\/$/,"");
  if(page==="admin-hub"){const tab=new URLSearchParams(search).get("tab");return !tab||wideSettingsTabs.has(tab)}
  return widePages.has(page);
}
