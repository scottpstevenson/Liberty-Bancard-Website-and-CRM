import { useState, useEffect, useRef } from "react";
import { useParams } from "wouter";
import { SEO } from "@/components/SEO";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { useToast } from "@/hooks/use-toast";
import { CALC_PATH } from "@shared/public-cost-calculator";
import {
  Loader2, CheckCircle, ArrowRight, UploadCloud, Calculator,
  FileText, Star, DollarSign, ArrowLeft,
} from "lucide-react";

interface OrgBranding {
  id: number;
  name: string;
  slug: string;
  logoUrl: string | null;
  primaryColor: string | null;
}

type ViewMode = "landing" | "get-started" | "upload" | "calculator" | "success";

export default function PartnerBrandedPage() {
  const { slug } = useParams<{ slug: string }>();
  const { toast } = useToast();

  const [org, setOrg] = useState<OrgBranding | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [view, setView] = useState<ViewMode>("landing");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    companyName: "",
    monthlyVolume: "",
  });
  // Idempotency key for statement upload: generated once per mount, reused on retry, rotated on success.
  const [uploadIdempotencyKey, setUploadIdempotencyKey] = useState<string>(() => crypto.randomUUID());

  useEffect(() => {
    if (!slug) return;
    fetch(`/api/partner-org/${slug}/branding`)
      .then(r => { if (!r.ok) throw new Error("not found"); return r.json(); })
      .then(data => { setOrg(data); setLoading(false); })
      .catch(() => { setNotFound(true); setLoading(false); });
  }, [slug]);

  const primaryColor = org?.primaryColor || "#2563eb";

  const submissionKey = useRef<string | null>(null);
  const handleSubmit = async () => {
    if (!form.firstName || !form.email || !form.phone) {
      toast({ title: "Enter your first name, email and phone", variant: "destructive" });
      return;
    }
    submissionKey.current ??= crypto.randomUUID();
    setSubmitting(true);
    try {
      const res = await fetch("/api/contacts/public", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": submissionKey.current },
        body: JSON.stringify({
          ...form,
          utmSource: "partner_portal",
          utmMedium: "white_label",
          utmCampaign: slug,
          partnerOrgId: org?.id,
          tags: ["partner_portal", `partner_${slug}`],
          status: "New",
        }),
      });
      submissionKey.current = null;
      if (res.ok) {
        setView("success");
      } else {
        const data = await res.json();
        toast({ title: data.message || "Submission failed", variant: "destructive" });
      }
    } catch {
      toast({ title: "Not sent. Check your connection and try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !form.email) {
      toast({ title: "Enter your email before you choose a file", variant: "destructive" });
      return;
    }
    if (submitting) return;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("email", form.email);
    fd.append("partnerOrgId", String(org?.id || ""));
    fd.append("partnerSlug", slug || "");
    setSubmitting(true);
    try {
      const res = await fetch("/api/statements/upload", {
        method: "POST",
        headers: { "Idempotency-Key": uploadIdempotencyKey },
        body: fd,
      });
      if (res.ok) {
        setView("success");
        // Rotate key after success so next upload is a new logical operation
        setUploadIdempotencyKey(crypto.randomUUID());
        toast({ title: "Statement uploaded" });
      } else {
        toast({ title: "The statement was not uploaded. Try again.", variant: "destructive" });
        // Keep same key on error so retry is deduplicated
      }
    } catch {
      toast({ title: "The statement was not uploaded. Try again.", variant: "destructive" });
      // Keep same key on error so retry is deduplicated
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  if (notFound || !org) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center px-4">
        <h1 className="text-2xl font-bold mb-3">Partner Portal Not Found</h1>
        <p className="text-gray-600 mb-6">This partner portal doesn't exist or is no longer active.</p>
        <a href="/" className="text-blue-600 underline">Return to Liberty Bancard</a>
      </div>
    );
  }

  const brandedBtn = `inline-flex items-center justify-center gap-2 rounded-md px-5 py-2.5 font-semibold text-white transition-all hover:opacity-90 active:opacity-80`;

  return (
    <div className="min-h-screen bg-gray-50">
      <SEO
        title={`${org.name} — Free Merchant Savings Analysis`}
        description={`Get a free, no-obligation statement review through ${org.name}, powered by Liberty Bancard. Your costs depend on your statement and card mix.`}
        path={`/partner/${slug}`}
        noindex={true}
      />

      {/* Header */}
      <header className="bg-white border-b border-gray-200 sticky top-0 z-40">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {org.logoUrl ? (
              <img src={org.logoUrl} alt={org.name} className="h-9 w-auto object-contain" />
            ) : (
              <div
                className="line-clamp-2 break-words text-sm font-bold text-gray-900 sm:text-base"
                data-testid="text-partner-header-name"
              >
                {org.name}
              </div>
            )}
            <span className="text-xs text-gray-600 hidden sm:block">powered by Liberty Bancard</span>
          </div>
          <button
            className={`${brandedBtn} min-h-11 shrink-0 max-sm:px-3 text-sm sm:text-base`}
            style={{ backgroundColor: primaryColor }}
            onClick={() => setView("get-started")}
            data-testid="button-header-get-started"
          >
            Get started
          </button>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 py-8 sm:py-16">
        {view === "success" && (
          <div className="text-center py-20">
            <CheckCircle className="w-16 h-16 text-green-500 mx-auto mb-4" />
            <h1 className="text-3xl font-bold text-gray-900 mb-3">You're all set!</h1>
            <p className="text-lg text-gray-600 max-w-md mx-auto">
              We've received your information. Our team will review it and follow up with you.
            </p>
            <p className="text-sm text-gray-400 mt-4">Powered by Liberty Bancard</p>
          </div>
        )}

        {view === "landing" && (
          <>
            {/* Hero */}
            <div className="text-center mb-12">
              <div
                className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-white mb-4"
                style={{ backgroundColor: primaryColor }}
                data-testid="badge-partner-name"
              >
                {org.name}
              </div>
              <h1 className="text-3xl sm:text-5xl font-bold text-gray-900 mb-5 leading-tight">
                Stop Overpaying on<br />Credit Card Processing
              </h1>
              <p className="text-base sm:text-xl text-gray-600 max-w-2xl mx-auto mb-8">
                Get a free, no-obligation review of your processing statement. What you could save depends on your current pricing and card mix, which only your statement shows.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <button
                  className={`${brandedBtn} text-base px-7 py-3`}
                  style={{ backgroundColor: primaryColor }}
                  onClick={() => setView("get-started")}
                  data-testid="button-hero-get-started"
                >
                  Get my free analysis <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  className="inline-flex items-center justify-center gap-2 rounded-md border-2 border-gray-300 px-7 py-3 font-semibold text-gray-700 hover:border-gray-400 transition-all text-base"
                  onClick={() => setView("calculator")}
                  data-testid="button-hero-calculator"
                >
                  <Calculator className="w-4 h-4" /> Compare costs
                </button>
                <button
                  className="inline-flex items-center justify-center gap-2 rounded-md border-2 border-gray-300 px-7 py-3 font-semibold text-gray-700 hover:border-gray-400 transition-all text-base"
                  onClick={() => setView("upload")}
                  data-testid="button-hero-upload"
                >
                  <UploadCloud className="w-4 h-4" /> Upload a statement
                </button>
              </div>
            </div>

            {/* Social proof */}
            <div className="flex justify-center gap-1 mb-10">
              {[...Array(5)].map((_, i) => (
                <Star key={i} className="w-5 h-5 fill-yellow-400 text-yellow-400" />
              ))}
              <span className="text-sm text-gray-600 ml-2">Trusted by 2,000+ merchants nationwide</span>
            </div>

            {/* Feature cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 mb-14">
              {[
                { icon: Calculator, title: "Compare processing costs", desc: "Use a recent statement and a written quote to compare fees.", action: () => setView("calculator"), cta: "Compare costs" },
                { icon: FileText, title: "Statement review", desc: "Upload your current statement and we will explain the fees on it.", action: () => setView("upload"), cta: "Upload a statement" },
                { icon: CheckCircle, title: "Help with the change", desc: "We walk you through the transition step by step and review your agreement terms with you.", action: () => setView("get-started"), cta: "Get started" },
              ].map(({ icon: Icon, title, desc, action, cta }) => (
                <Card key={title} className="border-0 shadow-sm">
                  <CardContent className="p-6">
                    <div
                      className="w-10 h-10 rounded-lg flex items-center justify-center mb-4"
                      style={{ backgroundColor: `${primaryColor}20` }}
                    >
                      <Icon className="w-5 h-5" style={{ color: primaryColor }} />
                    </div>
                    <h3 className="font-semibold text-gray-900 mb-2">{title}</h3>
                    <p className="text-sm text-gray-600 mb-4">{desc}</p>
                    <button
                      onClick={action}
                      className="min-h-11 text-sm font-semibold underline"
                      style={{ color: primaryColor }}
                    >
                      {cta}
                    </button>
                  </CardContent>
                </Card>
              ))}
            </div>

            {/* CTA row */}
            <div
              className="rounded-2xl p-8 text-center text-white"
              style={{ backgroundColor: primaryColor }}
            >
              <h2 className="text-2xl font-bold mb-3">Ready to see your savings?</h2>
              <p className="mb-6 opacity-90">It takes a few minutes and there is no obligation.</p>
              <button
                className="bg-white font-semibold px-7 py-3 rounded-md hover:bg-gray-50 transition-all"
                style={{ color: primaryColor }}
                onClick={() => setView("get-started")}
                data-testid="button-cta-get-started"
              >
                Start my free analysis
              </button>
            </div>
          </>
        )}

        {/* ── Savings Calculator ──────────────────────────────────────────────── */}
        {view === "calculator" && (
          <div className="max-w-3xl mx-auto">
            <button
              className="min-h-11 text-sm text-gray-600 hover:text-gray-700 mb-2 flex items-center gap-1"
              onClick={() => setView("landing")}
              data-testid="button-calculator-back"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
            <div className="text-center mb-8">
              <div
                className="inline-block px-3 py-1 rounded-full text-xs font-semibold text-white mb-3"
                style={{ backgroundColor: primaryColor }}
              >
                {org.name}
              </div>
              <h2 className="text-3xl font-bold text-gray-900 mb-2">Compare costs</h2>
              <p className="text-gray-600 text-sm">Compare what you pay today with the terms in a written quote.</p>
            </div>

            <Card className="mx-auto max-w-xl border-0 shadow-sm">
              <CardContent className="space-y-4 p-6">
                <p className="text-sm text-muted-foreground">
                  Use a recent statement and a written quote to compare monthly costs, including transaction, software and equipment charges.
                </p>
                <a href={`${CALC_PATH}?${new URLSearchParams({utm_source: "partner_portal", utm_campaign: org.slug})}`}
                  className={`${brandedBtn} w-full py-3`} style={{ backgroundColor: primaryColor }} data-testid="link-partner-written-quote">
                  Compare a written quote <ArrowRight className="h-4 w-4" />
                </a>
                <div className="flex flex-wrap gap-3">
                  <Button variant="outline" onClick={() => setView("upload")}>Request a statement review</Button>
                  <Button variant="outline" onClick={() => setView("get-started")}>Request a quote</Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Get Started Form ─────────────────────────────────────────────────── */}
        {view === "get-started" && (
          <div className="max-w-lg mx-auto">
            <button
              className="min-h-11 text-sm text-gray-600 hover:text-gray-700 mb-2 flex items-center gap-1"
              onClick={() => setView("landing")}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
            <Card className="border-0 shadow-lg">
              <CardContent className="p-5 sm:p-8">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
                  style={{ backgroundColor: `${primaryColor}20` }}
                >
                  <FileText className="w-6 h-6" style={{ color: primaryColor }} />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-1">Get your free analysis</h2>
                <p className="text-gray-600 text-sm mb-6">Tell us how to reach you and we will review what you pay now.</p>

                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <Label htmlFor="firstName">First name *</Label>
                      <Input
                        id="firstName"
                        value={form.firstName}
                        onChange={e => setForm(f => ({ ...f, firstName: e.target.value }))}
                        placeholder="Jane"
                        data-testid="input-first-name"
                      />
                    </div>
                    <div>
                      <Label htmlFor="lastName">Last name</Label>
                      <Input
                        id="lastName"
                        value={form.lastName}
                        onChange={e => setForm(f => ({ ...f, lastName: e.target.value }))}
                        placeholder="Smith"
                        data-testid="input-last-name"
                      />
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="email">Email *</Label>
                    <Input
                      id="email"
                      type="email"
                      value={form.email}
                      onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                      placeholder="jane@mybusiness.com"
                      data-testid="input-email"
                    />
                  </div>
                  <div>
                    <Label htmlFor="phone">Phone *</Label>
                    <Input
                      id="phone"
                      type="tel"
                      value={form.phone}
                      onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="(555) 000-0000"
                      data-testid="input-phone"
                    />
                  </div>
                  <div>
                    <Label htmlFor="companyName">Business name</Label>
                    <Input
                      id="companyName"
                      value={form.companyName}
                      onChange={e => setForm(f => ({ ...f, companyName: e.target.value }))}
                      placeholder="My Business LLC"
                      data-testid="input-company"
                    />
                  </div>
                  <div>
                    <Label htmlFor="monthlyVolume">Monthly card sales (estimate)</Label>
                    <Input
                      id="monthlyVolume"
                      value={form.monthlyVolume}
                      onChange={e => setForm(f => ({ ...f, monthlyVolume: e.target.value }))}
                      placeholder="e.g. $25,000"
                      data-testid="input-volume"
                    />
                  </div>
                  <button
                    className={`${brandedBtn} w-full mt-2 py-3`}
                    style={{ backgroundColor: primaryColor }}
                    onClick={handleSubmit}
                    disabled={submitting}
                    data-testid="button-submit-form"
                  >
                    {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <>Get my free analysis <ArrowRight className="w-4 h-4" /></>}
                  </button>
                  <p className="text-xs text-center text-gray-600">No obligation. Our team will contact you.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ── Upload Statement ─────────────────────────────────────────────────── */}
        {view === "upload" && (
          <div className="max-w-lg mx-auto">
            <button
              className="min-h-11 text-sm text-gray-600 hover:text-gray-700 mb-2 flex items-center gap-1"
              onClick={() => setView("landing")}
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </button>
            <Card className="border-0 shadow-lg">
              <CardContent className="p-5 sm:p-8">
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center mb-5"
                  style={{ backgroundColor: `${primaryColor}20` }}
                >
                  <UploadCloud className="w-6 h-6" style={{ color: primaryColor }} />
                </div>
                <h2 className="text-2xl font-bold text-gray-900 mb-1">Upload your statement</h2>
                <p className="text-gray-600 text-sm mb-6">Upload your current processing statement and we will explain the fees on it.</p>

                <div className="space-y-4">
                  <div>
                    <Label htmlFor="upload-email">Your email *</Label>
                    <Input
                      id="upload-email"
                      type="email"
                      value={form.email}
                      onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                      placeholder="jane@mybusiness.com"
                      data-testid="input-upload-email"
                    />
                  </div>
                  <div>
                    <Label htmlFor="upload-phone">Phone (optional)</Label>
                    <Input
                      id="upload-phone"
                      type="tel"
                      value={form.phone}
                      onChange={e => setForm(f => ({ ...f, phone: e.target.value }))}
                      placeholder="(555) 000-0000"
                      data-testid="input-upload-phone"
                    />
                  </div>

                  <label
                    className="block border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-gray-400 transition-all"
                    htmlFor="statement-upload"
                    style={{ borderColor: form.email ? primaryColor : undefined }}
                    data-testid="label-upload-area"
                  >
                    <UploadCloud className="w-8 h-8 mx-auto mb-3 text-gray-600" />
                    <p className="text-sm font-medium text-gray-700">Choose your statement file</p>
                    <p className="text-xs text-gray-400 mt-1">PDF, PNG or JPG, up to 10 MB</p>
                    <input
                      id="statement-upload"
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg"
                      className="sr-only"
                      onChange={handleUpload}
                      disabled={submitting}
                      data-testid="input-file-upload"
                    />
                  </label>

                  {submitting && (
                    <div className="flex items-center gap-2 text-sm text-gray-600">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Uploading…
                    </div>
                  )}

                  <p className="text-xs text-center text-gray-600">We treat your statement as confidential.</p>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </main>

      <footer className="border-t border-gray-200 mt-16 py-8 text-center text-xs text-gray-600">
        <p>
          {org.name} is a partner of{" "}
          <a href="https://libertybancard.com" className="underline hover:text-gray-600">Liberty Bancard</a>.
          All payment processing services provided by Liberty Bancard.
        </p>
        <div className="flex justify-center gap-4 mt-3">
          <a href="/privacy-policy" className="hover:text-gray-600">Privacy Policy</a>
          <a href="/terms" className="hover:text-gray-600">Terms of Service</a>
          <a href="/support" className="hover:text-gray-600">Contact Support</a>
        </div>
      </footer>
    </div>
  );
}
