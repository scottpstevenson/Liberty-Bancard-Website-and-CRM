import { useEffect, useState } from "react";
import { apiRequest, protectedContextToken } from "@/lib/queryClient";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { decodeInboxSourcePage, type InboxSourcePage } from "@/lib/inbox-source";
import { inboxSummary, taskSummary } from "@/lib/mobile-more-summary";
import { decodeTaskRows } from "@/lib/task-source";
import type { Task } from "@shared/schema";
import { Switch, Route, useLocation, Redirect } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { RequiredTwoFactorSetup, useRequiredTwoFactorSetup } from "@/components/auth/RequiredTwoFactorSetup";
import { CheckSquare, Home, LayoutList, Loader2, MessageSquare, MoreHorizontal, WifiOff } from "lucide-react";
import { useOfflineQueue } from "@/hooks/use-offline-queue";
import MobileLogin from "./MobileLogin";
import MobileHome from "./MobileHome";
import MobileContacts from "./MobileContacts";
import MobileContactDetail from "./MobileContactDetail";
import MobilePipeline from "./MobilePipeline";
import MobileTasks from "./MobileTasks";
import MobileProfile from "./MobileProfile";
import MobileInbox from "./MobileInbox";
import MobileSequences from "./MobileSequences";
import MobileMore from "./MobileMore";
import MobileOutreach from "./MobileOutreach";
import MobileFieldDay from "./MobileFieldDay";
import MobileMerchants from "./MobileMerchants";
import { PersonAvatar } from "@/components/crm/PersonAvatar";
import {EmployeeCrmProvider} from "@/components/crm/employee-crm-context";

// Pages that already show a prominent profile header — hide the avatar overlay there
const HIDE_AVATAR_PATHS = ["/mobile/profile"];

function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);
  return online;
}

/** The five places staff use most on a phone. Everything else is under More. */
const TABS = [
  { path: "/mobile", label: "Home", icon: Home },
  { path: "/mobile/pipeline", label: "Pipeline", icon: LayoutList },
  { path: "/mobile/tasks", label: "Tasks", icon: CheckSquare },
  { path: "/mobile/inbox", label: "Inbox", icon: MessageSquare },
  { path: "/mobile/more", label: "More", icon: MoreHorizontal },
];

const PAGE_NAMES: Record<string, string> = {
  "/mobile": "Home", "/mobile/login": "Sign in", "/mobile/pipeline": "Pipeline", "/mobile/tasks": "Tasks", "/mobile/inbox": "Inbox", "/mobile/more": "More",
  "/mobile/contacts": "Contacts", "/mobile/merchants": "My merchants", "/mobile/field-day": "Field day", "/mobile/outreach": "Outreach",
  "/mobile/sequences": "Sequences", "/mobile/profile": "Profile",
};
const pageTitle = (path: string) => `${/^\/mobile\/contacts\/./.test(path) ? "Contact" : PAGE_NAMES[path.replace(/\/$/, "")] ?? "Field app"} · Liberty Bancard`;

/** Unread messages and open tasks. A read that failed or is not finished shows no number, never a zero. */
function useTabCounts(): Record<string, { badge: string | null; label: string }> {
  // Same task collection and open-task rule as Home and Tasks.
  const tasks = useCrmQuery<Task[]>({ queryKey: ["/api/tasks"], staleTime: 120_000,
    queryFn: async ({ signal }) => decodeTaskRows(await (await apiRequest("GET", "/api/tasks", undefined, undefined, signal)).json()) });
  const inbox = useCrmQuery<InboxSourcePage>({ queryKey: ["/api/inbox/items", "unread-count", { channel: "all", filter: "unread", limit: 30 }], staleTime: 30_000,
    queryFn: async ({ signal }) => decodeInboxSourcePage(await (await apiRequest("GET", "/api/inbox/items?channel=all&filter=unread&limit=30", undefined, undefined, signal)).json()) });
  return { "/mobile/tasks": taskSummary(tasks), "/mobile/inbox": inboxSummary(inbox) };
}

function BottomNav() {
  const counts = useTabCounts();
  const [location, setLocation] = useLocation();
  const within = (path: string) => location === path || location.startsWith(`${path}/`);
  // Contacts, My merchants, Field day and the rest are opened from More, so More stays marked on them.
  const current = location.replace(/\/$/, "") === "/mobile" ? "/mobile" : TABS.slice(1).find((tab) => within(tab.path))?.path ?? "/mobile/more";

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-50 border-t bg-card px-1.5 pt-1" style={{ paddingBottom: "max(4px, env(safe-area-inset-bottom))" }}>
      <div className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map(({ path, label, icon: Icon }) => (
          <button key={path} type="button" data-testid={`nav-${label.toLowerCase()}`} aria-current={current === path ? "page" : undefined} onClick={() => setLocation(path)}
            className={`flex min-h-[52px] flex-col items-center justify-center gap-[3px] rounded-lg text-xs font-semibold ${current === path ? "text-primary" : "text-muted-foreground"}`}>
            <span className="relative">
              <Icon className="h-5 w-5" strokeWidth={current === path ? 2.4 : 2} aria-hidden="true" />
              {counts[path]?.badge && <span aria-hidden="true" data-testid={`nav-${label.toLowerCase()}-count`} className="num absolute -top-1.5 left-3 min-w-4 rounded-full bg-primary px-1 text-center text-[11px] leading-4 text-primary-foreground">{counts[path].badge}</span>}
            </span>
            {label}{counts[path]?.badge && <span className="sr-only">, {counts[path].label}</span>}
          </button>
        ))}
      </div>
    </nav>
  );
}

