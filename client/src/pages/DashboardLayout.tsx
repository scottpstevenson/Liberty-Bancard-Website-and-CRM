import { useWorkspaceViewport } from "@/components/crm/MobileWorkspace";
import {HeaderUtilities} from "@/components/crm/HeaderUtilities";
import {useTouchLayout} from "@/hooks/use-touch-layout";
import {useTruncationTitle} from "@/hooks/use-truncation-title";
import { confirmedCount, attentionTitle } from "@/lib/crm-attention";
import { portalPageName } from "@/components/merchant-portal/portal-nav";
import { MobileDock } from "@/components/crm/LibertyNavigation";
import { useCompactNavigation } from "@/hooks/use-compact-navigation";
import { useDeveloperTools } from "@/hooks/use-developer-tools";
import { isWidePage } from "@/lib/liberty-navigation";
import { Ellipsis } from "lucide-react";
import { WorkflowHelp } from "@/components/crm/WorkflowHelp";
import { apiRequest as readInbox } from "@/lib/queryClient";
import { ReactNode, useState, useMemo, useEffect } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { peopleHubState } from "@/lib/crm-destination-state";
import { mobileDestinationFor } from "@/lib/mobile-destination";
import { MobileDestinationNotice } from "@/components/crm/MobileDestinationNotice";
import { useIsMobile } from "@/hooks/use-mobile";
import Forbidden from "@/pages/Forbidden";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { CrmProtectionAlert } from "@/components/operator/CrmProtectionAlert";
import { readLiveChatSessions, type LiveChatAttentionSession } from "@/lib/read-live-chat-sessions";
import { countUnreadSessions } from "@/lib/chatNotifications";
import logoBlue from "@/assets/logo-blue.png";
import logoWhite from "@/assets/logo-white.png";
import UniversalSearch from "@/components/UniversalSearch";
import { InternalSidebarChat } from "@/components/InternalSidebarChat";
import { DashboardDataAgent, OPEN_DATA_AGENT } from "@/components/DashboardDataAgent";
import { EmailComposer } from "@/components/EmailComposer";
import { ThemeToggle } from "@/components/ThemeToggle";
import { TourProvider } from "@/components/tour/TourProvider";
import { useTour } from "@/components/tour/TourContext";
import {
  LayoutDashboard,
  Users,
  Ticket,
  MessageSquare,
  MessageCircle,
  LogOut,
  TrendingUp,
  Package,
  ClipboardList,
  Bell,
  PhoneCall,
  FileCheck,
  Rocket,
  Zap,
  FileQuestion,
  ListChecks,
  Settings,
  BarChart3,
  BookOpen,
  Target,
  Upload,
  Send,
  Mail,
  ChartColumn,
  PieChart,
  GitBranch,
  Repeat,
  Brain,
  ListOrdered,
  Megaphone,
  Sparkles,
  FileSearch,
  FileBarChart,
  Trophy,
  DollarSign,
  UserPlus,
  HeartPulse,
  Handshake,
  Star,
  ShieldCheck,
  HelpCircle,
  UserCog,
  Calendar,
  CalendarDays,
  Bot,
  Mailbox,
  Rocket as RocketIcon,
  Activity,
  Search as SearchIcon,
  Workflow,
  GraduationCap,
  Link2,
  ShieldAlert,
  CreditCard,
  ArrowRightLeft,
  Inbox,
  FolderOpen,
  X,
  FileText,
  Code2,
  Monitor,
  Smartphone,
  Database,
  FlaskConical,
  LineChart,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Briefcase,
  Wifi,
  WifiOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from "@/components/ui/sidebar";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { WorkspaceTabs, LibertyNavigation } from "@/components/crm/LibertyNavigation";
import { PageHeadingOwnerProvider } from "@/components/ui/page-header";
import { WorkspaceTitle } from "@/components/crm/WorkspaceTitle";
import { PortalDock, PortalSidebar } from "@/components/merchant-portal/PortalNavigation";
import { noteRouteChange } from "@/lib/record-origin";
import { EmployeeCrmProvider } from "@/components/crm/employee-crm-context";


export interface DashboardLayoutProps {
  children: ReactNode;
}

// Public export — wraps DashboardLayoutInner in TourProvider so that
// the tour ? button (inside the header) can call useTour().
/** False until the first page of this browser load is shown. The layout can remount on each route, so component state cannot hold it. */
let workspaceOpened=false;

export function DashboardLayout({ children }: DashboardLayoutProps) {
  return (
    <TourProvider>
      <PageHeadingOwnerProvider>
        <DashboardLayoutInner>{children}</DashboardLayoutInner>
      </PageHeadingOwnerProvider>
    </TourProvider>
  );
}

type UserRole = "admin" | "manager" | "agent" | "merchant";

interface MenuItem {
  icon: any;
  label: string;
  href: string;
  roles?: UserRole[];
  badgeKey?: string;
}


// ─── DAILY WORK ────────────────────────────────────────────────────────────────
const dailyWorkItems: MenuItem[] = [
  // Admin/Manager
  { icon: LayoutDashboard, label: "Overview",             href: "/dashboard",                    roles: ["admin", "manager"] },
  { icon: Users,           label: "Contacts & Leads",     href: "/dashboard/contacts-leads",     roles: ["admin", "manager"] },
  { icon: TrendingUp,      label: "Pipeline",             href: "/dashboard/pipeline",           roles: ["admin", "manager"] },
  { icon: Inbox,           label: "Messages & Inbox",     href: "/dashboard/comms-hub",          roles: ["admin", "manager"], badgeKey: "smsUnread" },
  { icon: ClipboardList,   label: "Tasks & Appointments", href: "/dashboard/tasks-appointments", roles: ["admin", "manager"], badgeKey: "overdueTaskCount" },
  { icon: ClipboardList, label: "Intake Center", href: "/dashboard/intake", roles: ["admin", "manager"] },
  { icon: Brain,           label: "AI Advisor",           href: "/dashboard/chat",               roles: ["admin", "manager"] },
  // Agent
  { icon: Star,            label: "My day",               href: "/dashboard/my-day",             roles: ["agent"] },
  { icon: Rocket,          label: "Ready for outreach",   href: "/dashboard/outreach-queue",     roles: ["agent"], badgeKey: "outreachQueueCount" },
  { icon: Briefcase,       label: "My portfolio",         href: "/dashboard/portfolio",          roles: ["agent"] },
  { icon: Users,           label: "My Contacts",          href: "/dashboard/contacts",           roles: ["agent"] },
  { icon: Target,          label: "My Leads",             href: "/dashboard/my-leads",           roles: ["agent"] },
  { icon: TrendingUp,      label: "My Pipeline",          href: "/dashboard/pipeline",           roles: ["agent"] },
  { icon: Inbox,           label: "Messages & Inbox",     href: "/dashboard/comms-hub",          roles: ["agent"], badgeKey: "smsUnread" },
  { icon: ClipboardList,   label: "Tasks & Appointments", href: "/dashboard/tasks-appointments", roles: ["agent"], badgeKey: "overdueTaskCount" },
  { icon: Brain,           label: "AI Advisor",           href: "/dashboard/chat",               roles: ["agent"] },
  { icon: DollarSign,      label: "My earnings",          href: "/dashboard/my-earnings",        roles: ["agent"] },
];

// toolsItems reserved for future per-role tool links
const toolsItems: MenuItem[] = [];

// ─── MERCHANT OPS ─────────────────────────────────────────────────────────────
const merchantOpsItems: MenuItem[] = [
  { icon: ShieldCheck,   label: "Merchant portal",        href: "/dashboard/merchant-portal",       roles: ["merchant"] },
  { icon: Briefcase,     label: "Portfolio",         href: "/dashboard/portfolio",             roles: ["admin", "manager"] },
  { icon: ClipboardList, label: "Applications",      href: "/dashboard/merchant-applications", roles: ["admin", "manager"], badgeKey: "pendingApplications" },
  { icon: FileBarChart,  label: "Statement Reviews", href: "/dashboard/statement-review",      roles: ["admin", "manager"] },
  { icon: FolderOpen,    label: "Documents",         href: "/dashboard/document-vault",        roles: ["admin", "manager"] },
  { icon: ShieldCheck,   label: "Underwriting",      href: "/dashboard/underwriting",          roles: ["admin", "manager"] },
  // Onboarding + Onboarding Kickoff consolidated into a single entry;
  // the Onboarding page header has a direct "Onboarding Kickoff" button.
  { icon: Package,       label: "Onboarding",        href: "/dashboard/onboarding",            roles: ["admin", "manager"] },
  { icon: ShieldAlert,   label: "Merchant risk",     href: "/dashboard/merchant-risk",         roles: ["admin", "manager"] },
  { icon: Send,          label: "Boarding",          href: "/dashboard/boarding",              roles: ["admin", "manager"] },
];

// ─── OUTBOUND ─────────────────────────────────────────────────────────────────
// Command / Campaigns / Sequences / Prospects / Analytics all live under OutboundCenter tabs.
// Sunbiz Lead Gen and Outreach Command are accessible within OutboundCenter's Command tab.
const outboundItems: MenuItem[] = [
  { icon: GitBranch, label: "Canonical Enrichment", href: "/dashboard/canonical-enrichment", roles: ["admin", "manager"] },
  { icon: Database, label: "Lead Ops Center",    href: "/dashboard/lead-ops",        roles: ["admin", "manager"] },
  { icon: Rocket,   label: "Ready for outreach", href: "/dashboard/outreach-queue",  roles: ["admin", "manager"], badgeKey: "outreachQueueCount" },
  { icon: Zap,      label: "Outreach",            href: "/dashboard/outbound-center", roles: ["admin", "manager"] },
  { icon: Upload,   label: "Lead imports",        href: "/dashboard/lead-imports",    roles: ["admin", "manager"] },
];

// ─── REPORTS & SETTINGS ───────────────────────────────────────────────────────
// Financial Hub is accessible as the "Financial" tab within ReportingHub.
// Agent Management, Integrations, and GHL Integration are tabs within AdminHub (Settings).
// Referral Program and Partner Orgs moved to the collapsible Partners section below.
const reportsSettingsItems: MenuItem[] = [
  { icon: BarChart3,  label: "Reports",    href: "/dashboard/reporting",   roles: ["admin", "manager"] },
  { icon: Trophy,     label: "Leaderboard", href: "/dashboard/leaderboard", roles: ["admin", "manager", "agent"] },
  { icon: Settings,   label: "Settings",   href: "/dashboard/admin-hub",   roles: ["admin", "manager"] },
];

// ─── PARTNERS (collapsible) ────────────────────────────────────────────────────
const partnersItems: MenuItem[] = [
  { icon: Handshake, label: "Referral program", href: "/dashboard/referral-program",      roles: ["admin", "manager"] },
  { icon: Link2,     label: "Partner Orgs",     href: "/dashboard/partner-orgs",          roles: ["admin"] },
];

// ─── RESOURCES (collapsible) ───────────────────────────────────────────────────
const resourcesItems: MenuItem[] = [
  { icon: BookOpen,    label: "Playbooks",     href: "/dashboard/playbooks",    roles: ["admin", "manager", "agent"] },
  { icon: BookOpen,    label: "Collateral",    href: "/dashboard/collateral",            roles: ["agent"] },
  { icon: HelpCircle,  label: "Knowledge base", href: "/dashboard/knowledge-base" },
  { icon: GraduationCap, label: "Training",    href: "/dashboard/training",     roles: ["admin", "manager", "agent"] },
  { icon: ShieldCheck, label: "Security",      href: "/dashboard/security",     roles: ["admin", "manager", "agent", "merchant"] },
];

// ─── DEV MODE: ADVANCED TOOLS ──────────────────────────────────────────────────
// Shown only when admin dev-mode toggle is on. All routes still work when navigated directly.
const devModeLeadEngineItems: MenuItem[] = [
  { icon: Bot,        label: "SDR Hub",             href: "/dashboard/sdr-hub",             roles: ["admin", "manager"] },
  { icon: Brain,      label: "Lead command center", href: "/dashboard/lead-command-center", roles: ["admin", "manager"] },
  { icon: Sparkles,   label: "Lead intelligence",   href: "/dashboard/lead-intelligence",   roles: ["admin", "manager"] },
  { icon: CreditCard, label: "Card BIN Lookup",     href: "/dashboard/bin-lookup",          roles: ["admin", "manager", "agent"] },
  { icon: PhoneCall,  label: "Call Outcome",        href: "/dashboard/call-outcome",        roles: ["admin", "manager", "agent"] },
  { icon: FileCheck,  label: "Review Complete",     href: "/dashboard/review-complete",     roles: ["admin", "manager", "agent"] },
  { icon: Target,     label: "Prospects",           href: "/dashboard/prospects",           roles: ["admin", "manager"] },
];

const devModeAutomationItems: MenuItem[] = [
  { icon: BarChart3,      label: "Automation Overview", href: "/dashboard/automation",         roles: ["admin", "manager"] },
  { icon: Zap,            label: "Workflow automation", href: "/dashboard/workflows",          roles: ["admin", "manager"] },
  { icon: ListOrdered,    label: "Sequences",           href: "/dashboard/sequences",          roles: ["admin", "manager"] },
  { icon: Megaphone,      label: "Campaigns",           href: "/dashboard/campaigns",          roles: ["admin", "manager"] },
  { icon: FileBarChart,   label: "Sequence report",     href: "/dashboard/sequence-report",    roles: ["admin", "manager"] },
  { icon: GitBranch,      label: "Stage rules",         href: "/dashboard/stage-rules",        roles: ["admin", "manager"] },
  { icon: Mail,           label: "Sending",     href: "/dashboard/deliverability-hub", roles: ["admin", "manager"] },
  { icon: RocketIcon,     label: "Go-live controls",    href: "/dashboard/activation",         roles: ["admin", "manager"] },
  { icon: FlaskConical,   label: "Setup and tests",        href: "/dashboard/setup-wizard",       roles: ["admin", "manager"] },
  { icon: ArrowRightLeft, label: "Round robin",         href: "/dashboard/round-robin",        roles: ["admin", "manager"] },
  { icon: Database,       label: "Privacy requests",       href: "/dashboard/data-requests",      roles: ["admin", "manager"] },
  { icon: Activity,       label: "Weekly check",        href: "/dashboard/system-audit",       roles: ["admin", "manager"] },
  { icon: Monitor,        label: "System Operations",   href: "/dashboard/system-health",      roles: ["admin", "manager"] },
];

const devModeGrowthItems: MenuItem[] = [
  { icon: UserPlus,   label: "Agent management",   href: "/dashboard/agent-management",          roles: ["admin", "manager"] },
  { icon: Handshake,  label: "Referral program",   href: "/dashboard/referral-program",          roles: ["admin", "manager"] },
  { icon: Link2,      label: "Partner Referrals",  href: "/dashboard/partner-referral-pipeline", roles: ["admin", "manager"] },
  { icon: HeartPulse, label: "Merchant Success",   href: "/dashboard/merchant-success",          roles: ["admin", "manager"] },
  { icon: BookOpen,   label: "Case Study Intake",  href: "/dashboard/case-study-intake",         roles: ["admin", "manager"] },
  { icon: Code2,      label: "Widget Generator",   href: "/dashboard/widget-generator",          roles: ["admin", "manager"] },
  { icon: Bot,        label: "AI Knowledge Admin", href: "/dashboard/knowledge-admin",           roles: ["admin", "manager"] },
  { icon: Ticket,     label: "Support Hub",        href: "/dashboard/support-hub",               roles: ["admin", "manager"] },
];

const devModeSystemItems: MenuItem[] = [
  { icon: Workflow,   label: "GHL integration",  href: "/dashboard/ghl-integration",      roles: ["admin", "manager"] },
  { icon: FileText,   label: "Content Hub",      href: "/dashboard/content-hub",          roles: ["admin", "manager"] },
  { icon: UserCog,    label: "Admin Hub",        href: "/dashboard/admin-hub",            roles: ["admin", "manager"] },
  { icon: Database,   label: "Privacy requests",    href: "/dashboard/data-requests",        roles: ["admin", "manager"] },
  { icon: Settings,   label: "Integrations",     href: "/dashboard/settings/integrations", roles: ["admin", "manager"] },
  { icon: UserPlus,   label: "Agent management", href: "/dashboard/agent-management",     roles: ["admin", "manager"] },
];

function filterByRole(items: MenuItem[], role: UserRole): MenuItem[] {
  return items.filter((item) => !item.roles || item.roles.includes(role));
}


/** The GoHighLevel notice has its full line only where it changes the work: Home, Inbox and System status. Everywhere else it is the dot in the header. */
const GHL_NOTICE_PAGES = new Set(["/dashboard", "/dashboard/comms-hub", "/dashboard/system-health"]);
const GHL_NOTICE_KEY = "liberty-ghl-notice-hidden";
type GhlNoticeStatus = "ok" | "expired" | "unconfigured";
const ghlNoticeWords = (status: GhlNoticeStatus) => status === "unconfigured" ? "GoHighLevel is not connected" : "GoHighLevel sync needs attention";

function useGhlNotice(role: UserRole) {
  const { data } = useQuery<{ connected: boolean; status: GhlNoticeStatus; error?: string; locationName?: string }>({
    queryKey: ["/api/admin/ghl-health"],
    enabled: role === "admin" || role === "manager",
    refetchInterval: 60_000,
    retry: false,
    staleTime: 25_000,
  });
  // A hidden notice stays hidden until the connection works again or fails in another way.
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(GHL_NOTICE_KEY); } catch { return null; } });
  const status = data?.status;
  useEffect(() => { if (status !== "ok") return; setHidden(null); try { localStorage.removeItem(GHL_NOTICE_KEY); } catch {} }, [status]);
  const hide = () => { if (!status) return; setHidden(status); try { localStorage.setItem(GHL_NOTICE_KEY, status); } catch {} };
  return { problem: status && status !== "ok" ? status : null, hidden: !!status && hidden === status, hide };
}
type GhlNotice = ReturnType<typeof useGhlNotice>;

