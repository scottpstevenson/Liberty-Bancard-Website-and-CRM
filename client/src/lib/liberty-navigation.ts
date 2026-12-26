type Team = "admin" | "manager" | "agent";
type Access = "staff" | "all" | Team;
type Destination = [string, string, Access?];
type Area = [string, string, Destination[]];

// Keep entry-point permissions narrower than or equal to the route wrapper.
// Object and command authorization remains on the server.
const areas: Area[] = [
  ["Today","Home", [["Overview","","staff"],["My day","my-day","agent"],["Next best action","nba"],["AI Advisor","chat","all"],["Notifications","notifications","all"]]],
  ["Today","Work", [["Tasks","tasks-appointments?tab=tasks&taskState=open&taskOwner=mine","all"],["Shared with me","shared","all"],["Submissions","intake"],["Appointments","tasks-appointments?tab=calendar","all"]]],
  ["Today","Inbox", [["Conversations","comms-hub","all"],["Unread SMS","comms-hub?channel=sms&filter=unread"],["Email","comms-hub?channel=email","all"],["Sales inbox","comms-hub?view=sales","admin"],["Sent emails","comms-hub?view=sent"]]],
  ["Relationships","Records", [["Contacts","contacts-leads?tab=people","all"],["Companies","contacts-leads?tab=companies","all"],["Directory","contacts-leads?tab=directory","admin"],["Merchant opportunities","merchant-opportunities","admin"]]],
  ["Relationships","Sales", [["Pipeline","pipeline","all"],["Statement Analysis","statement-review","all"],["Record a statement review","review-complete","all"],["Leads","contacts-leads?tab=leads"],["My leads","my-leads","agent"],["Log a call","call-outcome","all"],["Prospecting","lead-ops?tab=businesses"],["Source prospects","lead-ops?tab=prospects"],["Imports","lead-ops?tab=imports"],["Ready for outreach","outreach-queue","all"],["SDR Hub","sdr-hub"],["Lead intelligence","lead-ops?tab=intelligence"],["Data quality","lead-ops?tab=quality"],["Enrichment","canonical-enrichment"],["Lead database","lead-ops?tab=staging&stagingTab=master-leads","admin"]]],
  ["Relationships","Marketing", [["Campaigns","outbound-center?tab=campaigns"],["Sequences","outbound-center?tab=sequences"],["Delivery","outbound-center?tab=command"],["Content","content-hub"],["Case study intake","case-study-intake"],["Deliverability","deliverability-hub"],["Blocked contacts","blocked-contacts"],["Readiness","outbound-readiness"],["Preflight","outbound-preflight"]]],
  ["Relationships","Partners", [["Referral program","referral-program","all"],["Organizations","partner-orgs","admin"],["Recruitment","partner-recruitment"],["Referral pipeline","partner-referral-pipeline"],["Portal administration","partner-portal"],["Co-branded proposals","co-branded-proposals"],["Widgets","widget-generator"]]],
  ["Merchant lifecycle","Merchants", [["Accounts","portfolio","all"],["Applications","merchant-applications"],["Document vault","document-vault"],["Underwriting","underwriting"],["Boarding","boarding","all"],["Onboarding","onboarding"],["New onboarding","onboarding-kickoff"]]],
  ["Merchant lifecycle","Service", [["Support Hub","support-hub"],["Merchant risk","merchant-risk"],["Merchant success","merchant-success"]]],
  ["Merchant lifecycle","Finance", [["Revenue","finance?financialTab=revenue"],["Forecast","finance?financialTab=forecasting"],["Terminal payback","finance?financialTab=terminal-roi"],["My earnings","my-earnings","agent"]]],
  ["Insights & tools","Reports", [["Reporting","reporting?tab=overview"],["Growth","reporting?tab=growth"],["Win and loss","reporting?tab=win-loss"],["Operations","reporting?tab=operations"],["Outreach","reporting?tab=outreach-analytics"],["Executive","executive"],["Sequence report","sequence-report","admin"],["Leaderboard","leaderboard","all"]]],
  ["Insights & tools","Resources", [["Knowledge base","knowledge-base","all"],["Training","training","all"],["Playbooks","playbooks","all"],["Collateral","collateral","all"],["Knowledge administration","knowledge-admin"],["Card BIN lookup","bin-lookup","all"]]],
  ["Insights & tools","Settings", [["Users","admin-hub?tab=users","admin"],["Agents","admin-hub?tab=agents"],["Permissions","admin-hub?tab=permissions","admin"],["Security","security","all"],
    ["Integrations","admin-hub?tab=integrations"],["GHL integration","ghl-integration"],["GHL conflicts","ghl-conflicts"],["Queue holds","queue-holds","admin"],["Information flow","admin-hub?tab=info-flow","admin"],
    ["Workflow automation","workflows"],["Automation controls","automation"],["Automation registry","automation-registry","admin"],["Stage rules","stage-rules"],["Round robin","round-robin"],
    ["Consent history","admin-hub?tab=consent"],["Audit log","admin-hub?tab=audit-log","admin"],["Data health","data-health"],["Privacy requests","data-requests","admin"],["PCI self-assessment","admin-hub?tab=pci"],["Record matching","identity-crosswalk","admin"],["Weekly check","system-audit"],["System health","system-health"],
    ["Trash","trash","all"]]],
];

