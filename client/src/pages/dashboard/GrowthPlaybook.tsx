import { useState, useMemo, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { useToast } from "@/hooks/use-toast";
import { Link } from "wouter";
import { Copy, ExternalLink, Users, Mail, Search, Mic, Handshake, Star, Zap, Target, BookOpen, Globe, Phone, BarChart2, Rocket, Video, Radio, ChevronDown, ChevronRight, Megaphone, FileText, Gift, Instagram, Wrench, Download, BarChart3, PenLine } from "lucide-react";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Task {
  id: string;
  label: string;
  detail?: string;
  template?: string;
  link?: string;
  linkLabel?: string;
  cost?: string;
  impact?: "high" | "medium" | "low";
  speed?: "immediate" | "weeks" | "months";
}

interface Section {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  color: string;
  description: string;
  weeklyTarget?: string;
  tasks: Task[];
}

// ─── Copy block ───────────────────────────────────────────────────────────────

/** Browser storage can be full or blocked. A failed save must not break the page. */
function saveLocal(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* the page still works for this visit */ }
}

function readLocal<T>(key: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(key) || "null") as T) ?? fallback; } catch { return fallback; }
}

function CopyBlock({ text, label }: { text: string; label?: string }) {
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  async function handle() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast({ title: "Text copied" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ title: "The text was not copied", description: "Select it and copy it yourself.", variant: "destructive" });
    }
  }
  return (
    <div className="mt-2">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-sm font-medium">{label ?? "Text"}</p>
        <Button variant="outline" className="min-h-11" onClick={handle} aria-label={`Copy ${label ?? "text"}`}>{copied ? "Copied" : "Copy"}</Button>
      </div>
      <pre tabIndex={0} aria-label={label ?? "Text"} className="max-h-64 overflow-y-auto whitespace-pre-wrap break-words rounded-md border bg-muted/40 p-3 font-sans text-sm leading-relaxed">{text}</pre>
    </div>
  );
}

// ─── Task card ────────────────────────────────────────────────────────────────

const SPEED_LABEL: Record<string, string> = { immediate: "quick results", weeks: "results in weeks", months: "results in months" };

