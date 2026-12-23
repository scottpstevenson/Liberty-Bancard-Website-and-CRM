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
  ["Relationships","Sales", [["Pipeline","pipeline","all"],["Leads","contacts-leads?tab=leads"],["My leads","my-leads","agent"],["Log a call","call-outcome","all"],["Prospecting","lead-ops?tab=businesses"],["Source prospects","lead-ops?tab=prospects"],["Imports","lead-ops?tab=imports"],["Ready for outreach","outreach-queue","all"],["SDR Hub","sdr-hub"],["Lead intelligence","lead-ops?tab=intelligence"],["Lead command center","lead-ops"],["Data quality","lead-ops?tab=quality"],["Enrichment","canonical-enrichment"],["Lead database","lead-ops?tab=staging&stagingTab=master-leads","admin"]]],
  ["Relationships","Marketing", [["Campaigns","outbound-center?tab=campaigns"],["Sequences","outbound-center?tab=sequences"],["Delivery","outbound-center?tab=command"],["Content","content-hub"],["Case study intake","case-study-intake"],["Deliverability","deliverability-hub"],["Blocked contacts","blocked-contacts"],["Readiness","outbound-readiness"],["Preflight","outbound-preflight"]]],
  ["Relationships","Partners", [["Referral program","referral-program","all"],["Organizations","partner-orgs","admin"],["Partner applications","referral-program?tab=applications"],["Introductions","referral-program?tab=introductions"],["Referrals","referral-program?tab=referrals"],["Commission tiers","referral-program?tab=tiers"],["Recruitment","partner-recruitment"],["Referral pipeline","partner-referral-pipeline"],["Portal administration","partner-portal"],["Co-branded proposals","co-branded-proposals"],["Widgets","widget-generator"]]],
  ["Merchant lifecycle","Merchants", [["Accounts","portfolio","all"],["Applications","merchant-applications","all"],["Statements","statement-review","all"],["Record reviewed offer","review-complete","all"],["Document vault","document-vault","all"],["Underwriting","underwriting"],["Boarding","boarding","all"],["Onboarding","onboarding"],["Kickoff","onboarding-kickoff"]]],
  ["Merchant lifecycle","Service", [["Support Hub","support-hub"],["Merchant risk","merchant-risk"],["Merchant success","merchant-success"]]],
  ["Merchant lifecycle","Finance", [["Revenue","reporting?tab=financial&financialTab=revenue"],["Forecasting","reporting?tab=financial&financialTab=forecasting"],["Terminal ROI","reporting?tab=financial&financialTab=terminal-roi"],["My earnings","my-earnings","agent"]]],
  ["Insights & tools","Reports", [["Reporting","reporting?tab=overview"],["Growth","reporting?tab=growth"],["Win and loss","reporting?tab=win-loss"],["Operations","reporting?tab=operations"],["Outreach","reporting?tab=outreach-analytics"],["Executive","executive"],["Sequence report","sequence-report","admin"],["Leaderboard","leaderboard","all"]]],
  ["Insights & tools","Resources", [["Knowledge base","knowledge-base","all"],["Training","training","all"],["Playbooks","playbooks","all"],["Collateral","/assets","all"],["Knowledge administration","knowledge-admin","admin"],["Card BIN lookup","bin-lookup","all"]]],
  ["Insights & tools","Settings", [["Users","admin-hub?tab=users","admin"],["Agents","admin-hub?tab=agents"],["Trash","trash","all"],["Security","security","all"],["Integrations","admin-hub?tab=integrations"],["Workflow automation","workflows"],["Automation registry","automation-registry","admin"],["Stage rules","stage-rules"],["Consent audit","admin-hub?tab=consent"],["System health","system-health"],["Data health","data-health"],["GHL conflicts","ghl-conflicts"],["Privacy requests","data-requests","admin"],["Audit log","admin-hub?tab=audit-log","admin"],["Queue holds","queue-holds","admin"],["Identity crosswalk","identity-crosswalk","admin"]]],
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
  if(match) return match;
  // Standalone pages opened inside the admin hub retain their workspace.
  if((role==="admin"||role==="manager")&&/^\/dashboard\/(activation|setup-wizard|system-audit|round-robin|automation|ghl-integration|agent-management|settings\/integrations)$/.test(path))
    return {area:"Settings",label:"",href:""};
  const area=/^\/dashboard\/(companies|contacts)(\/|$)/.test(path)?"Records":
    path.startsWith("/dashboard/deals/")?"Sales":undefined;
  return {area,label:"",href:""};
}

/** These hubs own their local tab row. Sibling tools remain in the workspace disclosure.
 * Keep this presentation policy separate from routing and authorization. */
const localNavigationOwners = new Set([
  "/dashboard/comms-hub", "/dashboard/intake",
  "/dashboard/lead-ops", "/dashboard/outbound-center", "/dashboard/admin-hub",
  "/dashboard/reporting", "/dashboard/support-hub", "/dashboard/merchant-risk",
  "/dashboard/merchant-success", "/dashboard/referral-program", "/dashboard/content-hub",
  "/dashboard/onboarding", "/dashboard/partner-portal",
]);
export function showWorkspaceTabs(path: string) {
  return !localNavigationOwners.has(path) && !/^\/dashboard\/(contacts|companies|deals)\//.test(path);
}
