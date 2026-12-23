import type { ReactNode } from "react";
import { ArrowDown, Phone } from "lucide-react";
import { FST_HERO, FST_PATH } from "@shared/free-smart-terminal-content";
import { PHONE_NUMBER, PHONE_TEL } from "@/lib/constants";
import { trackPhoneCallClick } from "@/lib/analytics";
import { trackFreeTerminalEligibilityClick } from "@/lib/tracking";
import "./merchant-offer.css";

export function MerchantOfferHero({ terminal = false, heading, intro, children }: {
  terminal?: boolean; heading: string; intro: string; children: ReactNode;
}) {
  const id = terminal ? "equipment-inquiry" : "processing-inquiry";
  const path = terminal ? FST_PATH : "/payment-processing";
  const action = terminal ? FST_HERO.primaryCta : "Request a quote";
  return (
    <section className="merchant-offer" data-testid={terminal ? "section-terminal-hero" : "section-overview-hero"}>
      <div className="merchant-shell">
        <div className="merchant-message">
          <p className="merchant-label">{terminal ? "Smart terminals" : "Processing cost review"}</p>
          <h1 className="font-display" data-testid={terminal ? "text-terminal-hero-heading" : "text-overview-heading"}>{heading}</h1>
          <p className="merchant-intro" data-testid={terminal ? "text-terminal-hero-sub" : "text-overview-intro"}>{intro}</p>
          {terminal && <p className="merchant-terms" data-testid="text-terminal-offer-note">{FST_HERO.offerNote}</p>}
          <a className="merchant-jump" href={"#" + id} data-testid={terminal ? "link-terminal-primary-cta" : "link-processing-quote"}
            onClick={e => {
              e.preventDefault();
              if (terminal) trackFreeTerminalEligibilityClick({ page: path, ctaLabel: action, offer: "free-terminal" });
              const target = document.getElementById(id);
              target?.focus({ preventScroll: true });
              target?.scrollIntoView({ block: "start" });
            }}>{action}<ArrowDown size={17} aria-hidden /></a>
          <figure>
            <img src={terminal ? "/images/public/merchant-terminal.webp" : "/images/public/merchant-savings.webp"}
              alt={terminal ? "A contactless payment at a shop counter" : "A shop owner reviewing her processing statement"}
              width="1200" height="628" fetchPriority="high" />
            {terminal && <figcaption>Illustration only. Available models vary.</figcaption>}
          </figure>
        </div>
        <div className="merchant-panel" id={id} tabIndex={-1}>
          {children}
          <a className="merchant-phone" href={PHONE_TEL} onClick={() => void trackPhoneCallClick({sourcePage:path})}><Phone size={15} aria-hidden /> Talk to Liberty {PHONE_NUMBER}</a>
        </div>
      </div>
      {!terminal && <div className="merchant-ledger">
        <h2 className="font-display">What’s in your processing bill?</h2>
        <dl>{[
          ["Interchange & network fees", "What goes to card issuers and networks, based on the cards you accept."],
          ["Processor markup", "What your provider adds to each sale. Compare the percentage and the per-transaction charge."],
          ["Monthly costs", "What you pay for equipment, software and account services, even in a slow month."]
        ].map(([term,detail])=><div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}</dl>
        <a href="/upload-statement">Get a free statement review →</a>
      </div>}
    </section>
  );
}