/** Fixed avatar button shown in every mobile shell page header — tapping navigates directly to the profile page */
function AvatarOverlay() {
  const { user } = useAuth();
  const [location, setLocation] = useLocation();

  if (!user) return null;

  // Hide on the profile page itself — it already shows the avatar prominently
  if (HIDE_AVATAR_PATHS.some((p) => location === p || location.startsWith(p + "/"))) {
    return null;
  }

  return (
    <button
      data-testid="button-avatar-overlay"
      onClick={() => setLocation("/mobile/profile")}
      aria-label="Your profile"
      className="fixed z-20 flex h-11 w-11 items-center justify-center rounded-full"
      style={{
        top: "calc(env(safe-area-inset-top) + 12px)",
        right: "max(16px, calc((100vw - 448px) / 2 + 16px))",
      }}
    >
      <PersonAvatar name={[user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || ""} />
    </button>
  );
}

function MobileShell() {
  const { user, isLoading } = useAuth();
  const setUpTwoFactor = useRequiredTwoFactorSetup(user);
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!isLoading && !user) {
      setLocation("/mobile/login");
    }
  }, [isLoading, user, setLocation]);

  if (setUpTwoFactor) return <RequiredTwoFactorSetup />;
  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-label="Loading" />
      </div>
    );
  }

  if (!user) return null;
  if(!["admin","manager","agent"].includes(user.role??""))return <div className="crm-theme crm-page" role="alert">
    <h1>This app is for Liberty staff</h1><p>Your account does not open the staff app. <a className="underline" href="/dashboard">Go to your account</a></p>
  </div>;
  return <EmployeeCrmProvider enabled><MobileEmployeeShell key={protectedContextToken()} /></EmployeeCrmProvider>;
}

function MobileEmployeeShell(){
  const online=useOnlineStatus();
  const {queueCount,queueError,reviewCount,retryQueue}=useOfflineQueue();
  return (
    <div
      className="crm-theme min-h-screen bg-background max-w-md mx-auto relative"
      style={{ paddingBottom: "calc(64px + env(safe-area-inset-bottom))" }}
    >
      {(queueError || reviewCount>0 || (online && (queueCount ?? 0)>0)) && <div
        className="bg-amber-50 text-amber-950 text-sm px-3 py-2" role="status">
        <p>{queueError || (reviewCount>0 ? `${reviewCount === 1 ? "1 change" : `${reviewCount} changes`} kept on this phone could not be saved. Check the record before you make the change again.` :
          `${queueCount === 1 ? "1 change is" : `${queueCount} changes are`} kept on this phone and not saved yet.`)}</p>
        <button type="button" data-testid="button-retry-offline-work" className="min-h-11 underline mt-1" onClick={()=>void retryQueue()}>Try saving again</button>
      </div>}
      {!online && (
        <div
          className="bg-amber-50 text-amber-950 text-xs py-1.5 pl-3 pr-16 flex items-center gap-1.5 sticky top-0 z-40"
          data-testid="offline-banner"
        >
          <WifiOff className="w-3 h-3 shrink-0" />
          You are offline. New changes are kept on this phone and saved when you are back online.
          {(queueCount ?? 0) > 0 && (
            <span className="shrink-0 font-semibold">
              {queueCount} waiting
            </span>
          )}
        </div>
      )}

      <Switch>
        <Route path="/mobile" component={MobileHome} />
        <Route path="/mobile/contacts" component={MobileContacts} />
        <Route path="/mobile/contacts/:id" component={MobileContactDetail} />
        <Route path="/mobile/pipeline" component={MobilePipeline} />
        <Route path="/mobile/inbox" component={MobileInbox} />
        <Route path="/mobile/tasks" component={MobileTasks} />
        <Route path="/mobile/profile" component={MobileProfile} />
        <Route path="/mobile/sequences" component={MobileSequences} />
        <Route path="/mobile/more" component={MobileMore} />
        <Route path="/mobile/merchants" component={MobileMerchants} />
        <Route path="/mobile/outreach" component={MobileOutreach} />
        <Route path="/mobile/field-day" component={MobileFieldDay} />
        <Route><Redirect to="/mobile" /></Route>
      </Switch>

      {/* Avatar overlay — floats over every page in the shell */}
      <AvatarOverlay />

      <BottomNav />
    </div>
  );
}

export default function MobileApp() {
  const [location] = useLocation();
  useEffect(() => { document.title = pageTitle(location); }, [location]);

  if (location === "/mobile/login") {
    return <MobileLogin />;
  }

  return <MobileShell />;
}
