import { Navbar } from "@/components/Navbar";
import { SEO } from "@/components/SEO";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Link } from "wouter";
import { Upload, FileText, BarChart3, AlertCircle, Phone, Calendar, CheckCircle } from "lucide-react";
import { trackCalendarBooking, trackThankYouPageView } from "@/lib/tracking";
import { trackPhoneCallClick } from "@/lib/analytics";
import { CALENDAR_URL } from "@/lib/constants";
import { useEffect } from "react";

export default function ThanksCall() {
  useEffect(() => { trackThankYouPageView("book_call"); }, []);

  return (
    <div className="min-h-screen flex flex-col font-body overflow-x-hidden">
      <SEO title="Prepare for Your Call" description="How to prepare for your call with Liberty Bancard about card processing." path="/thanks-call" noindex />
      <Navbar />
      <main className="flex-grow pt-16">
        <section className="bg-primary text-primary-foreground py-20" data-testid="section-thanks-call-hero">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center mx-auto mb-6">
              <Calendar className="w-8 h-8" />
            </div>
            <h1 className="text-3xl md:text-4xl font-display font-bold mb-4" data-testid="text-thanks-call-heading">
              Thanks. Here is how to prepare for your call.
            </h1>
            <p className="text-lg text-primary-foreground/80 mb-8 leading-relaxed" data-testid="text-thanks-call-subheadline">
              Your booking confirmation comes from our calendar. If you upload a recent processing statement before the call, we can talk about your actual fees instead of estimates.
            </p>
            <Button size="lg" variant="secondary" className="gap-2" asChild>
              <Link href="/upload-statement" data-testid="link-thanks-call-upload">
                <Upload className="w-4 h-4" />
                Upload my statement securely
              </Link>
            </Button>
          </div>
        </section>

        <section className="bg-background py-16" data-testid="section-thanks-call-timeline">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-display font-bold text-foreground mb-2 text-center" data-testid="text-timeline-heading">
              What Happens Next
            </h2>
            <p className="text-center text-sm text-muted-foreground mb-8">Here's what to expect before and after your call.</p>
            <div className="space-y-4">
              {[
                { step: "1", title: "Check your confirmation", desc: "The calendar shows your time when you book. If you do not see a confirmation, call us and we will check it.", done: false },
                { step: "2", title: "Upload your statement (optional)", desc: "With your statement we can talk about your actual fees.", done: false },
                { step: "3", title: "We call you", desc: "We go through how you take payments today, what it costs and your options.", done: false },
                { step: "4", title: "You decide", desc: "There is no obligation to switch.", done: false },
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

        <section className="bg-muted/30 py-16" data-testid="section-thanks-call-bring">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8">
            <h2 className="text-2xl font-display font-bold text-foreground mb-6 text-center" data-testid="text-what-to-bring">
              What to Bring
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <Card data-testid="card-bring-statement">
                <CardContent className="p-6 text-center">
                  <div className="w-12 h-12 rounded-md bg-primary/10 flex items-center justify-center mx-auto mb-4">
                    <FileText className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground mb-2">Your Statement</h3>
                  <p className="text-sm text-muted-foreground">
                    Your most recent processing statement (PDF or photo). Redact account numbers if you prefer.
                  </p>
                </CardContent>
              </Card>
              <Card data-testid="card-bring-volume">
                <CardContent className="p-6 text-center">
                  <div className="w-12 h-12 rounded-md bg-primary/10 flex items-center justify-center mx-auto mb-4">
                    <BarChart3 className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground mb-2">Your Volume</h3>
                  <p className="text-sm text-muted-foreground">
                    A rough idea of your monthly card volume and average transaction size.
                  </p>
                </CardContent>
              </Card>
              <Card data-testid="card-bring-pain-points">
                <CardContent className="p-6 text-center">
                  <div className="w-12 h-12 rounded-md bg-primary/10 flex items-center justify-center mx-auto mb-4">
                    <AlertCircle className="w-6 h-6 text-primary" />
                  </div>
                  <h3 className="font-semibold text-foreground mb-2">What you want to fix</h3>
                  <p className="text-sm text-muted-foreground">
                    Anything about your current setup you would like to change, such as fees, funding, support or equipment.
                  </p>
                </CardContent>
              </Card>
            </div>
          </div>
        </section>

        <section className="bg-muted/30 py-16" data-testid="section-thanks-call-contact">
          <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h2 className="text-xl font-display font-semibold text-foreground mb-4" data-testid="text-reschedule-heading">
              Need to reschedule?
            </h2>
            <p className="text-muted-foreground mb-6" data-testid="text-reschedule-body">
              Use the link in your booking confirmation or call us.
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <Button variant="outline" className="gap-2" asChild>
                <a href={CALENDAR_URL} target="_blank" rel="noopener noreferrer" onClick={() => trackCalendarBooking("thanks_call_reschedule")} data-testid="link-thanks-call-reschedule">
                  <Calendar className="w-4 h-4" />
                  Reschedule Online
                </a>
              </Button>
              <Button variant="outline" className="gap-2" asChild>
                <a href="tel:7863759726" data-testid="link-thanks-call-phone" onClick={() => trackPhoneCallClick({ sourcePage: "/thanks-call" })}>
                  <Phone className="w-4 h-4" />
                  Call/Text 786-375-9726
                </a>
              </Button>
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