function TaskCard({ task, checked, onToggle }: { task: Task; checked: boolean; onToggle: () => void }) {
  const [open, setOpen] = useState(false);
  const more = !!(task.detail || task.template || task.link);
  const facts = [task.impact && `${task.impact.charAt(0).toUpperCase()}${task.impact.slice(1)} impact`, task.speed && SPEED_LABEL[task.speed], task.cost].filter(Boolean).join(" · ");
  return (
    <li className="py-1">
      <div className="flex items-start gap-1">
        <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center">
          <Checkbox checked={checked} onCheckedChange={onToggle} data-testid={`check-${task.id}`} aria-label={`Done: ${task.label}`} />
        </label>
        <button type="button" onClick={() => more && setOpen(!open)} aria-expanded={more ? open : undefined} className="flex min-h-11 min-w-0 flex-1 items-start gap-2 rounded-md py-2.5 text-left hover:bg-muted/40">
          <span className="min-w-0 flex-1">
            <span className={`block text-sm font-medium ${checked ? "text-muted-foreground line-through" : ""}`}>{task.label}</span>
            {facts && <span className="mt-0.5 block text-xs text-muted-foreground">{facts}</span>}
          </span>
          {more && (open ? <ChevronDown className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <ChevronRight className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />)}
        </button>
      </div>
      {open && more && (
        <div className="space-y-2 pb-3 pl-12 pr-2">
          {task.detail && <p className="text-sm leading-relaxed text-muted-foreground">{task.detail}</p>}
          {task.template && <CopyBlock text={task.template} label="Text to use" />}
          {task.link && (
            <a href={task.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1 text-sm text-primary underline underline-offset-2">
              {task.linkLabel || task.link} <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" /><span className="sr-only">(opens in a new tab)</span>
            </a>
          )}
        </div>
      )}
    </li>
  );
}

// ─── Playbook data ────────────────────────────────────────────────────────────

const SECTIONS: Section[] = [
  // ── CRO ──────────────────────────────────────────────────────────────────────
  {
    id: "cro",
    title: "Conversion Rate Optimization",
    icon: BarChart2,
    color: "border-red-500",
    description: "The cheapest growth lever. If your site converts at 2% and you get it to 4%, you've doubled signups without spending a dollar on acquisition. Fix this before anything else.",
    weeklyTarget: "+50–200 signups from existing traffic",
    tasks: [
      {
        id: "cro-1", label: "Change all primary CTA buttons to outcome-focused copy",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Replace 'Submit' and 'Get Started' with specific outcome language. Test: 'Get My Free Analysis', 'See How Much I'm Overpaying', 'Analyze My Statement Free'. Button copy is the single highest-leverage CRO change.",
        template: `Current → Replace with:\n"Submit" → "Get My Free Analysis"\n"Get Started" → "See How Much I'm Overpaying"\n"Learn More" → "Show Me the Savings"\n"Sign Up" → "Start My Free Review"\n"Contact Us" → "Talk to a Processing Expert"`,
      },
      {
        id: "cro-2", label: "Add a social proof bar above the fold on homepage",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Add a strip just below the hero: '3,200+ merchants analyzed | Average savings: $640/month | Reviews: ⭐⭐⭐⭐⭐ 4.9'. Real numbers build instant credibility and increase form submissions by 15–30%.",
      },
      {
        id: "cro-3", label: "Add trust badges to every form page",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Below every form add: PCI DSS Compliant | SSL Encrypted | BBB Accredited | No Contract Required | No Credit Card Needed. Hesitation at forms kills conversions. Trust badges reduce hesitation.",
      },
      {
        id: "cro-4", label: "Add urgency signal to the statement upload page",
        cost: "Free", impact: "medium", speed: "immediate",
        detail: "Add a line like: 'We review statements in order — current wait: under 24 hours.' Or: 'Our analysts reviewed 47 statements this week.' Creates scarcity and credibility without being fake.",
      },
      {
        id: "cro-5", label: "Add a 60-second explainer video to the homepage hero",
        cost: "Free (record on phone)", impact: "high", speed: "weeks",
        detail: "A founder-recorded 60-second video on the homepage explaining 'Here's exactly what we do and why it's free' increases conversions 20–40%. Script: 'Hi, I'm [name]. Here's the problem — most merchants don't know what they're actually paying in processing fees...' Record on iPhone in landscape mode. Informal > produced.",
        template: `Video script (60 sec):\n\n"Hi, I'm [Name] from Liberty Bancard.\n\nHere's the problem — most merchants are overpaying on payment processing fees. Not a little. A lot. But the way statements are formatted, it's almost impossible to tell.\n\nWe built a free analysis tool that takes your merchant statement and breaks it down in plain English. You'll see exactly what you're paying your processor in markup — and what you should be paying.\n\nNo sales call required. No obligation. Just upload your statement and we'll send you the full analysis within 24 hours.\n\nAverage savings for merchants who switch: $640/month.\n\nClick below to get your free analysis. Takes 2 minutes."`,
      },
      {
        id: "cro-6", label: "Reduce fields on the Free Analysis Quiz to name, email, phone only",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Every additional field reduces conversion by 5–10%. If you're asking for business type, volume, and current processor upfront — you're losing leads. Capture name/email/phone first, get the rest on the follow-up call or via GHL sequence.",
      },
      {
        id: "cro-7", label: "Make the statement upload link the ONLY CTA in your GHL email sequences",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Emails with one CTA get clicked 3x more than emails with multiple CTAs. Every sequence email should have one button: 'Upload My Statement'. Remove 'schedule a call', 'visit our website', etc. from the body. Those go in the P.S. or footer only.",
      },
      {
        id: "cro-8", label: "Add live chat / AI widget prominently on all high-intent pages",
        cost: "Free (GHL widget)", impact: "medium", speed: "immediate",
        detail: "Your GHL chat widget should appear on /upload-statement, /free-analysis, /get-started, and /estimate. Set the AI to proactively open with: 'Have a quick question about your merchant fees? I can answer it right now.' Proactive chat increases engagement 3–5x vs. passive.",
      },
      {
        id: "cro-9", label: "A/B test your homepage headline",
        cost: "Free", impact: "high", speed: "weeks",
        detail: "Run two versions for 2 weeks each and compare form submission rates.",
        template: `Headline variants to test:\n\nVariant A: "Stop Overpaying on Credit Card Processing"\nVariant B: "Most Merchants Are Overpaying by $640/Month. Are You?"\nVariant C: "We'll Tell You Exactly What You're Paying in Processing Fees — Free"\nVariant D: "Upload Your Statement. We'll Find the Savings in 24 Hours."\n\nTest one at a time. Use Hotjar (free) to see where users drop off.`,
      },
      {
        id: "cro-10", label: "Install Hotjar free heatmaps on your 3 main conversion pages",
        cost: "Free tier", impact: "medium", speed: "immediate",
        detail: "Hotjar shows you exactly where users click, scroll, and drop off. Install on /upload-statement, /free-analysis, and homepage. Review after 500 sessions. You will find at least 2–3 things to fix immediately.",
        link: "https://www.hotjar.com", linkLabel: "Install Hotjar Free",
      },
    ],
  },

  // ── PHASE 1 ───────────────────────────────────────────────────────────────────
  {
    id: "phase1",
    title: "Phase 1 — Zero-Cost Quick Wins (Weeks 1–4)",
    icon: Zap,
    color: "border-yellow-500",
    description: "Every item here costs nothing. All of these can be started this week and start producing signups within days.",
    weeklyTarget: "50–150 signups/week",
    tasks: [
      {
        id: "p1-1", label: "Claim and fully optimize Google Business Profile",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "GBP is your #1 free local lead source. 'Merchant services near me' and 'payment processing [city]' convert at 15–25%. A complete profile drives 20–60 inbound leads/week within 30 days.",
        template: `GBP Setup Checklist:\n□ Claim listing at business.google.com\n□ Category: "Payment Service" + "Financial Institution"\n□ Add all services: Merchant Services, Payment Processing, POS Systems, Cash Discount Program, Surcharge Program, Statement Review, Credit Card Processing, 0% Processing\n□ Upload 10+ photos (office, team, terminals, logo)\n□ Write 750-char description (include "payment processing", "merchant services", "interchange-plus", "[your city]")\n□ Add primary CTA: "Get a Free Analysis" → /upload-statement\n□ Add phone, hours, website\n□ Set up Google Posts (post weekly — same as LinkedIn)\n□ Enable messaging\n□ Respond to every review within 24 hours`,
        link: "https://business.google.com", linkLabel: "Claim Google Business Profile",
      },
      {
        id: "p1-2", label: "Submit to all free business directories (one-time, 4 hours)",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Each listing = permanent backlink + lead source. Do all of these in one sitting.",
        template: `Directory submission list (all free tiers):\n\n1. Google Business Profile — business.google.com\n2. Yelp Business — biz.yelp.com\n3. Better Business Bureau — bbb.org/accreditation\n4. Capterra — capterra.com/vendors (list under "Payment Processing")\n5. G2 — g2.com/products/new\n6. GetApp — getapp.com\n7. Trustpilot — business.trustpilot.com (free plan)\n8. Clutch.co — clutch.co/get-listed\n9. Angi (for contractor/trades merchants) — angi.com\n10. Apple Maps — mapsconnect.apple.com\n11. Bing Places — bingplaces.com\n12. Chamber of Commerce — chamberofcommerce.com/add-business\n13. Manta — manta.com\n14. Foursquare — foursquare.com/business\n15. Hotfrog — hotfrog.com\n\nFor each listing:\n- Use exact same NAP (Name, Address, Phone) everywhere\n- Description: include "payment processing", "merchant services", "credit card processing"\n- Link always to /upload-statement`,
      },
      {
        id: "p1-3", label: "Activate your existing referral program — email all merchants NOW",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Your affiliate program is built but sitting idle. One email blast to your existing merchant base asking for one referral can produce 20–50 leads within 48 hours.",
        template: `Subject: Quick favor — know another business owner? (There's something in it for you)\n\nHi [First Name],\n\nYou've been with Liberty Bancard and hopefully you've seen the savings on your processing.\n\nSimple ask: if you know one other business owner who's frustrated with their payment processing fees — and who wouldn't be? — I'd love an introduction.\n\nFor every merchant you refer who signs up, we'll send you $100 as a thank you. No limit on referrals.\n\nYour personal referral link:\n[REFERRAL_LINK]\n\nJust forward this email to them, or share the link. That's it.\n\nThank you for the trust.\n\n— [Name]\nLiberty Bancard`,
      },
      {
        id: "p1-4", label: "Add referral link to every outbound email footer permanently",
        cost: "Free", impact: "medium", speed: "immediate",
        detail: "Add to your GHL email signature and every outbound sequence: 'Know a business owner paying too much on processing? Refer them → [link]. We'll send you $100 when they sign up.' Passive but compounds forever.",
        template: `Email footer add-on:\n\n---\nKnow a business owner paying too much on processing?\nRefer them here → [REFERRAL_LINK]\nWe'll send you $100 when they sign up. No catch.`,
      },
      {
        id: "p1-5", label: "Start posting on LinkedIn 3x/week — founder account",
        cost: "Free", impact: "high", speed: "weeks",
        detail: "LinkedIn is the #1 free B2B lead channel right now. Merchant services content with real numbers gets 5,000–50,000 views per post. The key: educational, specific, no sales pitch.",
        template: `LinkedIn post formats that perform:\n\n--- FORMAT 1: Statement Teardown ---\n"I reviewed a restaurant's merchant statement today.\n\nHere's what I found:\n• Total processing volume: $87,400\n• Interchange (base cost): $1,486\n• Processor markup: $1,223 ← This is the problem\n• Effective rate: 3.10%\n• What they should be paying: 2.24%\n\nThat's $756/month in unnecessary fees.\n$9,072/year.\n\nAnd they had no idea.\n\nIf you accept credit cards and haven't reviewed your statement in the last 12 months — when was the last time you looked at what your processor is actually making off you?\n\n[Upload link in first comment]"\n\n--- FORMAT 2: Myth Bust ---\n"'My rates are fine.'\n\nI hear this from merchants every week.\n\nHere's the thing: your processor has no incentive to tell you when you're overpaying. The fee statement is designed to be confusing. Interchange, assessments, non-qualified surcharges — most merchants don't know what any of this means.\n\nFree offer: send me your statement and I'll tell you in plain English exactly what you're paying — and what you should be paying.\n\nNo pitch. Just numbers."\n\n--- FORMAT 3: Case study ---\n"We got a dental office from 2.9% to 1.8% last week.\n\nVolume: $42,000/month\nOld cost: $1,218\nNew cost: $756\nMonthly savings: $462\nAnnual savings: $5,544\n\nTime it took: 48 hours to review, 5 days to switch.\n\nThey thought switching processors was complicated. It wasn't.\n\nAny questions about your own rates? Drop them in the comments."`,
      },
      {
        id: "p1-6", label: "Monitor and answer Reddit threads daily (30 min/day)",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Set up Reddit search alerts for payment processing questions. Be the expert. Never post links in the post — add them in comments after 2–3 genuine answers.",
        template: `Subreddits to monitor daily:\n• r/smallbusiness — search: "processing fees" "merchant services" "credit card fees"\n• r/entrepreneur — same searches\n• r/restaurantowners\n• r/Dentistry\n• r/MedSpa\n• r/AutoMechanic\n• r/Flipping\n• r/ecommerce\n\nHow to respond:\n1. Answer the question genuinely and specifically\n2. Include real numbers when possible\n3. At the END, after helping: "I do statement reviews for free at Liberty Bancard if you want an actual analysis — link in my bio"\n4. NEVER lead with a sales pitch\n\nSample response to "Are my processing fees too high?":\n"Hard to say without seeing the statement, but here's how to figure it out yourself: take your total processing fees for the month and divide by total volume. That's your effective rate. Industry average by type:\n• Restaurant: 2.2–2.8%\n• Retail: 1.9–2.5%\n• Medical: 2.0–2.6%\n• E-commerce: 2.5–3.2%\nIf you're above those, you're likely overpaying. Happy to look at your statement if you want a real breakdown."`,
      },
      {
        id: "p1-7", label: "Join and contribute to 10 local/industry Facebook groups",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Search Facebook for '[your city] small business owners', 'restaurant owners [state]', 'dental practice management', etc. Join, participate for 1 week before mentioning Liberty Bancard. Be a resource, not an ad.",
        template: `Facebook groups to search and join:\n□ "[City] Small Business Owners"\n□ "[City] Entrepreneurs"\n□ "Restaurant Owners [State]"\n□ "Dental Practice Management"\n□ "Med Spa Owners"\n□ "Auto Repair Shop Owners"\n□ "Retail Business Owners"\n□ "I Hate My Merchant Processor" (yes, these exist)\n□ "Small Business Support Group"\n□ "[Industry] Business Networking"\n\nStrategy:\n• Week 1: Introduce yourself, answer 3–5 questions, NO pitch\n• Week 2+: When processing fees come up, offer a free review\n• Post educational content: "Here's how to read your merchant statement" with infographic`,
      },
      {
        id: "p1-8", label: "Text all existing merchants a referral ask (GHL SMS blast)",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Send one text to every existing merchant. Short, personal, direct.",
        template: `SMS: "Hi [Name], Liberty Bancard here. Quick ask — do you know another business owner frustrated with their processing fees? If they sign up through your referral link, we'll send you $100. [REFERRAL_LINK] Reply STOP to opt out."`,
      },
    ],
  },

  // ── PHASE 2 ───────────────────────────────────────────────────────────────────
  {
    id: "phase2",
    title: "Phase 2 — Content Engine (Weeks 4–12)",
    icon: BookOpen,
    color: "border-blue-500",
    description: "Build the assets that compound over time. SEO, video, and partner recruitment produce signups while you sleep. Takes 60–90 days to start ranking but lasts forever.",
    weeklyTarget: "150–400 signups/week",
    tasks: [
      {
        id: "p2-1", label: "Publish 2 SEO blog posts per week targeting high-volume keywords",
        cost: "Free (write yourself or use AI draft + edit)", impact: "high", speed: "months",
        detail: "Your blog infrastructure is already built. These posts will start ranking in 60–90 days and drive traffic permanently. Target one keyword per post. Format: 1,500–2,500 words, real examples, numbered steps, FAQ section. Every post ends with a CTA to /upload-statement.",
        template: `Priority blog post list (publish in this order):\n\n1. "How to Read a Merchant Statement (Step-by-Step Guide)" — 1,900 searches/mo\n2. "Average Credit Card Processing Fees by Industry [2025]" — 6,600/mo\n3. "What is Interchange-Plus Pricing?" — 2,400/mo\n4. "Cash Discount Program: Complete Guide for Merchants" — 2,900/mo\n5. "How to Switch Payment Processors Without Losing Sales" — 1,300/mo\n6. "Square vs Interchange-Plus: Which Saves More?" — 880/mo\n7. "What is a Surcharge Program? Is It Legal?" — 1,600/mo\n8. "Hidden Fees in Merchant Agreements (What to Watch For)" — 1,100/mo\n9. "Best Payment Processor for Restaurants [2025]" — 3,200/mo\n10. "Best Payment Processor for Dental Offices [2025]" — 590/mo\n11. "How to Negotiate Lower Credit Card Processing Fees" — 720/mo\n12. "0% Credit Card Processing Explained" — 4,400/mo\n13. "What is an Effective Rate on a Merchant Statement?" — 480/mo\n14. "Early Termination Fees: Can You Get Out of Your Merchant Contract?" — 590/mo\n15. "Stripe vs Interchange-Plus Pricing" — 1,200/mo\n16. "Best Payment Processor for Med Spas" — 320/mo\n17. "How Long Does It Take to Switch Payment Processors?" — 720/mo\n18. "PCI Compliance for Small Businesses: What You Actually Need to Do" — 1,800/mo\n19. "What is Interchange Fee? (Plain English Explanation)" — 2,100/mo\n20. "Merchant Services Contracts: What to Read Before You Sign" — 640/mo\n\nEach post formula:\n• H1: Target keyword\n• Intro: Agitate the problem (most merchants don't know...)\n• Body: Genuinely useful information, numbered steps\n• FAQ section (5–7 questions — generates Google rich snippets)\n• CTA: "Want to see where you stand? Upload your statement for a free 24-hour analysis → [link]"`,
      },
      {
        id: "p2-2", label: "Launch YouTube channel — 1 video per week",
        cost: "Free (phone camera)", impact: "high", speed: "months",
        detail: "YouTube is the second largest search engine. Payment processing content has almost zero competition. You can rank #1 for dozens of terms within 90 days. 5–12 minute educational videos, screen shares, real statement walkthroughs.",
        template: `First 10 YouTube videos (publish in this order):\n\n1. "I Reviewed Your Merchant Statement — Here's What I Found" (screen share)\n2. "The 5 Fees Your Processor Hopes You Never Find"\n3. "Cash Discount Program Explained in 5 Minutes"\n4. "How to Switch Payment Processors (Without Losing a Day of Sales)"\n5. "What's a Good Effective Rate? Breaking Down the Math"\n6. "Square vs Interchange Plus: Live Comparison on Real Numbers"\n7. "How We Saved a Restaurant $800/Month in 48 Hours"\n8. "Is Your Processor Ripping You Off? Here's How to Tell in 3 Minutes"\n9. "Merchant Services Red Flags to Watch For"\n10. "0% Processing: How Cash Discount Works (and What Customers Think)"\n\nVideo format:\n• Record on iPhone, landscape, ring light ($25) or near window\n• Screen share for statement walkthroughs (OBS free)\n• 5–12 minutes optimal\n• End card: "Upload your statement at libertybancard.com/upload-statement for a free review"\n• Description: full keyword-rich description + link in first line\n• Post to YouTube, clip 60-sec version for LinkedIn + Instagram Reels + TikTok`,
      },
      {
        id: "p2-3", label: "Recruit 50 CPA and bookkeeper partners in 60 days",
        cost: "Free (LinkedIn + email)", impact: "high", speed: "months",
        detail: "One CPA with 50 small business clients can refer 5–15 merchants/year. 50 CPAs = 250–750 referrals/year. This is your highest-leverage channel at scale because referrals convert at 40–60% vs. 2–5% for cold traffic.",
        template: `LinkedIn outreach to CPAs/bookkeepers:\n\nConnection request note:\n"Hi [Name] — I see you work with small business owners. I run a merchant services company and think there might be some overlap. Would love to connect."\n\nFollow-up message after connecting (day 3):\n"Thanks for connecting. Quick question — do your clients ever ask you about their payment processing fees? It comes up a lot with mine.\n\nWe've built a pretty straightforward partner program: you refer a client for a free statement review, and if they end up switching to us, we pay you 30% of our monthly revenue from that merchant — every month, for as long as they're a client.\n\nNo extra work. No sales pitch required on your end — just the referral. Average partner earns $200–$600/month within 6 months.\n\nWould you be open to a 10-minute call to see if it's a fit?"\n\nWho to target on LinkedIn:\n• Search: "CPA" + "[your state]" + "small business"\n• Search: "bookkeeper" + "QuickBooks ProAdvisor"\n• Search: "business accountant" + "restaurant" or "dental" or "retail"\n\nOther outreach channels:\n• Email CPA firms directly (find via Google: "CPA firm [city]")\n• Attend SCORE and SBA events\n• Join your local Chamber of Commerce and meet CPAs there`,
      },
      {
        id: "p2-4", label: "Recruit insurance agents and commercial brokers as partners",
        cost: "Free", impact: "medium", speed: "months",
        detail: "Business insurance agents talk to every small business owner. Commercial real estate brokers work with businesses opening new locations. Both are natural referral sources.",
        template: `Outreach to insurance agents:\n\n"Hi [Name],\n\nI noticed you work with small business owners on their insurance needs. Quick question: do your clients ever mention frustration with their payment processing costs? It comes up constantly in my world.\n\nWe offer a free statement review that shows merchants exactly what they're overpaying — no obligation. For every client you refer who switches to us, we pay you $150–$300 one-time (depending on volume).\n\nNo selling required on your end. Just a mention or a forward of our analysis page.\n\nWould this be useful for your clients?"\n\nTarget:\n• Independent insurance agents (not captive agents)\n• Commercial RE brokers\n• Business attorneys (incorporations)\n• SBA/SCORE mentors\n• Franchise brokers`,
      },
      {
        id: "p2-5", label: "Build an email newsletter — 'The Processing Insider' (weekly)",
        cost: "Free (use GHL)", impact: "medium", speed: "months",
        detail: "A weekly email to your list that teaches merchants one thing about payment processing. Builds authority, keeps Liberty Bancard top of mind, generates referrals over time. Use GHL for delivery.",
        template: `Newsletter format (weekly, 300–500 words):\n\nSubject line formats:\n• "The fee your processor buried in your statement this month"\n• "What a 2.9% rate actually costs a restaurant doing $80K/month"\n• "One question that can lower your processing rate immediately"\n\nBody format:\n1. ONE insight or tip (real numbers, real examples)\n2. One brief case study or result\n3. One CTA: "Forward this to a business owner who should see it" OR link to upload statement\n\nGrow the list:\n• Add newsletter signup to blog posts\n• Offer "The Merchant Statement Decoder" PDF as signup incentive\n• Add to GHL sequence for all leads who don't convert immediately`,
      },
      {
        id: "p2-6", label: "Create 'The Merchant Statement Decoder' PDF lead magnet",
        cost: "Free (Canva)", impact: "high", speed: "weeks",
        detail: "A 1-page visual guide explaining every line item on a merchant statement in plain English. CPAs love forwarding these to clients. Put it behind an email gate on blog posts. Offer it in Facebook groups freely.",
        template: `PDF sections:\n\n"The Merchant Statement Decoder"\n\n1. Interchange Fees — What they are, who sets them (Visa/MC, not your processor), why they're not negotiable\n2. Assessment Fees — Small % set by card networks. Also not negotiable.\n3. Processor Markup — THIS is the negotiable part. Everything above interchange + assessment\n4. How to calculate your Effective Rate: Total fees ÷ Total volume = Effective Rate %\n5. Average effective rates by industry (chart)\n6. Red flags: non-qualified surcharges, batch fees, statement fees, PCI non-compliance fees\n7. CTA: "Want us to decode YOUR statement? Free 24-hour analysis at [link]"\n\nCreate in Canva (free). One page. Make it beautiful and shareable.`,
        link: "https://www.canva.com", linkLabel: "Create in Canva (free)",
      },
      {
        id: "p2-7", label: "Post on Quora — answer payment processing questions",
        cost: "Free", impact: "medium", speed: "months",
        detail: "Quora answers rank in Google. A well-written answer to 'How can I lower my credit card processing fees?' can get 10,000+ views and drive traffic for years.",
        template: `Quora questions to search and answer:\n• "How can I reduce credit card processing fees for my small business?"\n• "What is interchange-plus pricing?"\n• "Is Square good for small businesses?"\n• "How do I read my merchant statement?"\n• "What is a cash discount program?"\n• "Are merchant services fees negotiable?"\n• "How do I switch payment processors?"\n\nAnswer format:\n1. Lead with the most useful answer immediately (no preamble)\n2. Include specific numbers and examples\n3. At end: "Full disclosure — I work in merchant services. Happy to answer follow-up questions or review a statement for free."\n4. Add your profile link to /upload-statement`,
      },
    ],
  },

  // ── PR & EARNED MEDIA ─────────────────────────────────────────────────────────
  {
    id: "pr",
    title: "PR & Earned Media",
    icon: Megaphone,
    color: "border-purple-500",
    description: "Free press is the highest-credibility traffic source. One article in a local business journal can drive hundreds of signups. HARO is free and can land national press.",
    weeklyTarget: "+20–100 signups per mention",
    tasks: [
      {
        id: "pr-1", label: "Sign up for HARO and respond to journalist queries daily",
        cost: "Free", impact: "high", speed: "weeks",
        detail: "HARO (Help a Reporter Out) sends 3 emails/day with journalists looking for expert sources. Payment processing, small business costs, fintech — these categories come up weekly. One quote in Forbes, Inc., or Business Insider drives hundreds of signups and permanent backlinks.",
        template: `HARO response template:\n\nSubject: RE: [Exact query title]\n\nHi [Name],\n\nI'm [Name], [title] at Liberty Bancard, a merchant payment processing company that has reviewed 3,200+ merchant statements.\n\n[Answer their specific question in 2–3 paragraphs with real numbers and insight — not a sales pitch]\n\nFor context: [add one specific, credible data point from your experience]\n\nI'm available for follow-up questions at [email] or [phone].\n\n[Name]\n[Title] | Liberty Bancard\nwww.libertybancard.com\n[Phone]\n\nBio: [2 sentences max]`,
        link: "https://www.connectively.us", linkLabel: "Sign up for HARO (now Connectively)",
      },
      {
        id: "pr-2", label: "Pitch local business journals and newspapers",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Local business press loves 'local company helps small businesses save money' stories — especially with real numbers. One article in your local business journal can drive 50–200 signups.",
        template: `Pitch email to local business journal editor:\n\nSubject: Local merchant services company saving FL small businesses $640/month — story idea\n\nHi [Editor Name],\n\nI wanted to pitch a story that I think would resonate with your readers.\n\nWe're a [city]-based merchant services company that reviews payment processing statements for small businesses — for free. We've done 3,200+ reviews and the average business we analyze is overpaying by $640/month.\n\nMost merchants have no idea. Their statement is designed to be confusing.\n\nI think there's a great reader story here — especially for the restaurants, retailers, and service businesses your readers know.\n\nI can provide:\n• Before/after numbers from local merchants (with their permission)\n• A plain-English explanation of how merchant fees actually work\n• A free analysis offer exclusive to your readers\n\nWould you be open to a 15-minute call to explore?\n\n[Name]\n[Title] | Liberty Bancard\n[Phone]`,
      },
      {
        id: "pr-3", label: "Submit free press releases to PR distribution sites",
        cost: "Free", impact: "low", speed: "weeks",
        detail: "Free PR sites have limited reach but each is a permanent backlink and indexed article.",
        template: `Free PR distribution sites:\n• PRLog.com (free)\n• PRFree.com (free)\n• OpenPR.com (free)\n• 24-7PressRelease.com (free tier)\n• IssueWire.com (free tier)\n\nPress release angles:\n• "Liberty Bancard Launches Free Merchant Statement Analysis — Helping FL Businesses Recover Hidden Fees"\n• "Local Payment Processor Saves Small Businesses Average $640/Month on Credit Card Fees"\n• "Liberty Bancard Opens ISO Partner Program, Offering 30% Residual Commission to Financial Advisors"`,
      },
      {
        id: "pr-4", label: "Get quoted in industry trade publications",
        cost: "Free", impact: "medium", speed: "months",
        detail: "Trade publications for restaurants, dental, retail, auto repair all need expert sources. Reach out proactively.",
        template: `Target trade publications by vertical:\n\nRestaurant:\n• Nation's Restaurant News — nrn.com\n• Restaurant Business — restaurantbusinessonline.com\n• QSR Magazine — qsrmagazine.com\n\nDental:\n• Dental Economics — dentaleconomics.com\n• Dental Products Report — dentalproductsreport.com\n\nRetail:\n• Retail Dive — retaildive.com\n• Chain Store Age — chainstoreage.com\n\nAuto Repair:\n• Motor Age — motorage.com\n• Ratchet+Wrench — ratchetandwrench.com\n\nPitch angle for each:\n"[Industry] businesses are overpaying on payment processing — here's what they should know about their merchant statement"\n\nOffer to write a guest column or provide expert comment.`,
      },
      {
        id: "pr-5", label: "Build a 'Media' page on your website with data and story hooks",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Journalists Google companies before reaching out. A /media page with stats, founder bios, and press-ready quotes makes you look credible and makes their job easier.",
        template: `Media page content:\n• Key stats: "3,200+ statements reviewed | $640 avg monthly savings found | [N] merchants helped"\n• Founder bio (2–3 paragraphs)\n• High-res headshots and logo downloads\n• Press quotes / previous coverage\n• 3–5 story angles journalists can pitch\n• Contact: press@libertybancard.com`,
      },
    ],
  },

  // ── PODCAST & VIDEO ───────────────────────────────────────────────────────────
  {
    id: "podcast",
    title: "Podcast Guesting & Video",
    icon: Radio,
    color: "border-pink-500",
    description: "Podcast appearances are 100% free and put you in front of engaged audiences who trust the host. One appearance on a small business podcast can drive 50–300 signups.",
    weeklyTarget: "+20–100 signups per appearance",
    tasks: [
      {
        id: "pod-1", label: "Pitch 20 small business podcasts as a guest expert",
        cost: "Free", impact: "high", speed: "weeks",
        detail: "There are thousands of small business podcasts with audiences of exactly your target customer. You don't need the biggest shows — a podcast with 5,000 engaged restaurant owner listeners is more valuable than one with 100,000 generic listeners.",
        template: `Podcast pitch email:\n\nSubject: Guest pitch: "What's hiding in your merchant statement" — payment processing expert\n\nHi [Host Name],\n\nI listen to [Podcast Name] regularly — [specific reference to a recent episode or topic].\n\nI run Liberty Bancard, a merchant payment processing company. I think I can offer your listeners something genuinely useful: a plain-English breakdown of how payment processing fees actually work and what most small business owners are unknowingly overpaying.\n\nThree angles that tend to resonate with small business audiences:\n\n1. "The one fee on your merchant statement your processor hopes you ignore"\n2. "How to tell in 5 minutes if you're overpaying on credit card processing"\n3. "The Cash Discount Program: what it is, how it works, and whether it's right for your business"\n\nI can bring real numbers and real examples. No sales pitch — just useful information your listeners can act on.\n\nWould you be open to a quick call to see if it's a fit?\n\n[Name] | Liberty Bancard | [Phone]\n\nP.S. Happy to offer your listeners a free statement review as a listener exclusive.\n\n---\nPodcasts to target:\n• Smart Passive Income\n• My First Million\n• The Restaurant Guys\n• Restaurant Unstoppable\n• Dental Practice Heroes\n• Dental Drill Bits\n• Automotive Management Network\n• Retail Leadership Podcast\n• The Small Business Radio Show\n• How to Scale a Small Business\n• Entrepreneurs on Fire\n• The $100 MBA Show`,
      },
      {
        id: "pod-2", label: "Clip every YouTube video for TikTok, Instagram Reels, and LinkedIn",
        cost: "Free (CapCut)", impact: "medium", speed: "weeks",
        detail: "Each 10-minute YouTube video = 5–8 clips of 30–60 seconds. Post each clip across all platforms. Use CapCut (free) to add captions and edit. Captions increase views 40%.",
        template: `Clip strategy:\n\nFrom each full YouTube video, extract:\n• 1 × 60-sec "hook" clip (the most surprising stat or revelation)\n• 1 × 30-sec "tip" clip (one actionable takeaway)\n• 1 × 45-sec "case study" clip (before/after numbers)\n\nPlatform distribution:\n• TikTok: Post all clips. Use #smallbusiness #merchantservices #creditcardfees\n• Instagram Reels: Same clips. Tag local business accounts\n• LinkedIn: Post clips as native video (not YouTube links)\n• Facebook Business page: Post all clips\n\nCaption format for all short-form:\nLine 1: Bold hook ("Your processor made $1,200 off you last month.")\nLine 2-3: Setup\nLine 4+: Payoff / lesson\nFinal line: "Free statement review → link in bio"`,
      },
      {
        id: "pod-3", label: "Host one free 'Slash Your Processing Fees' webinar per month",
        cost: "Free (Zoom free tier)", impact: "high", speed: "weeks",
        detail: "A 30-minute free webinar teaching merchants how to read their statement is both a lead magnet and a conversion tool. At the end, offer a free analysis for every attendee. Target 20–50 attendees. Even 10 attendees = 2–5 new merchants if you present well.",
        template: `Webinar structure (30 minutes):\n\n0:00 — Intro (2 min)\n"Welcome. I'm [Name] from Liberty Bancard. In the next 30 minutes I'm going to show you exactly how to read your merchant statement and find out if you're overpaying — and how much."\n\n2:00 — The problem (5 min)\nHow processor fees work. Why statements are confusing by design. Show a real statement (redacted).\n\n7:00 — The breakdown (10 min)\nLive walkthrough: here's interchange, here's assessment, here's the markup. Show effective rate calculation.\n\n17:00 — Real case studies (5 min)\n2–3 before/after examples with real numbers.\n\n22:00 — Q&A (5 min)\n\n27:00 — Close (3 min)\n"Every person on this call can get a free statement review. Just go to [link] and upload yours. We'll send you the full breakdown within 24 hours."\n\nPromotion:\n• LinkedIn post + event\n• Email existing list\n• Post in Facebook groups\n• Eventbrite free listing\n• Partner CPAs can invite their clients`,
      },
    ],
  },

  // ── STRATEGIC PARTNERSHIPS ────────────────────────────────────────────────────
  {
    id: "partnerships",
    title: "Strategic Partnerships & Integrations",
    icon: Handshake,
    color: "border-emerald-500",
    description: "The highest-leverage partnerships put you in front of merchants at the exact moment they're thinking about their finances — inside the tools they already use every day.",
    weeklyTarget: "+50–200 signups/week at maturity",
    tasks: [
      {
        id: "part-1", label: "Apply to QuickBooks ProAdvisor referral network",
        cost: "Free", impact: "high", speed: "months",
        detail: "QuickBooks has millions of small business users. The ProAdvisor community is full of bookkeepers and accountants who can refer merchants. Getting listed as a recommended payment processor for QuickBooks users is a major lead channel.",
        link: "https://quickbooks.intuit.com/accountants/proadvisor/", linkLabel: "QuickBooks ProAdvisor Program",
      },
      {
        id: "part-2", label: "Apply to Xero Partner Program",
        cost: "Free", impact: "medium", speed: "months",
        detail: "Xero is used by 3M+ small businesses. Their partner directory gets searched by merchants looking for payment solutions.",
        link: "https://www.xero.com/us/partners/", linkLabel: "Xero Partner Program",
      },
      {
        id: "part-3", label: "Partner with local POS system resellers",
        cost: "Free", impact: "medium", speed: "months",
        detail: "POS resellers (Clover dealers, PAX dealers, Toast resellers) are talking to merchants who need processing. Offer a referral fee for every merchant they send who signs up.",
        template: `POS reseller partnership pitch:\n\n"Hi [Name],\n\nI run Liberty Bancard — we focus purely on the processing side while you handle the hardware. I think we could send each other a lot of business.\n\nEvery merchant you install hardware for needs processing. We offer interchange-plus pricing that's typically 0.5–1% lower than what the hardware company's default processor charges.\n\nWe pay $150–$300 per successful merchant referral.\n\nAnd vice versa — when our merchants need new equipment, we refer them to you.\n\nWould you be open to a quick call?"`,
      },
      {
        id: "part-4", label: "Approach SCORE and SBA with a free merchant education offer",
        cost: "Free", impact: "medium", speed: "months",
        detail: "SCORE mentors advise thousands of small businesses. SBA offices run workshops. Offer to do a free 30-min 'Understanding Your Payment Processing Costs' session for their clients. You become the de facto expert they refer to.",
        template: `SCORE/SBA email pitch:\n\n"Hi [Name],\n\nI work with small business owners on payment processing and I've noticed that understanding merchant fees is a consistent knowledge gap — most business owners have no idea what they're actually paying.\n\nI'd love to offer your clients a free 30-minute workshop: 'How to Read Your Merchant Statement and Find Hidden Fees.' No sales pitch — purely educational.\n\nIn my experience, this is one of the highest-ROI sessions for small business owners because the savings are immediate and tangible.\n\nWould this be something your chapter would be interested in?"`,
      },
      {
        id: "part-5", label: "Join your local Chamber of Commerce and become a payment expert resource",
        cost: "$200–$500/year", impact: "medium", speed: "months",
        detail: "Chamber members refer each other constantly. Sponsor the monthly coffee meeting ($50–100). Offer a free statement review as a member benefit. Speak at one event per quarter.",
      },
      {
        id: "part-6", label: "Build relationships with business lenders and factoring companies",
        cost: "Free", impact: "medium", speed: "months",
        detail: "Business lenders talk to merchants who are growing and need better cash flow. Better payment processing = better cash flow. Natural partnership.",
        template: `Lender partnership pitch:\n\n"Hi [Name],\n\nI noticed you work with small businesses on financing. I run a merchant services company and I think there's a natural fit.\n\nWhen a business is looking at financing, their payment processing costs are often an overlooked cash flow lever — we frequently find merchants can recover $300–$800/month just by switching processors.\n\nWould you be open to referring clients for a free analysis? No pressure on your end — just a value-add for your clients. We pay $200 per successful referral."`,
      },
    ],
  },

  // ── COMMUNITY ─────────────────────────────────────────────────────────────────
  {
    id: "community",
    title: "Community & Networking",
    icon: Users,
    color: "border-orange-500",
    description: "In-person and community relationships close at 3–5x the rate of cold digital outreach. These channels are slow to start but produce high-quality, pre-sold leads.",
    weeklyTarget: "+10–50 signups/week",
    tasks: [
      {
        id: "com-1", label: "Join BNI (Business Network International) chapter",
        cost: "$500–700/year", impact: "high", speed: "months",
        detail: "BNI is a structured referral network. One member per industry per chapter. As the payment processing member, every other member refers their clients to you. Average BNI member gives and receives 20–40 referrals/year. ROI is almost always positive within 6 months.",
        link: "https://www.bni.com/find-a-chapter", linkLabel: "Find a BNI Chapter",
      },
      {
        id: "com-2", label: "Speak at one industry event or business association per month",
        cost: "Free (usually)", impact: "high", speed: "months",
        detail: "Offer to speak at restaurant association meetings, dental study clubs, retail associations. A 20-minute talk on 'Understanding Your Payment Processing Costs' positions you as the go-to expert.",
        template: `Talk abstract for event organizers:\n\n"Understanding Your Merchant Statement: How to Find Hidden Fees and Negotiate Better Rates"\n\n20-minute presentation covering:\n• How payment processing fees actually work (plain English)\n• How to read your merchant statement in 5 minutes\n• What's negotiable and what isn't\n• Industry-average rates by business type\n• 3 questions to ask your processor right now\n\nAttendees leave with a practical checklist and the ability to evaluate their own statement.\n\n[Speaker name] has reviewed 3,200+ merchant statements and helped businesses recover an average of $640/month in unnecessary fees.`,
      },
      {
        id: "com-3", label: "Attend 2 local networking events per week and give the 'free analysis' pitch",
        cost: "Free–$20/event", impact: "medium", speed: "immediate",
        detail: "The pitch at any networking event: 'I run a payment processing company. We do a free statement review for any business that accepts credit cards — we'll tell you exactly what you're paying and what you should be paying. Takes 24 hours, no obligation. Want the link?' This is your best in-person pitch — simple, valuable, no pressure.",
        template: `30-second elevator pitch:\n\n"I run Liberty Bancard. We help small businesses figure out if they're overpaying on their payment processing fees — which most of them are.\n\nWe do a free analysis — you send us your merchant statement, we send you back a breakdown in 24 hours showing exactly what you're paying versus what you should be paying.\n\nNo pitch, no obligation. Just numbers.\n\nDo you accept credit cards at your business? [Yes] — here's the link. [pulls up phone] Takes 2 minutes to upload."`,
      },
      {
        id: "com-4", label: "Create a 'Founding Merchant' exclusive program",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Offer the first 100 merchants who join a 'Founding Merchant' status with locked-in rates, dedicated rep, and lifetime referral bonuses. Creates urgency, exclusivity, and word of mouth. Market this on LinkedIn and in communities.",
        template: `Founding Merchant announcement:\n\n"We're opening 100 Founding Merchant spots at Liberty Bancard.\n\nWhat you get:\n• Locked-in interchange-plus pricing — your rate never increases\n• Dedicated account manager (direct cell, not a queue)\n• $150 referral bonus (instead of $100) for life\n• Early access to new products and hardware\n\nWhat we ask:\n• One honest Google review after 30 days\n• One referral introduction (not a sale — just an introduction) in your first 90 days\n\nWe're at [N] of 100 spots.\n\n[Application link]"`,
      },
    ],
  },

  // ── REVIEW ENGINE ─────────────────────────────────────────────────────────────
  {
    id: "reviews",
    title: "Review Generation Engine",
    icon: Star,
    color: "border-amber-500",
    description: "Reviews drive organic signups two ways: they improve your Google ranking (more impressions) and they convert skeptical leads (social proof). Every review is a permanent asset.",
    weeklyTarget: "+10–30 signups/week from trust signal lift",
    tasks: [
      {
        id: "rev-1", label: "Set up automated Google review request in GHL (30 days after merchant goes live)",
        cost: "Free", impact: "high", speed: "weeks",
        detail: "The best time to ask for a review is 30 days after a merchant goes live — they've seen their first lower statement and they're happy. Automate this in GHL: trigger = LB-LIVE tag + 30 day wait → send review request SMS + email.",
        template: `Review request SMS (Day 30 after go-live):\n"Hi [Name], it's been 30 days since you switched to Liberty Bancard. Hopefully you've seen the savings on your statement! If we've earned it, an honest Google review means the world to us and helps other business owners find us: [Google Review Link]. Takes 60 seconds. Thank you! — [Rep Name]"\n\nReview request email (same day):\nSubject: How are things going? (Quick ask)\n\nHi [Name],\n\nIt's been about a month since you switched to Liberty Bancard. I wanted to check in and see how things are going — any questions, issues, or anything we can improve?\n\nIf everything's been smooth, I have one small ask: an honest Google review. It helps other business owners find us and takes about 60 seconds.\n\n[Google Review Link]\n\nEither way, thank you for trusting us with your business.\n\n— [Name]`,
      },
      {
        id: "rev-2", label: "Personally reach out to your 10 happiest merchants for reviews today",
        cost: "Free", impact: "high", speed: "immediate",
        detail: "Don't wait for automation. Text or call your 10 best merchants personally. Personal asks convert at 50–70%. Automated asks convert at 10–15%.",
        template: `Personal text to happy merchant:\n"Hey [Name]! Hope business is going well. Quick favor — would you be willing to leave us a Google review? It literally takes 60 seconds and helps us help more businesses like yours. Here's the link: [link]. Thank you so much!"`,
      },
      {
        id: "rev-3", label: "Get listed on Trustpilot and actively collect reviews there",
        cost: "Free", impact: "medium", speed: "weeks",
        detail: "Trustpilot reviews show up in Google search results for branded searches. '100 reviews, 4.8 stars' in search results increases click-through rate 20–40%.",
        link: "https://business.trustpilot.com", linkLabel: "Create Trustpilot Business Account",
      },
      {
        id: "rev-4", label: "Respond to every Google review (positive and negative) within 24 hours",
        cost: "Free", impact: "medium", speed: "immediate",
        detail: "Responding to reviews increases your Google ranking and shows prospects you're responsive. For negative reviews: always acknowledge, never argue, offer to resolve offline.",
        template: `Positive review response:\n"Thank you so much, [Name]! It means a lot to hear this. Helping businesses like yours find savings they didn't know existed is exactly why we do what we do. Please don't hesitate to reach out anytime."\n\nNegative review response:\n"Thank you for the feedback, [Name]. I'm sorry your experience wasn't what you expected — that's not the standard we hold ourselves to. I'd like to understand what happened and make it right. Please call me directly at [phone] or email [email] and I'll personally handle it."`,
      },
    ],
  },

  // ── PLATFORM BUILDS ───────────────────────────────────────────────────────────
  {
    id: "builds",
    title: "Platform Features to Build (Growth Unlocks)",
    icon: Rocket,
    color: "border-indigo-500",
    description: "These are features to build inside this platform that directly accelerate organic growth. Each one creates a viral or referral loop that compounds over time.",
    weeklyTarget: "Unlocks 100–300 additional signups/week",
    tasks: [
      {
        id: "build-1", label: "Build 'Share My Savings' viral page — post-analysis shareable result",
        cost: "Dev time", impact: "high", speed: "weeks",
        detail: "After a merchant analysis is completed, generate a branded results card at a unique URL: 'Liberty Bancard found I was overpaying by $782/month.' With social share buttons for LinkedIn, Facebook, and Twitter. This is a free viral loop — every satisfied merchant becomes a distributor.",
      },
      {
        id: "build-2", label: "Build embeddable savings calculator widget for partner websites",
        cost: "Dev time", impact: "high", speed: "weeks",
        detail: "A small JavaScript embed that CPAs, bookkeepers, and partners can put on their own websites. Widget shows 'Estimate Your Processing Savings' — inputs volume and current rate, shows estimated savings, links to /upload-statement with partner referral code pre-baked. Every embed is a permanent lead source.",
      },
      {
        id: "build-3", label: "Build /partners/cpa and /partners/bookkeeper landing pages",
        cost: "Dev time", impact: "high", speed: "weeks",
        detail: "Dedicated landing pages for CPA and bookkeeper partners that speak their language: 'Your clients are asking about processing fees. Here's how to help them — and earn a residual income doing it.' Include: how the program works, commission structure, testimonials from other financial professionals, simple application.",
      },
      {
        id: "build-4", label: "Build a 'Founding Merchant' application page",
        cost: "Dev time", impact: "medium", speed: "weeks",
        detail: "A dedicated /founding-merchant page with a countdown (100 spots, [N] remaining). Application form. Auto-sends welcome email via GHL. Creates urgency and exclusivity without paid ads.",
      },
      {
        id: "build-5", label: "Add 'Refer a Friend' button to merchant portal and post-analysis page",
        cost: "Dev time", impact: "high", speed: "weeks",
        detail: "Surface the referral program at the highest-satisfaction moments: (1) right after analysis results are shown, (2) inside the merchant portal dashboard. 'Know a business owner who'd benefit from this? Send them your referral link: [link]. You earn $100 when they sign up.'",
      },
      {
        id: "build-6", label: "Build Google review automation into GHL sequence (30-day post-live trigger)",
        cost: "GHL config only", impact: "high", speed: "weeks",
        detail: "In GHL: when tag LB-LIVE is applied → wait 30 days → send review request SMS + email (templates in Reviews tab). This is pure automation — set it up once, runs forever.",
      },
      {
        id: "build-7", label: "Add newsletter signup with 'Statement Decoder PDF' offer to all blog posts",
        cost: "Dev time", impact: "medium", speed: "weeks",
        detail: "Add an inline signup form to every blog post: 'Download The Merchant Statement Decoder — free PDF guide.' Captures email → enters GHL sequence → receives PDF → enters nurture sequence. Converts blog readers into leads.",
      },
      {
        id: "build-8", label: "Build a referral leaderboard for affiliates",
        cost: "Dev time", impact: "medium", speed: "weeks",
        detail: "Show top referrers in the affiliate dashboard. Even anonymous ('Referrer #1 — 47 referrals this month'). Gamification increases referral activity 20–40%. Add monthly prizes for top referrers.",
      },
    ],
  },

  // ── WEEKLY TRACKER ───────────────────────────────────────────────────────────
  {
    id: "tracker",
    title: "Weekly Activity Tracker",
    icon: Target,
    color: "border-teal-500",
    description: "The habits that compound. Do these every week without fail. Consistency beats intensity.",
    weeklyTarget: "The base cadence for all channels",
    tasks: [
      { id: "tr-1", label: "Post 3× on LinkedIn (Mon/Wed/Fri)", cost: "Free", impact: "high", speed: "immediate", detail: "Statement teardown, myth bust, or case study. Real numbers. No fluff." },
      { id: "tr-2", label: "Answer 5–10 Reddit/Quora questions", cost: "Free", impact: "medium", speed: "immediate", detail: "30 minutes daily in r/smallbusiness, r/entrepreneur, and vertical subreddits." },
      { id: "tr-3", label: "Publish 1 YouTube video", cost: "Free", impact: "high", speed: "weeks", detail: "Record, edit in CapCut, publish. Clip 2–3 short-form versions for TikTok and Reels." },
      { id: "tr-4", label: "Publish 2 blog posts targeting keyword research list", cost: "Free", impact: "high", speed: "months", detail: "Work through the priority blog post list from Phase 2 in order." },
      { id: "tr-5", label: "Send 20 LinkedIn connection requests to CPAs and bookkeepers", cost: "Free", impact: "high", speed: "months", detail: "Search: 'CPA [state]', 'QuickBooks ProAdvisor', 'bookkeeper small business'. Connect + follow up in 3 days." },
      { id: "tr-6", label: "Respond to 3 HARO queries", cost: "Free", impact: "high", speed: "weeks", detail: "Check HARO emails (morning, midday, evening sends). Respond same-day — journalists pick quickly." },
      { id: "tr-7", label: "Post on GBP (Google Business Profile)", cost: "Free", impact: "medium", speed: "immediate", detail: "Repurpose your LinkedIn post as a GBP post. 5 minutes. Improves local search ranking." },
      { id: "tr-8", label: "Request 1 review from a happy merchant", cost: "Free", impact: "high", speed: "immediate", detail: "Personal text or call. Don't rely on automation alone for reviews." },
      { id: "tr-9", label: "Send the weekly newsletter to email list", cost: "Free", impact: "medium", speed: "weeks", detail: "One insight, one case study, one CTA. Under 400 words. Consistent cadence builds trust." },
      { id: "tr-10", label: "Follow up with 10 partner prospects (CPAs/bookkeepers) in pipeline", cost: "Free", impact: "high", speed: "months", detail: "Track partner outreach in a simple spreadsheet: Name, Company, Date contacted, Status, Next action." },
      { id: "tr-11", label: "Check and respond to all reviews (Google, Trustpilot, BBB)", cost: "Free", impact: "medium", speed: "immediate", detail: "Every review responded to within 24 hours. Set a Google alert for your brand name." },
      { id: "tr-12", label: "Attend 1 local networking event", cost: "Free–$20", impact: "medium", speed: "immediate", detail: "Chamber, BNI visitors day, industry association, Rotary. Always have the 30-second pitch ready." },
    ],
  },
];

// ─── Timeline table ───────────────────────────────────────────────────────────

const TIMELINE = [
  { milestone: "50 signups/week", when: "Week 2–3", drivers: "GBP claimed + referral activation + LinkedIn started" },
  { milestone: "100 signups/week", when: "Week 4–6", drivers: "Partner outreach + Reddit + Facebook groups + CRO improvements live" },
  { milestone: "250 signups/week", when: "Week 8–12", drivers: "Blog posts starting to rank + YouTube channel + 10–20 active partners" },
  { milestone: "500 signups/week", when: "Month 4–5", drivers: "SEO compounding + partner referrals + review engine running + video SEO" },
  { milestone: "1,000 signups/week", when: "Month 5–7", drivers: "All channels firing + viral share features + partner network at 50+ + YouTube ranking" },
];

// ─────────────────────────────────────────────────────────────────────────────
// TAB: TOOLS
// ─────────────────────────────────────────────────────────────────────────────

interface ToolCard {
  name: string;
  description: string;
  href: string;
  external?: boolean;
  icon: React.ComponentType<{ className?: string }>;
}

const INTERNAL_TOOLS: ToolCard[] = [
  { name: "Content Editor", description: "Write, draft with AI, schedule, and publish blog posts that rank for high-value keywords.", href: "/dashboard/content", icon: FileText },
  { name: "SEO Health", description: "Check the titles, descriptions and links of every public page.", href: "/dashboard/seo-health", icon: Search },
  { name: "Reports", description: "Lead sources, conversion and revenue.", href: "/dashboard/reporting", icon: BarChart2 },
  { name: "Affiliate Dashboard", description: "Track affiliate signups, referral codes, commission payouts, and top performers.", href: "/dashboard/affiliates", icon: Gift },
  { name: "GHL workflows", description: "Keep a note of the GoHighLevel workflows. The CRM sets the timing, so they are not needed to start.", href: "/dashboard/integrations", icon: Zap },
  { name: "Sequences", description: "Build and manage multi-step outreach sequences for cold, warm, and nurture leads.", href: "/dashboard/sequences", icon: Mail },
  { name: "Contacts", description: "Every contact, with stage, tags and last activity.", href: "/dashboard/contacts", icon: Users },
  { name: "Partner Portal", description: "What a partner sees: their merchants, commission and shared files.", href: "/partners/portal", icon: Handshake },
  { name: "GHL sequence guide", description: "The design of all 6 sequences: inbound, cold, reply, statement, proposal and long term.", href: "/dashboard/ghl-sequence-guide", icon: BookOpen },
  { name: "Outreach", description: "Import businesses, find their details and prepare first messages.", href: "/dashboard/outreach", icon: Megaphone },
  { name: "Retention Campaigns", description: "Follow up with merchants who may leave.", href: "/dashboard/retention-campaigns", icon: Target },
  { name: "Operator Dashboard", description: "Sending, stuck leads and connection problems.", href: "/dashboard/operator", icon: BarChart3 },
];

const EXTERNAL_TOOLS: ToolCard[] = [
  { name: "Hotjar", description: "Free heatmaps and session recordings. Install on /upload-statement, /free-analysis, and homepage. Review after 500 sessions.", href: "https://www.hotjar.com", external: true, icon: BarChart2 },
  { name: "Google Business Profile", description: "Claim and optimize your GBP listing. 'Merchant services near me' converts at 15–25%. Most important free lead channel.", href: "https://business.google.com", external: true, icon: Globe },
  { name: "Trustpilot (Free)", description: "Set up your free business profile to collect and display reviews. Sync review requests via GHL.", href: "https://business.trustpilot.com", external: true, icon: Star },
  { name: "HARO / Connectively", description: "Get quoted in journalist stories as a payment processing expert. Sends 3 emails/day with query opportunities.", href: "https://www.connectively.us", external: true, icon: Mic },
  { name: "Canva (Free)", description: "Create LinkedIn graphics, YouTube thumbnails, one-pagers, and social proof assets without a designer.", href: "https://www.canva.com", external: true, icon: PenLine },
];

function ToolsTab() {
  const row = "flex min-h-11 flex-col py-3 hover:bg-muted/40";
  return (
    <div className="space-y-6">
      <section><h4 className="text-sm font-semibold">In this CRM</h4>
        <ul className="grid gap-x-8 md:grid-cols-2">{INTERNAL_TOOLS.map(tool => (
          <li key={tool.name} className="border-b"><Link href={tool.href} className={row} data-testid={`tool-card-${tool.name.toLowerCase().replace(/\s+/g, "-")}`}>
            <span className="text-sm font-medium text-primary underline underline-offset-2">{tool.name}</span><span className="mt-0.5 text-sm text-muted-foreground">{tool.description}</span></Link></li>))}</ul>
      </section>
      <section><h4 className="text-sm font-semibold">Outside tools</h4>
        <ul className="grid gap-x-8 md:grid-cols-2">{EXTERNAL_TOOLS.map(tool => (
          <li key={tool.name} className="border-b"><a href={tool.href} target="_blank" rel="noopener noreferrer" className={row} data-testid={`tool-card-ext-${tool.name.toLowerCase().replace(/\s+/g, "-")}`}>
            <span className="text-sm font-medium text-primary underline underline-offset-2">{tool.name}<span className="sr-only"> (opens in a new tab)</span></span><span className="mt-0.5 text-sm text-muted-foreground">{tool.description}</span></a></li>))}</ul>
      </section>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: PARTNER PIPELINE
// ─────────────────────────────────────────────────────────────────────────────

type PartnerStatus = "Not Contacted" | "Sent" | "Connected" | "Call Booked" | "Active Partner" | "Passed";
type PartnerType = "CPA" | "Bookkeeper" | "Insurance" | "Lender" | "Other";

interface PartnerRow {
  id: string;
  name: string;
  company: string;
  type: PartnerType;
  dateContacted: string;
  status: PartnerStatus;
  notes: string;
  nextAction: string;
}

const PARTNER_STATUSES: PartnerStatus[] = ["Not Contacted", "Sent", "Connected", "Call Booked", "Active Partner", "Passed"];
const PARTNER_TYPES: PartnerType[] = ["CPA", "Bookkeeper", "Insurance", "Lender", "Other"];

const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  "Not Contacted": "Not contacted", "Sent": "Message sent", "Connected": "Connected", "Call Booked": "Call booked", "Active Partner": "Active partner", "Passed": "Not interested",
};

const LS_PARTNERS = "gp_partner_pipeline_v1";

function generateId() { return Math.random().toString(36).slice(2, 10); }

const PARTNER_FIELDS = [["name", "Name", true], ["company", "Company", false], ["nextAction", "Next step", false]] as const;

function PartnerForm({ start, existing, onSave, onCancel }: { start: PartnerRow; existing: boolean; onSave: (row: PartnerRow) => void; onCancel: () => void }) {
  const [draft, setDraft] = useState(start);
  const [problem, setProblem] = useState("");
  const kind = existing ? "partner" : "new-partner";
  const set = (change: Partial<PartnerRow>) => { setDraft(current => ({ ...current, ...change })); setProblem(""); };
  return (
    <form className="space-y-3 border-b pb-4" onSubmit={event => { event.preventDefault(); if (!draft.name.trim()) setProblem("Enter the partner's name."); else onSave({ ...draft, name: draft.name.trim() }); }}>
      <h3 className="text-sm font-semibold">{existing ? "Edit partner" : "Add a partner"}</h3>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PARTNER_FIELDS.map(([field, label, required]) => <label key={field} className="grid gap-1 text-sm font-medium">{label}{required ? " *" : ""}
          <Input className="min-h-11" value={draft[field]} maxLength={200} aria-invalid={field === "name" && !!problem} onChange={e => set({ [field]: e.target.value })} data-testid={`input-${kind}-${field === "nextAction" ? "next" : field}`} /></label>)}
        <label className="grid gap-1 text-sm font-medium">Type
          <select className="min-h-11 rounded-md border bg-background px-3 text-base md:text-sm" value={draft.type} onChange={e => set({ type: e.target.value as PartnerType })}>{PARTNER_TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Status
          <select className="min-h-11 rounded-md border bg-background px-3 text-base md:text-sm" value={draft.status} onChange={e => set({ status: e.target.value as PartnerStatus })}>{PARTNER_STATUSES.map(t => <option key={t} value={t}>{PARTNER_STATUS_LABEL[t]}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-medium">Date contacted
          <Input type="date" className="min-h-11" value={draft.dateContacted} onChange={e => set({ dateContacted: e.target.value })} data-testid={`input-${kind}-date`} /></label>
      </div>
      <label className="grid gap-1 text-sm font-medium">Notes
        <Textarea rows={2} value={draft.notes} maxLength={2000} onChange={e => set({ notes: e.target.value })} data-testid={`input-${kind}-notes`} /></label>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="min-h-11" data-testid={existing ? "button-partner-save" : "button-new-partner-save"}>{existing ? "Save partner" : "Add partner"}</Button>
        <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

function PartnerPipelineTab() {
  const { toast } = useToast();
  const [rows, setRows] = useState<PartnerRow[]>(() => { const saved = readLocal<PartnerRow[]>(LS_PARTNERS, []); return Array.isArray(saved) ? saved : []; });
  const [editing, setEditing] = useState<PartnerRow | null>(null);
  const [deleting, setDeleting] = useState<PartnerRow | null>(null);

  useEffect(() => { saveLocal(LS_PARTNERS, rows); }, [rows]);

  const count = (...statuses: PartnerStatus[]) => rows.filter(r => statuses.includes(r.status)).length;
  const existing = !!editing && rows.some(row => row.id === editing.id);

  function save(row: PartnerRow) {
    setRows(prev => existing ? prev.map(r => r.id === row.id ? row : r) : [row, ...prev]);
    setEditing(null);
    toast({ title: existing ? "Partner saved" : "Partner added" });
  }

  function exportCSV() {
    const header = ["Name", "Company", "Type", "Date contacted", "Status", "Notes", "Next step"];
    // A cell that starts like a formula is quoted so a spreadsheet shows it as text.
    const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
    const lines = rows.map(r => [r.name, r.company, r.type, r.dateContacted, PARTNER_STATUS_LABEL[r.status], r.notes, r.nextAction].map(v => cell(v || "")).join(","));
    const url = URL.createObjectURL(new Blob([[header.join(","), ...lines].join("\n")], { type: "text/csv" }));
    const a = document.createElement("a"); a.href = url; a.download = "partner-list.csv"; a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{rows.length === 0 ? "No partners yet." : `${count("Active Partner")} active, ${count("Sent", "Connected", "Call Booked")} in progress, ${count("Not Contacted")} not contacted.`}</p>
        <div className="flex gap-2">
          <Button variant="outline" className="min-h-11" onClick={exportCSV} disabled={rows.length === 0} data-testid="button-partner-export">Export CSV</Button>
          <Button className="min-h-11" disabled={!!editing} onClick={() => setEditing({ id: generateId(), name: "", company: "", type: "CPA", dateContacted: "", status: "Not Contacted", notes: "", nextAction: "" })} data-testid="button-partner-add">Add partner</Button>
        </div>
      </div>
      {editing && <PartnerForm key={editing.id} start={editing} existing={existing} onSave={save} onCancel={() => setEditing(null)} />}
      {rows.length === 0 && !editing ? <p className="text-sm text-muted-foreground">Add the accountants, bookkeepers, insurers and lenders you want to work with.</p> : (
        <ul className="divide-y">{rows.map(row => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3" data-testid={`row-partner-${row.id}`}>
            <div className="min-w-0 flex-1 basis-64">
              <p className="break-words text-sm font-medium">{row.name}{row.company && <span className="font-normal text-muted-foreground"> · {row.company}</span>}</p>
              <p className="text-xs text-muted-foreground">{row.type} · {PARTNER_STATUS_LABEL[row.status]} · {row.dateContacted ? `Contacted ${formatBusinessDate(row.dateContacted)}` : "No contact date"}</p>
              {row.nextAction && <p className="mt-1 break-words text-sm">Next: {row.nextAction}</p>}
              {row.notes && <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">{row.notes}</p>}
            </div>
            <div className="flex gap-2">
              <Button variant="ghost" className="min-h-11" onClick={() => setEditing(row)} disabled={!!editing} aria-label={`Edit ${row.name}`} data-testid={`button-partner-edit-${row.id}`}>Edit</Button>
              <Button variant="ghost" className="min-h-11 text-destructive" onClick={() => setDeleting(row)} disabled={!!editing} aria-label={`Delete ${row.name}`} data-testid={`button-partner-delete-${row.id}`}>Delete</Button>
            </div>
          </li>))}</ul>
      )}
      <ConfirmDialog open={!!deleting} title="Delete this partner?" description={`${deleting?.name} and the notes are removed from this browser. This cannot be undone.`} confirmLabel="Delete partner" destructive onConfirm={() => { setRows(prev => prev.filter(r => r.id !== deleting?.id)); setDeleting(null); toast({ title: "Partner deleted" }); }} onClose={() => setDeleting(null)} testId="dialog-delete-partner" />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: CONTENT REPURPOSING
// ─────────────────────────────────────────────────────────────────────────────

const LS_REPURPOSE_WEEK = "gp_repurpose_week_v1";

interface ContentOutput {
  id: string;
  label: string;
  format: string;
  template: string;
}

const CONTENT_OUTPUTS: ContentOutput[] = [
  {
    id: "linkedin", label: "LinkedIn Post", format: "300–500 words",
    template: `📊 Statement Teardown — [MERCHANT TYPE]

I reviewed a [MERCHANT TYPE]'s merchant statement today.

Here's what I found:
• Total processing volume: $[VOLUME]
• Interchange (base cost): $[INTERCHANGE]
• Processor markup: $[MARKUP] ← This is the problem
• Effective rate: [RATE]%
• What they should be paying: [TARGET_RATE]%

That's $[MONTHLY_SAVINGS]/month in unnecessary fees.
$[ANNUAL_SAVINGS]/year.

And they had no idea.

If you accept credit cards and haven't reviewed your statement in the last 12 months — when was the last time you looked at what your processor is actually making off you?

[Upload link in first comment]`,
  },
  {
    id: "blog", label: "Blog Post", format: "1,500–2,500 words",
    template: `Title: How We Helped a [MERCHANT TYPE] Save $[MONTHLY_SAVINGS]/Month on Payment Processing

Introduction:
When [MERCHANT_NAME] came to us, they were paying [OLD_RATE]% on $[VOLUME]/month in credit card volume. They assumed their rates were "standard" — their processor had told them so.

They were wrong.

[SECTION 1: What we found on the statement]
The first thing we look at is the effective rate — total fees divided by total volume. [MERCHANT_NAME]'s was [OLD_RATE]%. For a [MERCHANT TYPE], industry average is [INDUSTRY_AVG]%.

[SECTION 2: Breaking down where the money went]
Interchange: $[INTERCHANGE] (this is fixed — set by Visa/Mastercard)
Processor markup: $[MARKUP] ← 100% negotiable

[SECTION 3: What changed]
We moved them to interchange-plus pricing...

[SECTION 4: Results]
New effective rate: [NEW_RATE]%
Monthly savings: $[MONTHLY_SAVINGS]
Annual savings: $[ANNUAL_SAVINGS]

[CTA]
Want to see what you're actually paying? Upload your statement for a free 24-hour analysis → [LINK]`,
  },
  {
    id: "youtube", label: "YouTube Video Script", format: "5–10 min video",
    template: `TITLE: I Reviewed a [MERCHANT TYPE]'s Merchant Statement — Here's What I Found

HOOK (0:00–0:20):
"This [MERCHANT TYPE] was paying $[MONTHLY_SAVINGS] more per month than they needed to. They had no idea. Today I'm going to show you exactly what I found and how we fixed it."

INTRO (0:20–1:00):
"Hey everyone — [NAME] from Liberty Bancard. We do free merchant statement reviews, and today I'm walking through a real example — I've anonymized the details. Let's get into it."

[SCREEN SHARE: Statement PDF]

BREAKDOWN (1:00–5:00):
• Show the statement header
• Circle the total fees line
• Calculate the effective rate live: [TOTAL_FEES] / [VOLUME] = [RATE]%
• Compare to industry benchmark
• Highlight the markup section

WHAT WE DID (5:00–7:00):
• Moved to interchange-plus pricing
• Renegotiated the per-transaction fee
• Removed the monthly "service fee"

RESULTS (7:00–8:30):
• Before: $[OLD_MONTHLY_FEES]/month
• After: $[NEW_MONTHLY_FEES]/month
• Savings: $[MONTHLY_SAVINGS]/month

OUTRO / CTA (8:30–9:00):
"If you want to see what you're paying, drop your statement at the link below. It's free, takes 2 minutes, and we'll have your analysis back within 24 hours. See you in the next one."`,
  },
  {
    id: "short1", label: "Short-Form Clip #1 (Hook)", format: "30–60 sec",
    template: `HOOK CLIP — "The Number on Your Statement Nobody Talks About"

[Open on statement screenshot or talking head]

"There's a number on your merchant statement that your processor hopes you never look at.

It's called the processor markup — and it's the difference between what Visa charges and what you actually pay.

For this [MERCHANT TYPE], that number was [MARKUP_PCT]%.

On $[VOLUME]/month, that's $[MARKUP_DOLLARS].

Every. Single. Month.

We got them to [NEW_MARKUP_PCT]% — saving them $[MONTHLY_SAVINGS]/month.

Link in bio to get your statement reviewed free."

[END CARD with link]`,
  },
  {
    id: "short2", label: "Short-Form Clip #2 (Results)", format: "30–60 sec",
    template: `RESULTS CLIP — "Before and After"

[Split screen or text animation]

"Before Liberty Bancard: $[OLD_MONTHLY_FEES]/month
After Liberty Bancard: $[NEW_MONTHLY_FEES]/month

That's $[MONTHLY_SAVINGS] back in their pocket. Every month. Forever.

[MERCHANT TYPE]. $[VOLUME]/month in volume.

They switched in [SWITCH_TIME] days.

Free analysis at [LINK]. Takes 2 minutes."`,
  },
  {
    id: "short3", label: "Short-Form Clip #3 (Education)", format: "30–60 sec",
    template: `EDUCATION CLIP — "What Is Your Effective Rate?"

"Most merchants have no idea what their effective rate is. Here's how to calculate it in 10 seconds.

Take your total processing fees for the month. Divide by your total processing volume.

Example: $2,400 in fees ÷ $85,000 in volume = 2.82% effective rate.

Here's what it should be for your industry:
• Restaurant: 2.2–2.5%
• Retail: 1.9–2.4%
• Medical: 2.0–2.6%

If you're above those numbers, you're overpaying.

Upload your statement at [LINK] — we'll tell you in plain English exactly where you stand."`,
  },
  {
    id: "reddit", label: "Reddit Answer", format: "200–400 words",
    template: `[In response to: "Are my credit card processing fees too high?"]

Hard to say without seeing the statement, but here's how to check yourself in about 30 seconds:

Take your total processing fees for the month and divide by your total volume. That's your effective rate.

Example: $2,100 in fees ÷ $78,000 in volume = 2.69%

Industry benchmarks:
• Restaurant: 2.2–2.8%
• Retail: 1.9–2.5%  
• Medical: 2.0–2.6%
• E-commerce: 2.5–3.2%

If you're above those numbers, there's room to improve.

The key thing to look at is your "processor markup" — it's the line on your statement that shows what your processor is charging on top of interchange (the base rate set by Visa/Mastercard). The markup is 100% negotiable. The interchange is not.

For context, I reviewed a [MERCHANT TYPE] recently paying [OLD_RATE]% effective rate. We got them to [NEW_RATE]%. That's $[MONTHLY_SAVINGS]/month they're now keeping.

Happy to look at your statement if you want a real breakdown — link in my profile. No cost, no obligation, results in 24 hours.`,
  },
  {
    id: "newsletter", label: "Newsletter Section", format: "150–250 words",
    template: `📊 CASE STUDY OF THE WEEK

This week we reviewed a [MERCHANT TYPE] processing $[VOLUME]/month.

What we found:
Their effective rate was [OLD_RATE]% — about [DELTA_PCT]% above industry average for their category.

The culprit: a "non-qualified surcharge" of [NQ_RATE]% applied to most of their card volume, plus a monthly "service fee" of $[SERVICE_FEE] that wasn't providing any visible value.

What we did:
→ Moved them to interchange-plus pricing
→ Eliminated the NQ surcharge
→ Renegotiated the per-transaction fee from $[OLD_PER_TRANS] to $[NEW_PER_TRANS]

The result:
New effective rate: [NEW_RATE]%
Monthly savings: $[MONTHLY_SAVINGS]
Annual savings: $[ANNUAL_SAVINGS]

Time to switch: [SWITCH_TIME] business days.

If you haven't had your statement reviewed in the last 12 months, upload it here for a free analysis → [LINK]`,
  },
];

function ContentRepurposingTab() {
  const { toast } = useToast();
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(LS_REPURPOSE_WEEK) || "{}");
      const weekKey = getWeekKey();
      return saved.week === weekKey ? saved.items : {};
    } catch { return {}; }
  });

  function getWeekKey() {
    const d = new Date();
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
    return `${d.getFullYear()}-W${week}`;
  }

  function toggle(id: string) {
    const next = { ...completed, [id]: !completed[id] };
    setCompleted(next);
    saveLocal(LS_REPURPOSE_WEEK, { week: getWeekKey(), items: next });
  }

  function resetAll() {
    setCompleted({});
    saveLocal(LS_REPURPOSE_WEEK, { week: getWeekKey(), items: {} });
    toast({ title: "Checks cleared" });
  }

  const [resetting, setResetting] = useState(false);
  const doneCount = Object.values(completed).filter(Boolean).length;
  const total = CONTENT_OUTPUTS.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm">{doneCount} of {total} done this week</p>
        <Button variant="outline" className="min-h-11" onClick={() => setResetting(true)} disabled={doneCount === 0} data-testid="button-repurpose-reset">Clear this week</Button>
      </div>
      <p className="text-sm text-muted-foreground">Start with one real statement review. Take out the merchant's name and numbers that identify them, then replace the words in [BRACKETS] before you copy.</p>
      <ConfirmDialog open={resetting} title="Clear this week's checks?" description="Every item goes back to not done." confirmLabel="Clear checks" onConfirm={() => { setResetting(false); resetAll(); }} onClose={() => setResetting(false)} testId="dialog-clear-repurpose" />

      <ul className="divide-y">
        {CONTENT_OUTPUTS.map(output => {
          const done = !!completed[output.id];
          return (
            <li key={output.id} className="py-3" data-testid={`repurpose-item-${output.id}`}>
              <div className="flex items-center gap-1">
                <label className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center"><Checkbox checked={done} onCheckedChange={() => toggle(output.id)} aria-label={`Done: ${output.label}`} data-testid={`check-repurpose-${output.id}`} /></label>
                <p className={`min-w-0 flex-1 text-sm font-medium ${done ? "text-muted-foreground line-through" : ""}`}>{output.label} <span className="font-normal text-muted-foreground">{output.format}</span></p>
              </div>
              <CopyBlock text={output.template} label={`${output.label} text`} />
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: WEEKLY REVIEW
// ─────────────────────────────────────────────────────────────────────────────

const LS_WEEKLY_REVIEW = "gp_weekly_review_v1";

const REVIEW_CHECKLIST = [
  { id: "pull-report", label: "Look at the lead source report", link: "/dashboard/reporting", linkLabel: "Open reports" },
  { id: "channel-check", label: "Check which channels hit or missed their target" },
  { id: "signup-log", label: "Write down this week's signups" },
  { id: "top-channel", label: "Choose next week's main channel" },
  { id: "follow-ups", label: "Assign any follow-up tasks in the CRM", link: "/dashboard/tasks", linkLabel: "Open tasks" },
  { id: "partner-update", label: "Update at least 3 partners in the Partners tab" },
  { id: "content-check", label: "Check progress in the Content reuse tab" },
  { id: "review-request", label: "Ask at least 1 happy merchant for a review" },
  { id: "scorecard-update", label: "Fill in this week's numbers in the Scorecard tab" },
];

interface WeekReview {
  weekKey: string;
  weekLabel: string;
  checklistDone: Record<string, boolean>;
  signupsActual: string;
  signupsTarget: string;
  focusChannel: string;
  notes: string;
  completedAt?: string;
}

function getWeekReviewKey() {
  const d = new Date();
  const jan1 = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - jan1.getTime()) / 86400000 + jan1.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

function getWeekLabel(key: string) {
  const [year, weekStr] = key.split("-W");
  const jan1 = new Date(Number(year), 0, 1);
  const dayOfYear = (Number(weekStr) - 1) * 7 - jan1.getDay() + 1;
  const start = new Date(Number(year), 0, dayOfYear);
  const end = new Date(start); end.setDate(end.getDate() + 6);
  const fmt = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${fmt(start)} – ${fmt(end)}`;
}

function WeeklyReviewTab() {
  const { toast } = useToast();
  const weekKey = getWeekReviewKey();

  const [history, setHistory] = useState<WeekReview[]>(() => {
    try { return JSON.parse(localStorage.getItem(LS_WEEKLY_REVIEW) || "[]"); } catch { return []; }
  });

  const current: WeekReview = history.find(w => w.weekKey === weekKey) || {
    weekKey, weekLabel: getWeekLabel(weekKey),
    checklistDone: {}, signupsActual: "", signupsTarget: "", focusChannel: "", notes: "",
  };

  function updateCurrent(updates: Partial<WeekReview>) {
    const updated = { ...current, ...updates };
    const next = history.filter(w => w.weekKey !== weekKey);
    next.unshift(updated);
    setHistory(next);
    saveLocal(LS_WEEKLY_REVIEW, next);
  }

  function toggleCheck(id: string) {
    updateCurrent({ checklistDone: { ...current.checklistDone, [id]: !current.checklistDone[id] } });
  }

  function completeReview() {
    updateCurrent({ completedAt: new Date().toISOString() });
    toast({ title: "Review finished", description: "It is kept in this browser." });
  }

  const checkedCount = REVIEW_CHECKLIST.filter(i => current.checklistDone[i.id]).length;
  const pastWeeks = history.filter(w => w.weekKey !== weekKey).slice(0, 4);

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-3">
            <h3 className="text-sm font-semibold">This week, {current.weekLabel}</h3>
            <p className="text-sm text-muted-foreground">{checkedCount} of {REVIEW_CHECKLIST.length} checked</p>
            <ul>
              {REVIEW_CHECKLIST.map(item => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-1" data-testid={`review-item-${item.id}`}>
                  <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3 text-sm">
                    <Checkbox checked={!!current.checklistDone[item.id]} onCheckedChange={() => toggleCheck(item.id)} data-testid={`check-review-${item.id}`} />
                    <span className={current.checklistDone[item.id] ? "text-muted-foreground line-through" : ""}>{item.label}</span>
                  </label>
                  {item.link && <Link href={item.link} className="inline-flex min-h-11 items-center text-sm text-primary underline underline-offset-2">{item.linkLabel}</Link>}
                </li>
              ))}
            </ul>
            <div className="grid grid-cols-2 gap-3 border-t pt-3">
              <label className="grid gap-1 text-sm font-medium">Signups wanted<Input className="min-h-11" inputMode="numeric" maxLength={9} value={current.signupsTarget} onChange={e => updateCurrent({ signupsTarget: e.target.value })} data-testid="input-review-target" /></label>
              <label className="grid gap-1 text-sm font-medium">Signups this week<Input className="min-h-11" inputMode="numeric" maxLength={9} value={current.signupsActual} onChange={e => updateCurrent({ signupsActual: e.target.value })} data-testid="input-review-actual" /></label>
            </div>
            <label className="grid gap-1 text-sm font-medium">Main channel for next week<Input className="min-h-11" maxLength={200} value={current.focusChannel} onChange={e => updateCurrent({ focusChannel: e.target.value })} data-testid="input-review-focus" /></label>
            <label className="grid gap-1 text-sm font-medium">Notes<Textarea rows={4} maxLength={4000} placeholder="What worked, what did not, and what to fix next week" value={current.notes} onChange={e => updateCurrent({ notes: e.target.value })} data-testid="input-review-notes" /></label>
            <Button className="min-h-11" onClick={completeReview} data-testid="button-review-complete">Finish review</Button>
            {current.completedAt && <p className="text-sm text-muted-foreground">Finished {formatBusinessDate(current.completedAt)}.</p>}
        </div>

        <div className="space-y-3">
          <h3 className="text-sm font-semibold">Earlier weeks</h3>
          {pastWeeks.length === 0 ? <p className="text-sm text-muted-foreground">No earlier reviews in this browser.</p> : (
            <ul className="divide-y">{pastWeeks.map(w => (
              <li key={w.weekKey} className="space-y-1 py-3 text-sm" data-testid={`past-review-${w.weekKey}`}>
                <p className="font-medium">{w.weekLabel} <span className="font-normal text-muted-foreground">{w.completedAt ? "Finished" : "Not finished"}, {REVIEW_CHECKLIST.filter(i => w.checklistDone[i.id]).length} of {REVIEW_CHECKLIST.length} checked</span></p>
                <p className="text-muted-foreground">Signups: {w.signupsActual || "not recorded"}{w.signupsTarget && ` of ${w.signupsTarget} wanted`}{w.focusChannel && ` · Main channel: ${w.focusChannel}`}</p>
                {w.notes && <p className="line-clamp-3 whitespace-pre-wrap break-words text-muted-foreground">{w.notes}</p>}
              </li>))}</ul>
          )}
        </div>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// TAB: SCORECARD
// ─────────────────────────────────────────────────────────────────────────────

const LS_SCORECARD = "gp_scorecard_v1";

interface ChannelRow {
  id: string;
  channel: string;
  owner: string;
  weeklyTarget: number;
  /** The last four weeks, oldest first. null means no number was entered. */
  weeks: (number | null)[];
}

const DEFAULT_CHANNELS: ChannelRow[] = [
  { id: "linkedin", channel: "LinkedIn", owner: "", weeklyTarget: 3, weeks: [null, null, null, null] },
  { id: "reddit", channel: "Reddit / Quora", owner: "", weeklyTarget: 10, weeks: [null, null, null, null] },
  { id: "blog", channel: "Blog Posts", owner: "", weeklyTarget: 2, weeks: [null, null, null, null] },
  { id: "youtube", channel: "YouTube", owner: "", weeklyTarget: 1, weeks: [null, null, null, null] },
  { id: "haro", channel: "HARO / PR", owner: "", weeklyTarget: 3, weeks: [null, null, null, null] },
  { id: "partner", channel: "Partner Outreach", owner: "", weeklyTarget: 10, weeks: [null, null, null, null] },
  { id: "reviews", channel: "Review Requests", owner: "", weeklyTarget: 3, weeks: [null, null, null, null] },
  { id: "gbp", channel: "Google Business Profile", owner: "", weeklyTarget: 1, weeks: [null, null, null, null] },
  { id: "newsletter", channel: "Newsletter", owner: "", weeklyTarget: 1, weeks: [null, null, null, null] },
];

/** Monday of the week that contains `day`, as a calendar date where the reader is. */
export function mondayOf(day: Date): string {
  const monday = new Date(day.getFullYear(), day.getMonth(), day.getDate() - ((day.getDay() + 6) % 7), 12);
  return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, "0")}-${String(monday.getDate()).padStart(2, "0")}`;
}

/** Moves the four stored weeks on by as many weeks as have passed, leaving weeks nobody filled in empty. */
export function shiftWeeks(weeks: readonly (number | null)[], savedMonday: string | undefined, monday: string): (number | null)[] {
  const passed = savedMonday ? Math.round((Date.parse(monday) - Date.parse(savedMonday)) / 604_800_000) : 1;
  const steps = Number.isFinite(passed) ? Math.min(4, Math.max(0, passed)) : 1;
  return [...weeks, ...Array<null>(steps).fill(null)].slice(-4).map(value => value ?? null);
}

function channelStatus(actual: number | null, target: number) {
  if (target <= 0) return "No target";
  if (actual === null) return "No number yet";
  return actual >= target ? "On target" : "Below target";
}

function ScorecardTab() {
  const mondayKey = mondayOf(new Date());

  const [channels, setChannels] = useState<ChannelRow[]>(() => {
    const saved = readLocal<{ mondayKey?: string; channels?: ChannelRow[] }>(LS_SCORECARD, {});
    if (!Array.isArray(saved.channels)) return DEFAULT_CHANNELS;
    // Earlier versions stored 0 for weeks nobody filled in, so a row of only zeros was never used.
    return saved.channels.map(c => ({ ...c, weeks: shiftWeeks(c.weeks.every(v => v === 0) ? [null, null, null, null] : c.weeks, saved.mondayKey, mondayKey) }));
  });

  useEffect(() => { saveLocal(LS_SCORECARD, { mondayKey, channels }); }, [channels, mondayKey]);

  const update = (id: string, change: (row: ChannelRow) => ChannelRow) => setChannels(prev => prev.map(c => c.id === id ? change(c) : c));
  const [clearing, setClearing] = useState(false);
  const withTarget = channels.filter(c => c.weeklyTarget > 0);
  const entered = withTarget.filter(c => c.weeks[3] !== null);
  const onTarget = entered.filter(c => c.weeks[3]! >= c.weeklyTarget).length;
  const weekLabels = Array.from({ length: 4 }, (_, i) => {
    const d = new Date(`${mondayKey}T12:00:00`);
    d.setDate(d.getDate() - (3 - i) * 7);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  });
  const wholeNumber = (value: string) => Math.min(99_999, Math.max(0, Math.round(Number(value) || 0)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm">{entered.length === 0 ? "No numbers entered for this week yet." : `${onTarget} of ${plural(entered.length, "channel")} with a number hit the target this week.${entered.length < withTarget.length ? ` ${withTarget.length - entered.length} still to fill in.` : ""}`}</p>
        <Button variant="outline" className="min-h-11" disabled={channels.every(c => c.weeks[3] === null)} onClick={() => setClearing(true)} data-testid="button-scorecard-reset">Clear this week</Button>
      </div>
      <ConfirmDialog open={clearing} title="Clear this week's numbers?" description="Targets, owners and earlier weeks stay." confirmLabel="Clear numbers" onConfirm={() => { setClearing(false); setChannels(prev => prev.map(c => ({ ...c, weeks: [...c.weeks.slice(0, 3), null] }))); }} onClose={() => setClearing(false)} testId="dialog-clear-scorecard" />
      <ul className="divide-y">
        {channels.map(c => (
          <li key={c.id} className="grid grid-cols-2 items-end gap-3 py-3 lg:grid-cols-[minmax(0,1.4fr)_9rem_7rem_7rem_minmax(0,1.6fr)]" data-testid={`scorecard-row-${c.id}`}>
            <div className="col-span-2 lg:col-span-1 lg:self-center"><p className="text-sm font-medium">{c.channel}</p><p className="text-xs text-muted-foreground">{channelStatus(c.weeks[3], c.weeklyTarget)}</p></div>
            <label className="col-span-2 grid gap-1 text-xs text-muted-foreground sm:col-span-1">Owner<Input className="min-h-11" maxLength={80} value={c.owner} aria-label={`Owner of ${c.channel}`} onChange={e => update(c.id, row => ({ ...row, owner: e.target.value }))} data-testid={`input-owner-${c.id}`} /></label>
            <label className="grid gap-1 text-xs text-muted-foreground">Target a week<Input type="number" inputMode="numeric" min={0} className="min-h-11" value={c.weeklyTarget} aria-label={`Weekly target for ${c.channel}`} onChange={e => update(c.id, row => ({ ...row, weeklyTarget: wholeNumber(e.target.value) }))} data-testid={`input-target-${c.id}`} /></label>
            <label className="grid gap-1 text-xs text-muted-foreground">This week<Input type="number" inputMode="numeric" min={0} className="min-h-11" value={c.weeks[3] ?? ""} aria-label={`This week for ${c.channel}`} onChange={e => update(c.id, row => ({ ...row, weeks: [...row.weeks.slice(0, 3), e.target.value === "" ? null : wholeNumber(e.target.value)] }))} data-testid={`input-actual-${c.id}`} /></label>
            <p className="col-span-2 text-xs text-muted-foreground lg:col-span-1 lg:self-center">{c.weeks.slice(0, 3).every(v => v === null) ? "No earlier numbers" : c.weeks.slice(0, 3).map((v, i) => `${weekLabels[i]}: ${v ?? "–"}`).join(", ")}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

const LS_TASKS = "gp_task_checks_v1";

export default function GrowthPlaybook() {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => readLocal(LS_TASKS, {}));

  useEffect(() => { saveLocal(LS_TASKS, checked); }, [checked]);

  function toggle(id: string) {
    setChecked(prev => ({ ...prev, [id]: !prev[id] }));
  }

  const totalTasks = useMemo(() => SECTIONS.flatMap(s => s.tasks).length, []);
  const completedTasks = useMemo(() => SECTIONS.flatMap(s => s.tasks).filter(t => checked[t.id]).length, [checked]);
  const pct = Math.round((completedTasks / totalTasks) * 100);

  return (
    <div className="max-w-5xl mx-auto space-y-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Growth playbook</h2>
          <p className="mt-1 text-sm text-muted-foreground">A plan for more signups that costs little or nothing. Your checks and numbers are kept in this browser only.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11"><Link href="/dashboard/ghl-sequence-guide" data-testid="btn-ghl-guide-link">GHL sequence guide</Link></Button>
          <Button asChild variant="outline" className="min-h-11"><Link href="/dashboard/sequences" data-testid="btn-sequences-link">Sequences</Link></Button>
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-sm">{completedTasks} of {totalTasks} tasks done</p>
        <Progress value={pct} className="h-2" aria-label="Tasks done" />
      </div>

      <details className="rounded-lg border bg-card px-4">
        <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">Where to start and how long it takes</summary>
        <div className="space-y-3 pb-4 text-sm">
          <p>Start with Phase 1: those tasks show results within days. Begin Phase 2 in week 2, alongside it.</p>
          <dl className="divide-y">{TIMELINE.map(row => (
            <div key={row.milestone} className="grid gap-x-4 py-2 sm:grid-cols-[14rem_minmax(0,1fr)]"><dt className="font-medium">{row.milestone.replace("/week", " a week")}, {row.when.replace(/^./, first => first.toLowerCase())}</dt><dd className="text-muted-foreground">{row.drivers}</dd></div>))}</dl>
          <p className="text-muted-foreground">These are goals, not a forecast.</p>
        </div>
      </details>

      {/* Tabs */}
      <Tabs defaultValue="cro">
        <div>
          <TabsList className="mb-1 h-auto gap-1 md:flex-wrap md:justify-start" aria-label="Playbook sections">
            {SECTIONS.map(s => {
              const Icon = s.icon;
              const sectionDone = s.tasks.filter(t => checked[t.id]).length;
              return (
                <TabsTrigger key={s.id} value={s.id} className="whitespace-nowrap" data-testid={`tab-${s.id}`}>
                  {s.title.split(" — ")[0].replace("Conversion Rate Optimization", "Conversion").replace("Strategic Partnerships & Integrations", "Partnerships").replace("Podcast Guesting & Video", "Podcast/Video").replace("Community & Networking", "Community").replace("Review Generation Engine", "Reviews").replace("Platform Features to Build (Growth Unlocks)", "Features").replace("Weekly Activity Tracker", "Weekly")}
                  {sectionDone > 0 && ` (${sectionDone})`}
                </TabsTrigger>
              );
            })}
            <TabsTrigger value="tools" className="whitespace-nowrap" data-testid="tab-tools">
              Tools
            </TabsTrigger>
            <TabsTrigger value="partner-pipeline" className="whitespace-nowrap" data-testid="tab-partner-pipeline">
              Partners
            </TabsTrigger>
            <TabsTrigger value="content-repurposing" className="whitespace-nowrap" data-testid="tab-content-repurposing">
              Content reuse
            </TabsTrigger>
            <TabsTrigger value="weekly-review" className="whitespace-nowrap" data-testid="tab-weekly-review">
              Weekly review
            </TabsTrigger>
            <TabsTrigger value="scorecard" className="whitespace-nowrap" data-testid="tab-scorecard">
              Scorecard
            </TabsTrigger>
          </TabsList>
        </div>

        {SECTIONS.map(s => (
          <TabsContent key={s.id} value={s.id} className="mt-3 space-y-2">
            <h3 className="text-base font-semibold">{s.title.replace(" — ", ": ")}</h3>
            <p className="text-sm text-muted-foreground">{s.description}</p>
            {s.weeklyTarget && <p className="text-sm">Goal: {s.weeklyTarget.replace("/week", " a week")}</p>}
            <ul className="divide-y rounded-lg border bg-card px-1 sm:px-2">
              {s.tasks.map(task => <TaskCard key={task.id} task={task} checked={!!checked[task.id]} onToggle={() => toggle(task.id)} />)}
            </ul>
          </TabsContent>
        ))}

        {([
          ["tools", "Tools", "The CRM pages and free outside tools this plan uses.", <ToolsTab />],
          ["partner-pipeline", "Partners", "The people you are asking to send merchants your way.", <PartnerPipelineTab />],
          ["content-repurposing", "Content reuse", "Turn one statement review into 8 pieces of content each week.", <ContentRepurposingTab />],
          ["weekly-review", "Weekly review", "Fifteen minutes every Friday.", <WeeklyReviewTab />],
          ["scorecard", "Scorecard", "Who owns each channel and how it did against its weekly target.", <ScorecardTab />],
        ] as const).map(([value, title, description, body]) => (
          <TabsContent key={value} value={value} className="mt-3 space-y-3">
            <div><h3 className="text-base font-semibold">{title}</h3><p className="text-sm text-muted-foreground">{description}</p></div>
            <div className="rounded-lg border bg-card p-4">{body}</div>
          </TabsContent>
        ))}
      </Tabs>
    </div>
  );
}
