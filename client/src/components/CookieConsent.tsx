import { resolveMode, blocked } from "@/lib/measurement-mode";
import { useLocation } from "wouter";
import { useState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Link } from "wouter";
import { Shield, X, Settings, Check } from "lucide-react";
import { chatPageAllowed, applyVisitorMode, getStoredCookieConsent, saveCookieConsent, type CookieConsentPreferences } from "@/lib/tracking";
import { setPublicOverlayFlag } from "@/lib/public-overlay";

export function CookieConsent({ inline = false }: { inline?: boolean } = {}) {
  const [location] = useLocation();
  const [visible, setVisible] = useState(false);
  const [details, setDetails] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [prefs, setPrefs] = useState<CookieConsentPreferences>(() => getStoredCookieConsent().preferences);

  const [chat, setChat] = useState(false);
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
      setChat(stored.preferences.chatAttribution === true);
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
    const saved = (event: Event) => {
      ++generation;
      const choice = (event as CustomEvent<CookieConsentPreferences>).detail;
      setPrefs(choice);
      setAutomatic(false);
      setChat(!!(choice.functional && choice.marketing && choice.chatAttribution));
      setVisible(false);
      setReady(true);
    };
    void refresh();
    window.addEventListener("lb:choice-saved", saved);
    window.addEventListener("storage", sync);
    return () => {
      alive = false;
      window.removeEventListener("storage", sync);
      window.removeEventListener("lb:choice-saved", saved);
    };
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

  useEffect(() => {
    if (!ready) return;
    const loaded = document.getElementById("lb-highlevel-chat");
    // HighLevel also creates an attribution session and has no teardown API.
    if (!chat || blocked()) {
      if (loaded && !getStoredCookieConsent().preferences.chatAttribution) window.location.reload();
      return;
    }
    if (loaded || !document.querySelector('meta[name="liberty-chat"]') ||
        !chatPageAllowed()) return;
    const script = document.createElement("script");
    script.id = "lb-highlevel-chat";
    script.src = "https://widgets.leadconnectorhq.com/loader.js";
    script.dataset.resourcesUrl = "https://widgets.leadconnectorhq.com/chat-widget/loader.js";
    script.dataset.widgetId = "6a652f1fc4dda61f3fbae5f8";
    script.dataset.source = "WEB_USER";
    script.referrerPolicy = "no-referrer";
    document.body.appendChild(script);
  }, [chat, ready, location]);

  // The box floats over the page, so a field that gets focus underneath it is moved clear of it.
  const box = useRef<HTMLDivElement>(null);
  const floating = visible && ready && !inline;
  useEffect(() => {
    if (!floating) return;
    const clear = () => {
      const field = document.activeElement, card = box.current?.firstElementChild;
      if (!field || !card || card.contains(field) || field.closest('[role="dialog"]')) return;
      const under = card.getBoundingClientRect(), at = field.getBoundingClientRect();
      // Focus falls back to <body> when a button is disabled while a form sends. That, or any region too tall to fit
      // above the box, is not a field to reveal: scrolling to its end would throw the visitor to the page footer.
      if (field === document.body || at.height > under.top) return;
      const covered = at.bottom > under.top && at.top < under.bottom && at.right > under.left && at.left < under.right;
      if (covered) window.scrollBy({ top: at.bottom - under.top + 16, behavior: "instant" });
    };
    // Once after the browser's own scroll to the field, and again when a phone keyboard has finished opening.
    let timer = 0;
    const later = () => {
      requestAnimationFrame(clear);
      window.clearTimeout(timer);
      timer = window.setTimeout(clear, 350);
    };
    document.addEventListener("focusin", later);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("focusin", later);
    };
  }, [floating]);

  // Pages with their own bar at the bottom, and the end of every page, stay clear of this one.
  useEffect(() => {
    const root = document.documentElement, bar = box.current;
    if (!floating || !bar) return;
    const measure = () => root.style.setProperty("--consent-height", `${bar.offsetHeight}px`);
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(bar);
    return () => { watch.disconnect(); root.style.removeProperty("--consent-height"); };
  }, [floating]);

  if (!visible || !ready) return null;

  const slim = !showPrefs;

  const acceptAll = () => {
    const all = { metaServer: true, necessary: true, analytics: true, marketing: true, functional: true, chatAttribution: true, adsWebsiteMeasurement: true, adsMeasurement: true };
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
    setPrefs((p) => {
      const next = { ...p, [key]: !p[key] };
      if (!next.marketing) next.metaServer = next.adsMeasurement = next.adsWebsiteMeasurement = false;
      if (key === "functional") next.chatAttribution = next.functional;
      if (!next.marketing) next.functional = next.chatAttribution = false;
      return next;
    });
  };

  return (
    // A slim bar along the bottom, so it never stands in front of a price or a form. Preferences open a taller card.
    <div ref={box} className={slim ? inline ? "offer-privacy" : "fixed inset-x-0 bottom-0 z-[9999] max-h-[70dvh] overflow-y-auto border-t bg-card shadow-lg max-sm:pb-[env(safe-area-inset-bottom)]"
      : "fixed bottom-0 left-0 right-0 z-[9999] p-4 max-sm:p-2 max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))]"} data-compact={!showPrefs && !blocked()} data-testid="cookie-consent-banner">
      <Card className={slim && !inline ? "relative mx-auto max-w-7xl rounded-none border-0 bg-transparent px-4 py-2 pr-12 shadow-none max-sm:px-3" : "relative max-w-2xl mx-auto max-h-[calc(100dvh-2rem)] overflow-y-auto p-4 shadow-lg max-sm:p-3"}>
        <div className="flex items-start gap-3">
          {!slim && <Shield className="mt-0.5 h-5 w-5 shrink-0 text-primary max-sm:hidden" aria-hidden="true" />}
          <div className={slim && !inline ? "min-w-0 flex-1 gap-x-6 sm:flex sm:items-center" : "flex-1 min-w-0 space-y-3 max-sm:space-y-2"}>
            {blocked() ? (
              <p className="text-sm pr-9">Your browser’s privacy signal is active. Optional tracking is off.</p>
            ) : !showPrefs ? (
              <>
                <div className="min-w-0 flex-1">
                  <div className={inline ? "pr-6 text-[13px] leading-[1.4]" : "text-xs leading-4 sm:text-sm sm:leading-5"}>
                    {automatic ? "Google and Meta measure visits and forms unless you opt out." : "Allow Google and Meta to measure visits and forms?"}{" "}Accept All adds chat and Google and Meta data sharing.{" "}
                    <button type="button" className="relative !min-h-0 font-medium underline after:absolute after:-inset-x-2 after:-inset-y-3" aria-expanded={details}
                      aria-controls="privacy-disclosure" onClick={() => setDetails(!details)}>
                      {details ? "Less" : "Details"}
                    </button>
                  </div>
                  <p id="privacy-disclosure" className={`text-xs text-muted-foreground leading-relaxed ${details ? "mb-2 mt-1" : "hidden"}`}>
                    {automatic
                      ? "Google Analytics, Google Ads and Meta measure visits and form submissions unless you opt out. "
                      : "Allow Google Analytics, Google Ads and Meta to measure visits and form submissions? "}
                    Accept All enables Meta server measurement with browser and click IDs and browser type. It also enables HighLevel chat and its visit tracking, and lets Liberty share ad click IDs and reviewed campaign outcomes with Google. Change your choice anytime in Cookie preferences.{" "}
                    <a href="https://db-ip.com" rel="noreferrer" target="_blank" className="underline">IP location by DB-IP</a>{" | "}
                    <Link href="/privacy-policy" className="underline">Privacy Policy</Link>{" | "}
                    <Link href="/cookie-policy" className="underline">Cookie Policy</Link>
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2 max-sm:mt-1.5 max-sm:grid max-sm:grid-cols-[1fr_1fr_auto] max-sm:gap-1">
                  <Button className="min-h-11 max-sm:px-1" size="sm" onClick={acceptAll} data-testid="button-cookie-accept">
                    Accept All
                  </Button>
                  <Button className="min-h-11 max-sm:px-1 max-sm:whitespace-normal max-sm:leading-4" size="sm" onClick={rejectNonEssential} data-testid="button-cookie-reject">
                    {automatic ? "Opt out" : "Reject Non-Essential"}
                  </Button>
                  <Button className="min-h-11 max-sm:px-2" size="sm" variant="ghost" onClick={() => setShowPrefs(true)} data-testid="button-cookie-manage">
                    <Settings className="w-3.5 h-3.5 mr-1 max-sm:hidden" />
                    Preferences
                  </Button>
                </div>
              </>
            ) : (
              <>
                <p className="text-sm font-medium text-foreground pr-9">Cookie Preferences</p>
                <div className="space-y-2">
                  {([
                    { key: "necessary" as const, label: "Strictly Necessary", desc: "Required for the website to function. Cannot be disabled.", locked: true },
                    { key: "functional" as const, label: "Functional", desc: "Enable HighLevel chat and its location and campaign tracking. Requires Marketing. Withdrawing chat permission reloads this page.", locked: false },
                    { key: "analytics" as const, label: "Analytics", desc: "Help us understand how visitors interact with our website.", locked: false },
                    { key: "marketing" as const, label: "Marketing", desc: "Allow Meta Pixel to measure visits and leads. Google Ads and chat have additional controls.", locked: false },
                    { key: "metaServer" as const, label: "Meta server measurement", desc: "With Marketing, share public page visits and saved quote, contact, estimate and analysis requests, browser type and Meta browser and click IDs through Liberty’s server.", locked: false },
                    { key: "adsWebsiteMeasurement" as const, label: "Google website conversion measurement", desc: "With Marketing enabled, allow Google to use ad click identifiers and actions such as submitting an inquiry to measure ads. This tag does not send the contact details you enter.", locked: false },
                    { key: "adsMeasurement" as const, label: "Google campaign outcomes", desc: "With Marketing enabled, allow Liberty to share ad click identifiers and reviewed CRM outcomes with Google to measure campaigns. No names, emails or phone numbers are shared.", locked: false },
                  ]).map((item) => (
                    <label
                      key={item.key}
                      className="flex min-h-11 items-center gap-3 p-2 rounded-md hover-elevate cursor-pointer"
                    >
                      <button type="button" role="switch" aria-label={item.label} aria-checked={prefs[item.key] === true} disabled={item.locked || (!prefs.marketing && ["functional", "metaServer", "adsWebsiteMeasurement", "adsMeasurement"].includes(item.key))}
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
                <div className="flex flex-wrap gap-2">
                  <Button className="min-h-11" size="sm" onClick={rejectNonEssential}>Reject Non-Essential</Button>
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
          <button onClick={rejectNonEssential} className="absolute right-0 top-0 text-muted-foreground hover:text-foreground flex min-h-11 min-w-11 items-center justify-center" aria-label="Close and reject non-essential cookies" data-testid="button-cookie-close">
            <X className="w-4 h-4" />
          </button>
        </div>
      </Card>
    </div>
  );
}
