import { Navbar } from "@/components/Navbar";
import { SEO } from "@/components/SEO";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "wouter";
import { Upload, Calendar, AlertTriangle, ArrowRight, CheckCircle, FileText, Phone, TrendingUp } from "lucide-react";
import { trackCalendarBooking, trackThankYouPageView } from "@/lib/tracking";
import { trackPhoneCallClick } from "@/lib/analytics";
import { claimThankYouView } from "@/lib/public-intake";
import { CALENDAR_URL } from "@/lib/constants";
import { useEffect } from "react";

export default function ThanksEstimate() {
  useEffect(() => { if (claimThankYouView("estimate")) trackThankYouPageView("savings_estimate"); }, []);

  return (
    <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO title="Estimate Received" description="We received your numbers. A person at Liberty Bancard will review them and contact you about next steps." path="/thanks-estimate" noindex />
      <Navbar />
      <main className="flex-grow public-main-offset">
        <section className="bg-background py-16" data-testid="section-thanks-estimate-hero">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <div className="w-16 h-16 rounded-full bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center mx-auto mb-6">
              <CheckCircle className="w-8 h-8 text-emerald-600 dark:text-emerald-400" />
            </div>
            <h1 className="text-3xl md:text-4xl font-display font-bold text-foreground mb-4" data-testid="text-thanks-estimate-heading">
              Thanks. We have your numbers.
            </h1>
            <p className="text-lg text-muted-foreground mb-8 leading-relaxed max-w-xl mx-auto" data-testid="text-thanks-estimate-subheadline">
              A person will review what you sent and contact you using the details you gave us. An estimate shows your overall rate. A statement shows which fees make it up.
            </p>
          </div>
        </section>

        <section className="bg-muted/30 py-12" data-testid="section-thanks-estimate-timeline">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-display font-bold text-foreground mb-2 text-center" data-testid="text-timeline-heading">
              What Happens Next
            </h2>
            <p className="text-center text-sm text-muted-foreground mb-8">Here is what to expect.</p>
            <div className="space-y-4">
              {[
                { step: "1", title: "We received your request", desc: "Your business details, card volume and fees are saved.", done: true },
                { step: "2", title: "A person reviews it", desc: "We look at the numbers you gave us and contact you with questions or next steps.", done: false },
                { step: "3", title: "Add a statement if you want more detail", desc: "This is optional. A recent statement lets us explain each fee instead of only the total.", done: false },
              ].map((item, i) => (
                <div key={i} className="flex items-start gap-4" data-testid={`timeline-step-${i + 1}`}>
                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${item.done ? "bg-emerald-500 text-white" : "bg-muted text-muted-foreground"}`}>
                    {item.done ? <CheckCircle className="w-5 h-5" /> : <span className="text-sm font-bold">{item.step}</span>}
                  </div>
                  <div className="flex-1 pb-4 border-b border-border last:border-0">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold text-foreground text-sm">{item.title}</h3>
                    </div>
                    <p className="text-sm text-muted-foreground mt-1">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-background py-12" data-testid="section-thanks-estimate-reality">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <Card className="border-2 border-amber-200 dark:border-amber-800" data-testid="card-reality-check">
              <CardContent className="p-6">
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-md bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-6 h-6 text-amber-600 dark:text-amber-400" />
                  </div>
                  <div>
                    <h2 className="text-lg font-display font-bold text-foreground mb-2" data-testid="text-reality-check-heading">
                      What an estimate cannot show
                    </h2>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-3" data-testid="text-reality-check-body">
                      Card volume and total fees give your effective rate. They do not show how much of it is interchange, network fees, processor markup or monthly charges such as PCI and statement fees. Your statement does.
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <section className="bg-muted/30 py-16" data-testid="section-thanks-estimate-upgrade">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <TrendingUp className="w-10 h-10 text-primary mx-auto mb-4" />
            <h2 className="text-2xl font-display font-bold text-foreground mb-3" data-testid="text-upgrade-heading">
              Want each fee explained? Upload a statement.
            </h2>
            <p className="text-muted-foreground mb-6 max-w-md mx-auto">
              Use the secure form to send a recent statement. We review it and contact you with what we found and your options.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 justify-center flex-wrap mb-6">
              <Button size="lg" className="gap-2" asChild>
                <Link href="/upload-statement" data-testid="link-thanks-estimate-upload">
                  <Upload className="w-4 h-4" />
                  Upload my statement securely
                </Link>
              </Button>
              <Button size="lg" variant="outline" className="gap-2" asChild>
                <a href={CALENDAR_URL} target="_blank" rel="noopener noreferrer" onClick={() => trackCalendarBooking("thanks_estimate")} data-testid="link-thanks-estimate-book-call">
                  <Calendar className="w-4 h-4" />
                  Book a call
                </a>
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-lg mx-auto">
              {[
                { text: "Free, no obligation", icon: FileText },
                { text: "Reviewed by a person", icon: CheckCircle },
                { text: "No need to switch", icon: ArrowRight },
              ].map((item, i) => (
                <div key={i} className="flex items-center justify-center gap-2 text-sm text-muted-foreground" data-testid={`trust-point-${i}`}>
                  <item.icon className="w-4 h-4 text-emerald-500" />
                  {item.text}
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-muted/30 py-12" data-testid="section-thanks-estimate-call">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <p className="text-sm text-muted-foreground mb-2">Need help now?</p>
            <a href="tel:7863759726" className="text-lg font-semibold text-primary" data-testid="link-thanks-estimate-phone" onClick={() => trackPhoneCallClick({ sourcePage: "/thanks-estimate" })}>
              Call/Text 786-375-9726
            </a>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