function GhlAlertBanner({ notice, path }: { notice: GhlNotice; path: string }) {
  if (!notice.problem || notice.hidden || !GHL_NOTICE_PAGES.has(path)) return null;
  return (
    <div data-testid="banner-ghl-alert" className="liberty-notice" role="status">
      <Workflow className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span className="liberty-notice-text">
        {ghlNoticeWords(notice.problem)}<span className="liberty-notice-more">. Messages and activity may be incomplete.</span>
      </span>
      <Link href="/dashboard/ghl-integration" data-testid="link-ghl-banner-fix" aria-label="Open GoHighLevel settings">
        <span className="liberty-notice-more">Open settings</span><span className="liberty-notice-short">Fix</span>
      </Link>
      <button type="button" onClick={notice.hide} data-testid="button-ghl-banner-dismiss" aria-label="Hide this notice. A dot stays in the header.">
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}

/** Shown whenever the full line is not. */
function GhlNoticeDot({ notice, path }: { notice: GhlNotice; path: string }) {
  if (!notice.problem || (!notice.hidden && GHL_NOTICE_PAGES.has(path))) return null;
  const words = `${ghlNoticeWords(notice.problem)}. Open System status.`;
  return <Link href="/dashboard/system-health" className="inline-flex h-11 w-6 shrink-0 items-center justify-center rounded-md hover:bg-accent md:w-9" aria-label={words} title={words} data-testid="dot-ghl-alert"><span className="h-2.5 w-2.5 rounded-full bg-amber-500" aria-hidden="true" /></Link>;
}

const MOBILE_REDIRECT_KEY = "desktop_preferred";

// Inner component — lives inside TourProvider so it can call useTour().
function DashboardLayoutInner({ children }: DashboardLayoutProps) {
  const { openTour } = useTour();
  const [location, setLocation] = useLocation();
  const isMobile = useIsMobile();
  const compactHeader=useIsMobile(1024);
  const [, setDesktopChoiceVersion] = useState(0);
  const mobileDesktopOptOut = typeof window !== "undefined" && localStorage.getItem("prefer_desktop") === "true";
  const { logout, user } = useAuth();
  const layoutSearch = useSearch();

  // A mobile-width browser goes to the equivalent mobile record or workspace (same contact, inbox selection, task list),
  // replacing this history entry so Back does not return here. Views the mobile app cannot reproduce exactly are not
  // swapped for the mobile home page: the address stays and the person chooses (see MobileDestinationNotice).
  // Merchant pages are responsive in place. The employee PWA cannot represent merchant support.
  const mobileDestination = isMobile && user && !["admin","manager","agent","merchant"].includes(user.role??"") && !mobileDesktopOptOut && !location.startsWith("/dashboard/mobile")
    ? mobileDestinationFor(location, layoutSearch, typeof window !== "undefined" ? window.location.hash : "")
    : null;
  const mobileRedirectHref = mobileDestination?.kind === "redirect" ? mobileDestination.href : null;
  useEffect(() => {
    if (mobileRedirectHref) setLocation(mobileRedirectHref, { replace: true });
  }, [mobileRedirectHref, setLocation]);
  const [emailOpen, setEmailOpen] = useState(false);
  const [aiChatOpen, setAiChatOpen] = useState(false);
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [partnersOpen, setPartnersOpen] = useState(false);
  const role = (user?.role as UserRole) || "merchant";
  const ghlNotice = useGhlNotice(role);
  const isEmployeeCrm = ["admin", "manager", "agent"].includes(role)
    && location.startsWith("/dashboard")
    && !location.startsWith("/dashboard/merchant-portal")
    && !location.startsWith("/dashboard/mobile");
  const isContactRecordRoute = /^\/dashboard\/contacts\/[^/]+/.test(location);
  const adoptedSearch=useSearch();
  const isPeopleRoute = location === "/dashboard/contacts" || (location === "/dashboard/contacts-leads"
    && peopleHubState(adoptedSearch).value==="people");
  // The shell title is the fallback page heading. Any mounted page or hub that renders its own level-1 heading
  // claims ownership (see PageTitle / PageHeader / CrmPageHeader), and the shell then shows plain text.

  // Legacy entrances stay out of the menu for everyone until the developer tools setting is on (Settings, Integrations).
  const [developerTools] = useDeveloperTools();
  const isPrivileged = role === "admin" || role === "manager";
  const compactNavigation = useCompactNavigation();

  // #348 — Online/offline status indicator
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // One exact stored population, shared with the Inbox drill-through on every employee workspace.
  const inboxAttention=useQuery<{count:number;href:string}>({
    queryKey:['/api/inbox/count?channel=all&filter=unread'],
    queryFn:async({signal})=>{
      const body=await(await readInbox('GET','/api/inbox/count?channel=all&filter=unread',undefined,undefined,signal)).json();
      if(!Number.isSafeInteger(body.count)||body.count<0||typeof body.href!=='string'||!body.href.startsWith('/dashboard/comms-hub?'))throw Error('Unread message count unavailable');
      return body;
    },enabled:['admin','manager','agent'].includes(role),staleTime:30000,refetchInterval:60000,
  });
  const smsUnreadCount=inboxAttention.isError?null:inboxAttention.data?.count??null;

  const { data: pendingAppsData, isError: pendingAppsDataFailed } = useQuery<{ count: number }>({
    queryKey: ["/api/merchant-applications/pending-count"],
    refetchInterval: 60000,
    enabled: ["admin", "manager"].includes(role),
  });
  const pendingApplicationsCount = confirmedCount(pendingAppsData?.count, pendingAppsDataFailed);

  const { data: notifCountData, isError: notifCountDataFailed } = useQuery<{ unread: number }>({
    queryKey: ["/api/notifications/count"],
    refetchInterval: 30000,
    enabled: ["admin", "manager", "agent"].includes(role),
  });
  const notificationsUnreadCount = confirmedCount(notifCountData?.unread, notifCountDataFailed);

  const liveChatAttention = useQuery<LiveChatAttentionSession[]>({
    queryKey: ["/api/live-chat/sessions", "active"],
    queryFn: ({signal}) => readLiveChatSessions(signal),
    refetchInterval: 8000,
    enabled: ["admin", "manager", "agent"].includes(role),
  });
  const liveChatUnreadCount = liveChatAttention.isError || !liveChatAttention.data
    ? null : countUnreadSessions(liveChatAttention.data);

  // #385 — Overdue task badge in sidebar
  const { data: overdueTasksData, isError: overdueError } = useQuery<{ count: number }>({
    queryKey: ["/api/tasks/overdue-count"],
    refetchInterval: 60000,
    enabled: ["admin", "manager", "agent"].includes(role),
  });
  const overdueTaskCount = confirmedCount(overdueTasksData?.count, overdueError);

  // #1493 — Ready-for-Outreach queue badge
  const { data: outreachQueueData, isError: outreachQueueDataFailed } = useQuery<{ count: number }>({
    queryKey: ["/api/outreach-queue/count"],
    refetchInterval: 120000,
    enabled: ["admin", "manager", "agent"].includes(role),
  });
  const outreachQueueCount = confirmedCount(outreachQueueData?.count, outreachQueueDataFailed);

  // Remember which area opened a record (contact, company) so its Back control returns there. This runs while rendering, not in
  // an effect, because the record page reads the origin in its own first render and children render after this component.
  // It is idempotent: the same path again records nothing.
  useMemo(() => {
    noteRouteChange(user?.id, role, location, layoutSearch ? `${location}?${layoutSearch.replace(/^\?/, "")}` : location);
  }, [location, layoutSearch, user?.id, role]);

  const portalPage = role === "merchant" ? portalPageName(location, layoutSearch) : null;
  // #487 — Update page title with unread count (after counts are declared)
  useEffect(() => {
    document.title = attentionTitle(notificationsUnreadCount, smsUnreadCount, portalPage);
  }, [notificationsUnreadCount, smsUnreadCount, portalPage]);

  const badges: Record<string, number | null> = {
    smsUnread: smsUnreadCount,
    notificationsUnread: notificationsUnreadCount,
    liveChatUnread: liveChatUnreadCount,
    pendingApplications: pendingApplicationsCount,
    overdueTaskCount,
    outreachQueueCount,
  };

  // #207 — Global keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      // Ctrl+N, Cmd+C and the like belong to the browser. Letters typed into any editor or an open form are text.
      const at = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || at?.isContentEditable || at?.closest?.('[role="dialog"],[role="menu"],[role="listbox"]')) return;
      // "/" — focus universal search (skip when typing in an input/textarea)
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName ?? "")) {
        e.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>('[data-testid="input-universal-search"]');
        searchInput?.focus();
      }
      // "n" — open new contact dialog from anywhere (#242)
      if (e.key === "n" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName ?? "")) {
        e.preventDefault();
        setLocation("/dashboard/contacts-leads?tab=people&create=contact");
      }
      // "g c" sequence — go to contacts
      if (e.key === "g" && !["INPUT", "TEXTAREA", "SELECT"].includes((e.target as HTMLElement)?.tagName ?? "")) {
        const next = (e2: KeyboardEvent) => {
          if (e2.key === "c") setLocation("/dashboard/contacts");
          if (e2.key === "p") setLocation("/dashboard/pipeline");
          if (e2.key === "h") setLocation("/dashboard");
          document.removeEventListener("keydown", next);
        };
        document.addEventListener("keydown", next, { once: true });
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [setLocation]);

  // Agent virtual terminal — only if user has permission
  const filteredAgentTools = useMemo(() => {
    if (role !== "agent") return [];
    const perms: string[] = user?.permissions ?? [];
    return perms.includes("virtual_terminal") ? toolsItems : [];
  }, [role, user]);

  // All sidebar items flat list for header label lookup
  const allItems = useMemo(() => [
    ...dailyWorkItems, ...toolsItems, ...merchantOpsItems, ...outboundItems,
    ...reportsSettingsItems, ...partnersItems, ...resourcesItems,
    ...devModeLeadEngineItems, ...devModeAutomationItems,
    ...devModeGrowthItems, ...devModeSystemItems,
  ], []);

  const style = {
    "--sidebar-width": "14.25rem",
    "--sidebar-width-icon": "3rem",
  };

  // Find label for the current route
  const currentLabel = allItems.find((i) => i.href === location)?.label || "Dashboard";

  const renderGroup = (label: string, items: MenuItem[]) => {
    const filtered = filterByRole(items, role);
    if (filtered.length === 0) return null;
    return (
      <SidebarGroup>
        <SidebarGroupLabel>{label}</SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {filtered.map((item) => {
              const Icon = item.icon;
              const isActive = location === item.href ||
                (item.href !== "/dashboard" && location.startsWith(item.href + "?"));
              const badgeCount = item.badgeKey ? badges[item.badgeKey] : null;
              return (
                <SidebarMenuItem key={item.href + item.label}>
                  <SidebarMenuButton
                    asChild
                    isActive={isActive}
                    data-testid={`link-sidebar-${item.label.toLowerCase().replace(/[\s&/]+/g, "-")}`}
                  >
                    <Link href={item.href}>
                      <Icon className="w-4 h-4" />
                      <span className="flex-1">{item.label}</span>
                      {badgeCount != null && badgeCount > 0 && (
                        <span
                          className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-xs font-medium text-destructive-foreground"
                          data-testid={`badge-sidebar-${item.badgeKey}`}
                        >
                          {badgeCount > 99 ? "99+" : badgeCount}
                        </span>
                      )}
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    );
  };

  // Partners group — collapsible (Referral Program + Partner Orgs)
  const renderPartnersGroup = () => {
    const filtered = filterByRole(partnersItems, role);
    if (filtered.length === 0) return null;
    return (
      <SidebarGroup>
        <button
          onClick={() => setPartnersOpen((o) => !o)}
          className="flex items-center w-full px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          aria-expanded={partnersOpen}
          data-testid="button-sidebar-partners-toggle"
        >
          <span className="flex-1 text-left">Partners</span>
          {partnersOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>
        {partnersOpen && (
          <SidebarGroupContent>
            <SidebarMenu>
              {filtered.map((item) => {
                const Icon = item.icon;
                const isActive = location === item.href;
                return (
                  <SidebarMenuItem key={item.href + item.label}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                    >
                      <Link href={item.href}>
                        <Icon className="w-4 h-4" />
                        <span className="flex-1">{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        )}
      </SidebarGroup>
    );
  };

  // Resources group — collapsible
  const renderResourcesGroup = () => {
    const filtered = filterByRole(resourcesItems, role);
    if (filtered.length === 0) return null;
    return (
      <SidebarGroup>
        <button
          onClick={() => setResourcesOpen((o) => !o)}
          className="flex items-center w-full px-2 py-1 text-xs font-medium uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
          aria-expanded={resourcesOpen}
          data-testid="button-sidebar-resources-toggle"
        >
          <span className="flex-1 text-left">Resources</span>
          {resourcesOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>
        {resourcesOpen && (
          <SidebarGroupContent>
            <SidebarMenu>
              {filtered.map((item) => {
                const Icon = item.icon;
                const isActive = location === item.href;
                return (
                  <SidebarMenuItem key={item.href + item.label}>
                    <SidebarMenuButton
                      asChild
                      isActive={isActive}
                      data-testid={`link-sidebar-${item.label.toLowerCase().replace(/\s+/g, "-")}`}
                    >
                      <Link href={item.href}>
                        <Icon className="w-4 h-4" />
                        <span className="flex-1">{item.label}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        )}
      </SidebarGroup>
    );
  };

  const isEmployeeRole = ["admin","manager","agent"].includes(role);

  // Agent daily work includes their VT if permitted
  const agentDailyWork = useMemo(
    () => [...filterByRole(dailyWorkItems, role), ...filteredAgentTools],
    [role, filteredAgentTools]
  );

  useEffect(()=>{
    const close=(event:Event)=>{
      document.querySelectorAll<HTMLDetailsElement>(".liberty-top details[open]").forEach(panel=>{
        if(panel.matches(".liberty-utilities") && !window.matchMedia("(max-width: 1023px)").matches)return;
        if(event instanceof KeyboardEvent){
          if(event.key!=="Escape") return;
          panel.querySelector("summary")?.focus();
        }else if(event.target instanceof Node && panel.contains(event.target))return;
        panel.open=false;
      });
    };
    document.addEventListener("pointerdown",close);
    document.addEventListener("keydown",close);
    return ()=>{document.removeEventListener("pointerdown",close);document.removeEventListener("keydown",close)};
  },[]);
  useEffect(()=>{
    const main=document.getElementById("liberty-main");
    if(main && !document.querySelector('[role="dialog"]')){
      main.scrollTop=0;
      // Moving between pages puts focus on the new page. A fresh load keeps the skip link as the first stop.
      if(workspaceOpened)main.focus({preventScroll:true});
      workspaceOpened=true;
    }
  },[location]);
  useWorkspaceViewport(isEmployeeCrm);
  useTouchLayout(isEmployeeCrm);
  useTruncationTitle();
  if (mobileDestination?.kind === "choose") {
    return <MobileDestinationNotice destination={mobileDestination} onOpenDesktop={() => {
      localStorage.setItem("prefer_desktop", "true");
      setDesktopChoiceVersion((version) => version + 1);
    }} />;
  }

  return (
    <EmployeeCrmProvider enabled={isEmployeeCrm}>
    <SidebarProvider mobileBreakpoint={isEmployeeRole?1024:768} style={style as React.CSSProperties}>
      <div data-workspace={isEmployeeCrm || undefined} className={`flex h-dvh w-full${isEmployeeCrm || role==="merchant" ? " crm-theme" : ""}`}>
        <a className="liberty-skip" href="#liberty-main">Skip to workspace</a>
        <Sidebar className={isEmployeeRole?"liberty-rail":undefined}>
          <SidebarHeader className="p-4 border-b">
            <Link href={isEmployeeRole ? (role==="agent"?"/dashboard/my-day":"/dashboard") : "/"} data-testid="link-sidebar-logo">
              <img src={logoBlue} alt="Liberty Bancard" className="h-8 w-auto dark:hidden" data-testid="img-sidebar-logo-light" />
              <img src={logoWhite} alt="Liberty Bancard" className="hidden h-8 w-auto dark:block" data-testid="img-sidebar-logo-dark" />
            </Link>
          </SidebarHeader>

          <SidebarContent>
            {isEmployeeRole ? <LibertyNavigation role={role} sms={smsUnreadCount} overdue={overdueTaskCount} inboxLoading={inboxAttention.isLoading} inboxHref={inboxAttention.data?.href??"/dashboard/comms-hub?channel=all&filter=unread"}/> : (
              // Merchants are kept inside their portal, so the menu holds its sections and nothing that would send them back.
              role === "merchant" ? <PortalSidebar /> : <>
                {renderGroup("Your account", merchantOpsItems)}
                {renderResourcesGroup()}
              </>
            )}

            {/* Legacy and advanced entrances: shown only with the developer tools setting on. Their addresses always work. */}
            {isPrivileged && developerTools && (
              <>
                {renderGroup("LEGACY: DAILY WORK", dailyWorkItems)}
                {renderGroup("LEGACY: MERCHANT OPS", merchantOpsItems)}
                {renderGroup("LEGACY: OUTBOUND", outboundItems)}
                {renderGroup("LEGACY: REPORTS", reportsSettingsItems)}
                {renderPartnersGroup()}
                {renderResourcesGroup()}
                {renderGroup("LEAD ENGINE", devModeLeadEngineItems)}
                {renderGroup("AUTOMATION", devModeAutomationItems)}
                {renderGroup("GROWTH & PARTNERS", devModeGrowthItems)}
                {renderGroup("SYSTEM", devModeSystemItems)}
              </>
            )}
          </SidebarContent>

          <SidebarFooter className="p-3 border-t max-h-[32dvh] overflow-y-auto">
            <div className="flex items-center gap-3 px-2 mb-3">
              <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold text-sm">
                {user?.firstName?.[0] || "U"}
              </div>
              <div className="overflow-hidden flex-1">
                <div className="text-sm font-medium truncate" data-testid="text-user-name">
                  {user?.firstName} {user?.lastName}
                </div>
                <div className="text-xs text-muted-foreground truncate" data-testid="text-user-email">
                  {user?.email}
                </div>
              </div>
            </div>

            <SidebarMenu>
              {["admin", "manager", "agent"].includes(role) && (
                <SidebarMenuItem>
                  <SidebarMenuButton onClick={openTour} data-testid="button-sidebar-replay-tour">
                    <HelpCircle className="w-4 h-4" />
                    <span>Replay tour</span>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              <SidebarMenuItem>
                <SidebarMenuButton onClick={() => logout()} data-testid="button-logout">
                  <LogOut className="w-4 h-4" />
                  <span>Sign out</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
        </Sidebar>

        {isEmployeeRole && compactNavigation==="rail" && <MobileDock role={role}/>}
        <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
          <header className="liberty-top min-h-14 shrink-0 bg-background border-b flex flex-wrap items-center justify-between gap-2 sm:gap-4 px-3 py-2 lg:h-14 lg:flex-nowrap sm:px-6 lg:py-0 sticky top-0 z-50">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {!(role === "merchant" && isMobile) && <SidebarTrigger data-testid="button-sidebar-toggle" className="shrink-0" />}
              {isEmployeeRole && <Link href={role==="agent"?"/dashboard/my-day":"/dashboard"} className="liberty-mobile-logo">
                <img src={logoBlue} alt="Liberty Bancard" className="dark:hidden"/>
                <img src={logoWhite} alt="Liberty Bancard" className="hidden dark:block"/>
              </Link>}
              <WorkspaceTitle role={role} location={location} search={layoutSearch} fallbackLabel={currentLabel} className="font-display font-semibold text-base sm:text-lg truncate" />
            </div>
            <div className="flex w-full flex-wrap items-center justify-between gap-1 lg:w-auto lg:flex-nowrap sm:gap-2 min-w-0">
              {isMobile && !isEmployeeRole && role!=="merchant" && mobileDesktopOptOut && (
                <Button variant="ghost" className="h-11 w-11 shrink-0 p-0" aria-label="Use mobile layout" title="Use mobile layout" data-testid="button-use-mobile-layout"
                  onClick={() => { localStorage.removeItem("prefer_desktop"); window.location.reload(); }}>
                  <Smartphone className="h-4 w-4" />
                </Button>
              )}
              {isEmployeeRole && <div className="liberty-search min-w-0">
                <UniversalSearch key={user?.id} />
              </div>}
              <div className={`flex items-center gap-1 sm:gap-2 shrink-0${role === "merchant" ? " ml-auto" : ""}`}>
                {/* #348 — Online/offline badge */}
                {!isOnline && (
                  <span
                    className="inline-flex items-center gap-1 text-xs text-destructive font-medium shrink-0"
                    data-testid="badge-offline"
                    title="You are offline"
                  >
                    <WifiOff className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Offline</span>
                  </span>
                )}
                <GhlNoticeDot notice={ghlNotice} path={location} />
                {/* Merchants have no notifications page or CRM email: both would only send them back to their portal. */}
                {role !== "merchant" && <Link
                  href="/dashboard/notifications"
                  className="relative inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring hover:bg-accent hover:text-accent-foreground h-9 w-9"
                  aria-label={notificationsUnreadCount===null ? (notifCountDataFailed ? "Notifications, count unavailable" : "Notifications") : `Notifications (${notificationsUnreadCount} need action)`}
                  data-testid="button-topbar-notifications"
                >
                  <Bell className="w-4 h-4" />
                  {notificationsUnreadCount !== null && notificationsUnreadCount > 0 && (
                    <span
                      className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-xs font-medium text-destructive-foreground"
                      data-testid="badge-topbar-notifications"
                    >
                      {notificationsUnreadCount > 99 ? "99+" : notificationsUnreadCount}
                    </span>
                  )}
                </Link>}
                <HeaderUtilities compact={compactHeader} persistent={isEmployeeRole?<DashboardDataAgent/>:null}>
                {isEmployeeRole && <Button size="icon" variant="ghost" className="liberty-menu-only" onClick={() => window.dispatchEvent(new Event(OPEN_DATA_AGENT))} aria-label="Ask about your data" data-testid="button-menu-data-agent">
                  <ChartColumn className="w-4 h-4" />
                </Button>}
                <ThemeToggle />
                {["admin", "manager", "agent"].includes(role) && (
                  <WorkflowHelp role={role} openTour={openTour}/>
                )}
                {role !== "merchant" && <Button size="icon" variant="ghost" onClick={() => setEmailOpen(true)} aria-label="Compose email" data-testid="button-compose-email">
                  <Mail className="w-4 h-4" />
                </Button>}
                {["admin", "manager", "agent"].includes(role) && (
                  <Button
                    size="icon"
                    variant={aiChatOpen ? "default" : "ghost"}
                    onClick={(event) => { setAiChatOpen(o => !o); if (!compactHeader) return;
                      // The menu closes, so focus moves to the panel instead of being lost with the hidden button.
                      event.currentTarget.closest("details")?.removeAttribute("open");
                      requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-testid=button-internal-chat-close]")?.focus());
                    }}
                    aria-label={aiChatOpen ? "Close AI assistant" : "Open AI assistant"}
                    data-testid="button-ai-assistant-toggle"
                  >
                    <Bot className="w-4 h-4" />
                  </Button>
                )}
                </HeaderUtilities>
                {isEmployeeRole && <details className="relative liberty-create">
                  <summary className="cursor-pointer list-none rounded-md bg-primary text-primary-foreground px-4 py-2.5 text-sm font-semibold" aria-label="New">+<span> New</span></summary>
                  <div className="absolute right-0 top-full mt-2 w-52 rounded-lg border bg-popover p-1 shadow-lg">
                    {([["Task","tasks-appointments?tab=tasks&create=task"],["Contact","contacts-leads?tab=people&create=contact"],["Deal","pipeline?create=deal"]]).map(([name,to])=>
                      <Link key={name} className="block rounded p-3 text-sm hover:bg-muted" href={"/dashboard/"+to} onClick={e=>e.currentTarget.closest("details")?.removeAttribute("open")}>{name}</Link>)}
                  </div>
                </details>}
              </div>
            </div>
          </header>
          <EmailComposer open={emailOpen} onClose={() => setEmailOpen(false)} />
          {isEmployeeRole && location!=="/dashboard" && <WorkspaceTabs role={role}/>}
          <div className="relative flex flex-1 overflow-hidden min-h-0">
            <main tabIndex={-1} id="liberty-main" data-page-width={isEmployeeCrm ? (isWidePage(location, layoutSearch) ? "wide" : "standard") : undefined} className={`flex-1 overflow-y-auto overflow-x-hidden${isEmployeeCrm ? "" : " max-w-[1600px]"} mx-auto w-full${isContactRecordRoute || isPeopleRoute || location === "/dashboard/reporting" ? "" : " p-3 sm:p-6"}`} data-testid="dashboard-main" style={{ scrollPaddingBottom: "5rem", paddingBottom: "4rem" }}>
          <div className="liberty-alerts" aria-label="Account notices"><GhlAlertBanner notice={ghlNotice} path={location} /></div>
              {isEmployeeRole && <div className="mb-3 empty:hidden"><CrmProtectionAlert /></div>}
              <ErrorBoundary key={location}>
                {children}
              </ErrorBoundary>
            </main>
            {aiChatOpen && (
              <InternalSidebarChat
                collapsed={false}
                onToggle={() => { setAiChatOpen(false); if (compactHeader) document.querySelector<HTMLElement>(".liberty-utilities summary")?.focus(); }}
              />
            )}
          </div>
          {isEmployeeRole && compactNavigation==="dock" && <MobileDock role={role}/>}
          {user?.role === "merchant" && isMobile && <PortalDock />}
        </div>
      </div>
    </SidebarProvider>
    </EmployeeCrmProvider>
  );
}
