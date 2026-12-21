import { useLocation } from "wouter";
import { Phone, Check } from "lucide-react";
import logo from "@/assets/logo-blue-420.png";
import { CookieConsent } from "@/components/CookieConsent";
import { SEO } from "@/components/SEO";
import { TerminalInquiryForm } from "@/components/intake/TerminalInquiryForm";
import { trackPhoneCallClick } from "@/lib/analytics";
import { PHONE_NUMBER, PHONE_TEL } from "@/lib/constants";
import { SEO_ROUTE_DEFAULTS } from "@shared/seo-routes";
import { PUBLIC_FOOTER_ISO_DISCLOSURE } from "@shared/public-footer-links";
import { FOOTER_COMPLIANCE, FOOTER_DISCLAIMER } from "@shared/public-disclosures";
import "./terminal-offer.css";

export default function TerminalOffer() {
  const [path] = useLocation();
  const auto = path === "/offers/auto-repair";
  const industry = auto ? "auto-repair" : "restaurants";
  const meta = SEO_ROUTE_DEFAULTS[path];
  const benefits = auto ? [
    ["Parts deposits", "Ask about collecting a deposit before ordering parts."],
    ["Payment at pickup", "Compare the card costs on a typical repair invoice."],
    ["Shop software", "Check whether your current invoicing setup works with the terminal."],
  ] : [
    ["Tableside payments", "Explore handheld options for taking payments at the table."],
    ["Tips and split checks", "Walk through a busy dinner shift with our team."],
    ["Your current POS", "Confirm compatibility before changing how you close out a check."],
  ];
  return (
    <div className="terminal-page font-body">
      <SEO title={meta.title.split(" | ")[0]} description={meta.description} path={path} noindex />
      <a href="#quote" className="sr-only focus:not-sr-only">Skip to quote</a>
      <header className="offer-width flex items-center justify-between gap-2 py-2 md:py-4">
        <a href="/" className="flex min-h-11 items-center"><img src={logo} alt="Liberty Bancard" width={174} height={37} className="w-[clamp(126px,37vw,185px)]" /></a>
        <a href={PHONE_TEL} onClick={() => void trackPhoneCallClick({sourcePage:path})} className="flex min-h-11 items-center gap-2 text-sm font-semibold md:text-base">
          <Phone size={17} aria-hidden="true" />{PHONE_NUMBER}
        </a>
      </header>
      <main>
        <div className="offer-pair">
          <section className="offer-hero">
            <img src={`/images/public/offer-${industry}.webp`} alt={auto ? "A customer tapping a card at a repair shop" : "A guest paying at the table"} width={1122} height={1402} fetchPriority="high" />
            <div className="offer-copy">
              <p className="offer-kicker">Florida {auto ? "auto repair" : "restaurants"}</p>
              <h1>A free terminal<br />for your {auto ? "shop" : "restaurant"}.</h1>
              <p className="mt-3 max-w-md text-base leading-snug text-white md:text-lg">{auto ? "Take a deposit on parts and settle the balance when the driver picks up the keys." : "Take payments where your guests are, from the lunch counter to the last table of the night."}</p>
            </div>
          </section>
          <section id="quote" aria-label="Free terminal quote">
            <CookieConsent inline />
            <TerminalInquiryForm key={path} offer="free-terminal" industry={industry} />
          </section>
        </div>
        <div className="offer-width">

          <section className="py-8 md:py-12">
            <h2 className="font-serif text-3xl font-bold tracking-tight">What we’ll cover in your quote</h2>
            <div className="mt-6 grid gap-6 md:grid-cols-3">
              {benefits.map(([title, description]) => <div key={title} className="flex items-start gap-3">
                <Check aria-hidden="true" className="mt-1 shrink-0 text-[#b41b39]" size={20}/>
                <div><h3 className="text-lg font-semibold">{title}</h3><p className="mt-1 leading-relaxed text-slate-600">{description}</p></div>
              </div>)}
            </div>
          </section>
          <section id="conditions" className="border-t border-slate-200 py-7 text-sm leading-relaxed text-slate-600">
            <h2 className="mb-2 text-base font-bold text-[#0a2051]">Free terminal program terms</h2>
            Equipment is subject to availability, approval and account activation. Maintain processing for the agreed term and meet monthly volume minimums. The provider retains ownership unless agreed otherwise. Return equipment in good condition within 30 days of closure. Minimum, non-use, early termination, damage or non-return fees may apply. <a href="/terms">Full terms</a>
          </section>
        </div>
      </main>
      <footer className="bg-[#081b45] py-7 text-white">
        <div className="offer-width space-y-3 text-xs leading-relaxed text-blue-100">
          <div className="flex flex-wrap items-center gap-x-5 text-sm text-white">
            <p>© {new Date().getFullYear()} Liberty Bancard</p>
            <a href="/privacy-policy">Privacy policy</a>
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent("lb:open-cookie-preferences"))}>Cookie preferences</button>
            <a href="/do-not-sell">Do Not Sell or Share My Personal Information</a>
          </div>
          <p>{PUBLIC_FOOTER_ISO_DISCLOSURE}</p><p>{FOOTER_DISCLAIMER}</p><p>{FOOTER_COMPLIANCE}</p>
        </div>
      </footer>
    </div>
  );
}
