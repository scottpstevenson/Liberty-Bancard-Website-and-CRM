import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BookOpen, ChevronDown, ChevronUp, Clock, FileText, PlayCircle, Shield, Star, Zap } from "lucide-react";

export function GuideSection() {
  const [expandedSection, setExpandedSection] = useState<number | null>(null);

  const staticSections = [
    {
      icon: PlayCircle,
      title: "Welcome to Liberty Bancard",
      color: "text-blue-600 dark:text-blue-400",
      bg: "bg-blue-100 dark:bg-blue-900",
      content: "Liberty Bancard is your payment processing partner. We specialize in finding real savings on your credit card processing costs through our proprietary statement review process. Unlike other processors, we don't just sell you a rate — we prove your real cost and fix it.\n\nThis portal is your home base to track your application, onboarding progress, uploaded documents, and get support whenever you need it.",
    },
    {
      icon: Clock,
      title: "What to expect during onboarding",
      color: "text-green-600 dark:text-green-400",
      bg: "bg-green-100 dark:bg-green-900",
      content: "Liberty reviews your application and confirms pricing and equipment. Your processor may ask for supporting documents during underwriting.\n\nOnce approved, we’ll help you set up your terminal or online checkout and access your payments dashboard. Funding timing depends on your processing agreement.",
    },
    {
      icon: FileText,
      title: "Documents you may need",
      color: "text-amber-600 dark:text-amber-400",
      bg: "bg-amber-100 dark:bg-amber-900",
      content: "• Recent processing statement (last 3 months preferred)\n• Voided check or bank letter for deposit account\n• Government-issued ID for each business owner\n• Business license or articles of incorporation\n• Tax ID (EIN) letter\n\nYou can upload any of these under Documents. Our team will let you know if anything else is needed.",
    },
    {
      icon: Shield,
      title: "Security and compliance",
      color: "text-purple-600 dark:text-purple-400",
      bg: "bg-purple-100 dark:bg-purple-900",
      content: "Your data is protected with bank-level encryption. We never store full card numbers or sensitive authentication data. Our platform is designed to support PCI DSS compliance, and we'll guide you through a simple self-assessment to make sure your business stays compliant.\n\nAll communications are logged for your protection, and you can request copies of any documents or data at any time.",
    },
    {
      icon: Zap,
      title: "Getting the most from your account",
      color: "text-orange-600 dark:text-orange-400",
      bg: "bg-orange-100 dark:bg-orange-900",
      content: "• See where your setup stands under Onboarding.\n• Upload your processing statement early, so your savings review can start.\n• Send a request under Support when something is not working. Our team responds within 4 business hours.\n• Ask about our Cash Discount and Surcharging programs — they can eliminate processing costs entirely for qualifying merchants.\n• Refer other business owners through our referral program and earn bonuses.",
    },
    {
      icon: Star,
      title: "Why merchants choose Liberty Bancard",
      color: "text-emerald-600 dark:text-emerald-400",
      bg: "bg-emerald-100 dark:bg-emerald-900",
      content: "• Free statement review with transparent savings analysis — no obligation.\n• Multiple program options: Cash Discount, Interchange Plus, and Tiered Reduction.\n• Dedicated account manager for ongoing support.\n• Next-day funding available for qualifying merchants.\n• No long-term contracts or hidden fees — we earn your business every month.\n• 24/7 terminal support and rapid equipment replacement.",
    },
  ];

  return (
    <div className="space-y-4" data-testid="getting-started-tab">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-primary" />
            Guides
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {staticSections.map((section, i) => {
            const Icon = section.icon;
            const isExpanded = expandedSection === i;
            return (
              <div key={i} className="border rounded-lg overflow-hidden" data-testid={`guide-section-${i}`}>
                <button
                  className="w-full flex items-center gap-3 p-4 hover:bg-muted/50 transition-colors text-left"
                  onClick={() => setExpandedSection(isExpanded ? null : i)}
                  aria-expanded={isExpanded}
                  data-testid={`guide-toggle-${i}`}
                >
                  <div className={`w-9 h-9 rounded-lg ${section.bg} flex items-center justify-center shrink-0`}>
                    <Icon className={`w-4.5 h-4.5 ${section.color}`} />
                  </div>
                  <span className="text-sm font-semibold flex-1">{section.title}</span>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0" /> : <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />}
                </button>
                {isExpanded && (
                  <div className="px-4 pb-4 sm:pl-16">
                    <p className="text-sm text-muted-foreground whitespace-pre-line leading-relaxed">{section.content}</p>
                  </div>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>
    </div>
  );
}
