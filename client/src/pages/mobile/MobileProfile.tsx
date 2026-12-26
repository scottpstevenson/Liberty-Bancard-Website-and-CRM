import { useState, useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { getCsrfToken } from "@/lib/queryClient";
import { useLocation } from "wouter";
import { PersonAvatar } from "@/components/crm/PersonAvatar";
import { MobileHeader } from "./mobile-parts";
import { LogOut, ExternalLink, Shield, Bell, ChevronRight, Smartphone, Info, BellOff, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { plainLabel } from "@/lib/plain-label";

const ROLE_LABEL: Record<string, string> = { admin: "Administrator", manager: "Manager", agent: "Sales rep" };
type NotifStatus = "default" | "granted" | "denied" | "unsupported";

async function urlBase64ToUint8Array(base64String: string): Promise<Uint8Array> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map((c) => c.charCodeAt(0)));
}

export default function MobileProfile() {
  const { user, logout, isLoggingOut } = useAuth();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [notifStatus, setNotifStatus] = useState<NotifStatus>("default");
  const [subscribing, setSubscribing] = useState(false);

  useEffect(() => {
    if (!("Notification" in window)) {
      setNotifStatus("unsupported");
    } else {
      setNotifStatus(Notification.permission as NotifStatus);
      // Permission stays granted after someone turns alerts off here, so the subscription decides whether they are on.
      if (Notification.permission === "granted" && "serviceWorker" in navigator) {
        void navigator.serviceWorker.getRegistration().then(async (registration) => {
          if (!(await registration?.pushManager?.getSubscription())) setNotifStatus("default");
        }).catch(() => undefined);
      }
    }
  }, []);

  async function handleEnableNotifications() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      toast({ title: "Notifications are not available", description: "This browser cannot show them.", variant: "destructive" });
      return;
    }

    setSubscribing(true);
    try {
      const permission = await Notification.requestPermission();
      setNotifStatus(permission as NotifStatus);

      if (permission !== "granted") {
        toast({ title: "Notifications are blocked", description: "Allow them for this site in your browser settings, then try again.", variant: "destructive" });
        setSubscribing(false);
        return;
      }

      const keyRes = await fetch("/api/push/vapid-public-key", { credentials: "include" });
      if (!keyRes.ok) throw new Error("Notifications are not set up on this server yet.");
      const { publicKey } = await keyRes.json();

      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: await urlBase64ToUint8Array(publicKey),
      });

      const pushHeaders: Record<string, string> = { "Content-Type": "application/json" };
      const csrfPush = getCsrfToken();
      if (csrfPush) pushHeaders["X-CSRF-Token"] = csrfPush;
      const subRes = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: pushHeaders,
        credentials: "include",
        body: JSON.stringify({ subscription }),
      });

      if (!subRes.ok) throw new Error("This phone could not be registered. Try again.");

      toast({ title: "Notifications turned on", description: "You'll be notified of new leads and deal changes." });
    } catch (err: any) {
      console.error("[Push]", err);
      toast({ title: "Notifications not turned on", description: err.message || "Try again.", variant: "destructive" });
    } finally {
      setSubscribing(false);
    }
  }

  async function handleDisableNotifications() {
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        const delHeaders: Record<string, string> = { "Content-Type": "application/json" };
        const csrfDel = getCsrfToken();
        if (csrfDel) delHeaders["X-CSRF-Token"] = csrfDel;
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: delHeaders,
          credentials: "include",
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      setNotifStatus("default");
      toast({ title: "Notifications turned off" });
    } catch (err: any) {
      toast({ title: "Notifications not turned off", description: err.message, variant: "destructive" });
    }
  }

  if (!user) return null;

  const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "Your account";

  return (
    <div>
      <MobileHeader title="Profile" back="More" onBack={() => setLocation("/mobile/more")} />
      <div className="px-4 pt-4">
        <div className="mb-4 flex items-center gap-3">
          <PersonAvatar name={name} />
          <div className="min-w-0">
            <div className="font-semibold" data-testid="text-user-name">{name}</div>
            <div className="break-all text-sm text-muted-foreground" data-testid="text-user-email">{user.email}</div>
            {user.role && <div className="text-xs text-muted-foreground">{ROLE_LABEL[user.role] ?? plainLabel(user.role)}</div>}
          </div>
        </div>
        <div className="bg-card rounded-lg border border-border divide-y divide-border overflow-hidden mb-4">
          <a
            data-testid="link-full-crm"
            href="/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 px-4 py-4 active:bg-muted"
          >
            <ExternalLink className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">Open the full CRM</div>
              <div className="text-xs text-muted-foreground">Opens the desktop view in a new tab</div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </a>

          <a
            data-testid="link-security"
            href="/dashboard/security"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 px-4 py-4 active:bg-muted"
          >
            <Shield className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">Security</div>
              <div className="text-xs text-muted-foreground">Password, two-step sign-in and devices</div>
            </div>
            <ChevronRight className="w-4 h-4 text-muted-foreground" />
          </a>
        </div>

        <div className="bg-card rounded-lg border border-border divide-y divide-border overflow-hidden mb-4">
          <div className="px-4 py-4">
            <div className="flex items-center gap-3">
              {notifStatus === "granted" ? <Bell className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" /> : <BellOff className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-foreground">Notifications on this phone</div>
                <div className="text-xs text-muted-foreground">
                  {notifStatus === "granted"
                    ? "On, for new leads and deal changes"
                    : notifStatus === "denied"
                    ? "Blocked in your browser settings"
                    : notifStatus === "unsupported"
                    ? "Not supported by this browser"
                    : "Off. Turn on to hear about new leads and deal changes."}
                </div>
              </div>
            </div>
            {notifStatus !== "unsupported" && notifStatus !== "denied" && (
              <button
                data-testid="button-enable-notifications"
                onClick={notifStatus === "granted" ? handleDisableNotifications : handleEnableNotifications}
                disabled={subscribing}
                className={`mt-3 min-h-11 w-full py-2 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-colors ${
                  notifStatus === "granted"
                    ? "bg-muted text-foreground"
                    : "bg-primary text-primary-foreground"
                }`}
              >
                {subscribing ? (
                  <><Loader2 className="w-4 h-4 animate-spin" /> Turning on…</>
                ) : notifStatus === "granted" ? (
                  <><BellOff className="w-4 h-4" /> Turn off notifications</>
                ) : (
                  <><Bell className="w-4 h-4" /> Turn on notifications</>
                )}
              </button>
            )}
            {notifStatus === "denied" && (
              <p className="mt-2 text-xs text-red-700 dark:text-red-400">
                Allow notifications for this site in your browser or phone settings.
              </p>
            )}
          </div>
        </div>

        <div className="bg-card rounded-lg border border-border overflow-hidden mb-4">
          <div className="flex items-center gap-3 px-4 py-4 border-b border-border">
            <Smartphone className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">Add to your home screen</div>
              <div className="text-xs text-muted-foreground">Opens like any other app</div>
            </div>
          </div>
          <div className="px-4 py-3 bg-muted">
            <p className="text-xs text-muted-foreground">
              <strong>iPhone:</strong> tap the share icon in Safari, then "Add to Home Screen"
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              <strong>Android:</strong> tap the menu in Chrome, then "Add to Home Screen"
            </p>
          </div>
        </div>

        <div className="bg-card rounded-lg border border-border overflow-hidden mb-6">
          <div className="flex items-center gap-3 px-4 py-4">
            <Info className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="flex-1">
              <div className="text-sm font-medium text-foreground">About</div>
              <div className="text-xs text-muted-foreground">Liberty Bancard Field Sales v1.0</div>
            </div>
          </div>
        </div>

        <button
          data-testid="button-logout"
          onClick={() => logout()}
          disabled={isLoggingOut}
          className="w-full min-h-11 border bg-card text-destructive font-semibold py-3 rounded-lg flex items-center justify-center gap-2 active:bg-muted"
        >
          <LogOut className="w-4 h-4" />
          {isLoggingOut ? "Signing out…" : "Sign out"}
        </button>

      </div>
    </div>
  );
}
