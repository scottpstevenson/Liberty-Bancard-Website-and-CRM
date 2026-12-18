import { resolveMode, blocked } from "@/lib/measurement-mode";
import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "wouter";
import { Shield, X, Settings, Check } from "lucide-react";
import { applyVisitorMode, getStoredCookieConsent, saveCookieConsent, type CookieConsentPreferences } from "@/lib/tracking";
import { setPublicOverlayFlag } from "@/lib/public-overlay";

export function CookieConsent() {
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<CookieConsentPreferences>(() => getStoredCookieConsent().preferences);

  const [automatic, setAutomatic] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let alive = true;
    let generation = 0;
    const refresh = async () => {
      const current = ++generation;
      const mode = await resolveMode();
      if (!alive || current !== generation) return;
      const stored = applyVisitorMode(mode);
      setAutomatic(stored.automatic);
      setPrefs(stored.preferences);
      const update = stored.preferences.marketing && (stored.preferences.adsWebsiteMeasurement === undefined || stored.preferences.adsMeasurement === undefined);
      setShowPrefs(update);
      setVisible(!stored.level || update);
      setReady(true);
    };
    const sync = (e: StorageEvent) => {
      if (!e.key || e.key === "lb_cookie_prefs" || e.key === "lb_cookie_consent") {
        applyVisitorMode(blocked() ? "blocked" : "opt-in");
        void refresh();
      }
    };
    void refresh();
    window.addEventListener("storage", sync);
    return () => { alive = false; window.removeEventListener("storage", sync); };
  }, []);

  useEffect(() => {
    const open = () => {
      if (!automatic) setPrefs(getStoredCookieConsent().preferences);
      setShowPrefs(true);
      setVisible(true);
    };
    window.addEventListener("lb:open-cookie-preferences", open);
    return () => window.removeEventListener("lb:open-cookie-preferences", open);
  }, [automatic]);

  // Consent takes precedence over the third-party chat launcher so its greeting
  // can never sit on top of Reject / Accept / Manage.
  useEffect(() => {
    setPublicOverlayFlag("consent", visible);
    return () => setPublicOverlayFlag("consent", false);
  }, [visible]);

  if (!visible || !ready) return null;

  const acceptAll = () => {
    const all = { necessary: true, analytics: true, marketing: true, functional: true, adsWebsiteMeasurement: true, adsMeasurement: true };
    saveCookieConsent("all", all);
    setAutomatic(false);
    setVisible(false);
  };

  const rejectNonEssential = () => {
    const essential = { necessary: true, analytics: false, marketing: false, functional: false };
    saveCookieConsent("essential", essential);
    setAutomatic(false);
    setVisible(false);
  };

  const savePrefs = () => {
    saveCookieConsent("custom", { ...prefs, necessary: true });
    setAutomatic(false);
    setVisible(false);
  };

  const togglePref = (key: keyof CookieConsentPreferences) => {
    if (key === "necessary") return;
    setPrefs((p) => ({ ...p, [key]: !p[key] }));
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-[9999] p-4" data-testid="cookie-consent-banner">
      <Card className="max-w-2xl mx-auto max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 shadow-lg">
        <div className="flex items-start gap-3">
          <Shield className="w-5 h-5 text-primary mt-0.5 shrink-0" />
          <div className="flex-1 space-y-3">
            {blocked() ? (
              <p className="text-sm">Your browser’s privacy signal is active. Optional tracking is off.</p>
            ) : !showPrefs ? (
              <>
                <div>
                  <p className="text-sm font-medium text-foreground mb-1">Privacy choices</p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {automatic
                      ? "Google Analytics, Google Ads and Meta measure visits and form submissions unless you opt out. "
                      : "Allow Google Analytics, Google Ads and Meta to measure visits and form submissions? "}
                    Accept All also allows reviewed campaign outcomes and ad click IDs to be shared with Google.{" "}
                    <a href="https://db-ip.com" rel="noreferrer" target="_blank" className="underline">IP location by DB-IP</a>{" | "}
                    <Link href="/privacy-policy" className="underline">Privacy Policy</Link>{" | "}
                    <Link href="/cookie-policy" className="underline">Cookie Policy</Link>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-11" size="sm" onClick={acceptAll} data-testid="button-cookie-accept">
                    Accept All
                  </Button>
                  <Button className="min-h-11" size="sm" variant="outline" onClick={rejectNonEssential} data-testid="button-cookie-reject">
                    {automatic ? "Opt out" : "Reject Non-Essential"}
                  </Button>
                  <Button className="min-h-11" size="sm" variant="ghost" onClick={() => setShowPrefs(true)} data-testid="button-cookie-manage">
                    <Settings className="w-3.5 h-3.5 mr-1" />
                    Preferences
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground">Cookie Preferences</p>
                <div className="space-y-2">
                  {([
                    { key: "necessary" as const, label: "Strictly Necessary", desc: "Required for the website to function. Cannot be disabled.", locked: true },
                    { key: "functional" as const, label: "Functional", desc: "Enable enhanced functionality and personalization.", locked: false },
                    { key: "analytics" as const, label: "Analytics", desc: "Help us understand how visitors interact with our website.", locked: false },
                    { key: "marketing" as const, label: "Marketing", desc: "Used to deliver relevant advertisements and track campaigns.", locked: false },
                    { key: "adsWebsiteMeasurement" as const, label: "Google website conversion measurement", desc: "With Marketing enabled, allow Google to use ad click identifiers and actions such as submitting an inquiry to measure ads. This tag does not send the contact details you enter.", locked: false },
                    { key: "adsMeasurement" as const, label: "Google campaign outcomes", desc: "With Marketing enabled, allow Liberty to share ad click identifiers and reviewed CRM outcomes with Google to measure campaigns. No names, emails or phone numbers are shared.", locked: false },
                  ]).map((item) => (
                    <label
                      key={item.key}
                      className="flex min-h-11 items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                    >
                      <button type="button" role="switch" aria-label={item.label} aria-checked={prefs[item.key] === true} disabled={item.locked}
                        className={`shrink-0 w-8 h-5 rounded-full relative transition-colors ${prefs[item.key] ? "bg-primary" : "bg-muted"} ${item.locked ? "opacity-60" : ""}`}
                        onClick={(e) => { e.preventDefault(); if (!item.locked) togglePref(item.key); }}
                      >
                        <span className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${prefs[item.key] ? "translate-x-3.5" : "translate-x-0.5"}`} />
                      </button>
                      <div className="flex-1">
                        <span className="text-xs font-medium text-foreground">{item.label}</span>
                        <span className="text-xs text-muted-foreground ml-1">- {item.desc}</span>
                      </div>
                    </label>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Button className="min-h-11" size="sm" onClick={savePrefs} data-testid="button-cookie-save-prefs">
                    <Check className="w-3.5 h-3.5 mr-1" />
                    Save Preferences
                  </Button>
                  <Button className="min-h-11" size="sm" variant="ghost" onClick={() => setShowPrefs(false)}>
                    Back
                  </Button>
                </div>
              </>
            )}
          </div>
          <button onClick={rejectNonEssential} className="text-muted-foreground hover:text-foreground -m-2 flex min-h-11 min-w-11 items-center justify-center" aria-label="Close and reject non-essential cookies" data-testid="button-cookie-close">
            <X className="w-4 h-4" />
          </button>
        </div>
      </Card>
    </div>
  );
}