export function libertyNavigation(role:string) {
  if (!["admin","manager","agent"].includes(role)) return [];
  return areas.map(([group,name,items])=>({
    group,name,items:items.filter(([, , access="staff"])=>access==="all" || access===role || (access==="staff" && role!=="agent"))
      .map(([label,path])=>({label,href:path.startsWith("/")?path:path?"/dashboard/"+path:"/dashboard"}))
  })).filter(area=>area.items.length);
}

export function activeDestination(role:string,path:string,search:string){
  const nav=libertyNavigation(role);
  const parameters=new URLSearchParams(search);
  const candidates=nav.flatMap(area=>area.items.map(item=>({area:area.name,...item})))
    .filter(item=>item.href.split("?")[0]===path);
  const match=candidates.find(item=>{
    const params=new URLSearchParams(item.href.split("?")[1]);
    return params.size>0 && Array.from(params).every(([k,v])=>parameters.get(k)===v);
  }) ?? candidates.find(item=>item.href===path) ?? candidates[0];
  if(path==="/dashboard/reporting"&&parameters.get("tab")!=="financial"&&match?.area!=="Reports")return candidates.find(item=>item.area==="Reports")??{area:undefined,label:"",href:""};
  if(path==="/dashboard/admin-hub"&&parameters.has("tab")&&match&&!match.href.endsWith("tab="+parameters.get("tab")))return {area:"Settings",label:"",href:""};
  if(match) return match;
  // Standalone pages opened inside the admin hub retain their workspace.
  if((role==="admin"||role==="manager")&&/^\/dashboard\/(activation|setup-wizard|agent-management|settings\/integrations)$/.test(path))
    return {area:"Settings",label:"",href:""};
  const area=/^\/dashboard\/(companies|contacts)(\/|$)/.test(path)?"Records":
    path.startsWith("/dashboard/deals/")?"Sales":undefined;
  return {area,label:"",href:""};
}

/** These hubs own their local tab row. Sibling tools remain in the workspace disclosure.
 * Keep this presentation policy separate from routing and authorization. */
const localNavigationOwners = new Set([
  "/dashboard/comms-hub", "/dashboard/intake",
  "/dashboard/lead-ops", "/dashboard/outbound-center",
  "/dashboard/reporting", "/dashboard/executive", "/dashboard/sequence-report", "/dashboard/leaderboard", "/dashboard/finance", "/dashboard/support-hub", "/dashboard/merchant-risk",
  "/dashboard/merchant-success", "/dashboard/referral-program", "/dashboard/content-hub",
  "/dashboard/onboarding", "/dashboard/partner-portal",
]);
export function showWorkspaceTabs(path: string) {
  return !localNavigationOwners.has(path) && !/^\/dashboard\/(contacts|companies|deals)\//.test(path);
}

export type NavItem = {label:string;href:string};
export type NavSection = {label:string;items:NavItem[]};
/** Settings is one list of pages in five plain sections. Trash is a section of one page. */
const settingsLayout: Array<[string,string[]]> = [
  ["People and access",["Users","Agents","Permissions","Security"]],
  ["Connections",["Integrations","GHL integration","GHL conflicts","Queue holds","Information flow"]],
  ["Automation",["Workflow automation","Automation controls","Automation registry","Stage rules","Round robin"]],
  ["Data and audit",["Consent history","Audit log","Data health","Privacy requests","PCI self-assessment","Record matching","Weekly check","System health"]],
  ["Trash",["Trash"]],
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
  Sales:{primary:["Pipeline","Leads","My leads","Statement Analysis","Ready for outreach"],menus:[["Find leads",["Prospecting","Source prospects","Imports"]],["More sales tools"]]},
  Marketing:{primary:["Campaigns","Sequences","Delivery","Content","Deliverability"],menus:[["More marketing tools"]]},
  Partners:{primary:["Referral program","Organizations","Partner applications","Introductions","Referrals"],menus:[["More partner tools"]]},
  Merchants:{primary:["Accounts","Applications","Underwriting","Boarding","Onboarding"],menus:[["More merchant tools"]]},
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
  "partner-orgs","partner-referral-pipeline","partner-recruitment","referral-program","outbound-center","blocked-contacts","canonical-enrichment",
  "data-requests","ghl-conflicts","queue-holds","identity-crosswalk","automation-registry","sequence-report","trash","statement-review"]);
const wideSettingsTabs = new Set(["users","agents","permissions","audit-log","consent","automations"]);
export function isWidePage(path:string,search=""):boolean{
  const page=path.replace(/^\/dashboard\/?/,"").replace(/\/$/,"");
  if(page==="admin-hub"){const tab=new URLSearchParams(search).get("tab");return !tab||wideSettingsTabs.has(tab)}
  return widePages.has(page);
}
