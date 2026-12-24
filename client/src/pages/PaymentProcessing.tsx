import { useLocation } from "wouter";
import { Phone } from "lucide-react";
import { SEO } from "@/components/SEO";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { MerchantOfferHero } from "@/components/public/MerchantOfferHero";
import { OverviewPageView } from "@/components/public/OverviewPageView";
import { GeneralInquiryForm } from "@/components/intake/GeneralInquiryForm";
import { trackPhoneCallClick } from "@/lib/analytics";
import { PHONE_NUMBER, PHONE_TEL } from "@/lib/constants";
import { RESTAURANT_REVIEW_PAGE, PAYMENT_PROCESSING_PAGE } from "@shared/public-overview-pages";

/** Overview page; copy lives in shared/public-overview-pages.ts and is shared with the server renderer. */
export default function PaymentProcessing() {
  const [location] = useLocation();
  const restaurant = location === RESTAURANT_REVIEW_PAGE.path;
  const page = restaurant ? RESTAURANT_REVIEW_PAGE : PAYMENT_PROCESSING_PAGE;
  return (
    <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO
        title={page.shortTitle}
        description={page.description}
        path={page.path}
        keywords={page.keywords}
        breadcrumbs={[{ name: page.breadcrumbLabel, path: page.path }]}
      />
      <Navbar />
      <main className="marketing-surface flex-grow pt-[var(--public-header-height)] md:pt-24 dock-clearance-main md:pb-0">
        <OverviewPageView page={page} hero={!restaurant ? (
          <MerchantOfferHero heading={page.h1} intro={page.intro}>
            <GeneralInquiryForm key={page.path} variant="processing-quote" />
          </MerchantOfferHero>
        ) : undefined} heroAside={
          <div id={restaurant ? "restaurant-review" : undefined} className="scroll-mt-28 min-w-0 rounded-[var(--public-radius-card,1rem)] border-t-4 border-primary">
            <GeneralInquiryForm key={page.path} restaurant={restaurant} variant="processing-quote" />
            <a
              href={PHONE_TEL}
              onClick={() => { void trackPhoneCallClick({ sourcePage: page.path }); }}
              className="public-tap mt-1 inline-flex items-center gap-2 px-2 text-sm font-semibold text-primary underline underline-offset-4"
            >
              <Phone size={16} aria-hidden="true" /> Call {PHONE_NUMBER}
            </a>
          </div>
        } />
      </main>
      <Footer />
    </div>
  );
}
