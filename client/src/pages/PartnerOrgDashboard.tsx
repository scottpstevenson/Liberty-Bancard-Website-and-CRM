import { readDeadline } from "@/lib/read-deadline";
import {usePortalTab} from "@/hooks/use-portal-tab";
import {PartnerOrganizationWorkspace} from "@/components/crm/PartnerOrganizationWorkspace";
import { useState, useEffect, useCallback } from "react";
import { useParams } from "wouter";
import { getCsrfToken } from "@/lib/queryClient";
import { formatBusinessDate, formatMoney, plural } from "@shared/crm-format";
import { ViewSelect } from "@/components/crm/ViewSelect";
import { SEO } from "@/components/SEO";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { mayDiscard } from "@/lib/discard-changes";
import { useToast } from "@/hooks/use-toast";
import { captureAuthActionToken } from "@/lib/auth-action-fragment";
import {
  Loader2, Users, DollarSign, TrendingUp, CheckCircle,
  LogIn, LogOut, BarChart3, Building2, UserPlus, X,
  FileText, Send, Copy, Plus, Eye, CheckCircle2, Clock,
  ExternalLink, Trash2,
} from "lucide-react";

interface OrgSession {
  user: { id: number; email: string; firstName: string; lastName: string; role: string };
  org: { id: number; name: string; slug: string; logoUrl: string | null; primaryColor: string | null };
}

interface TeamMember {
  id: number;
  email: string;
  firstName: string;
  lastName: string | null;
  role: string;
  status: string;
  createdAt: string | null;
}

interface Proposal {
  id: number;
  merchantName: string;
  merchantEmail: string | null;
  merchantMonthlyVolume: string | null;
  merchantEffectiveRate: string | null;
  pricingPlan: string | null;
  status: string;
  viewCount: number;
  viewedAt: string | null;
  acceptedAt: string | null;
  deliveredAt: string | null;
  createdAt: string | null;
  token: string;
  viewerUrl: string;
}

export default function PartnerOrgDashboard() {
  const [portalTab,setPortalTab]=usePortalTab(["workspace","proposals","team"] as const,"workspace");
  const { slug } = useParams<{ slug: string }>();
  const { toast } = useToast();
  const [authAction] = useState(() => {
    const purpose = new URLSearchParams(window.location.hash.slice(1)).get("action");
    const token = captureAuthActionToken();
    return token && (purpose === "activate" || purpose === "reset") ? { token, purpose } : null;
  });
  const [actionPassword, setActionPassword] = useState("");
  const [actionValid, setActionValid] = useState<boolean | null>(null);
  const [actionDone, setActionDone] = useState(false);

  const [session, setSession] = useState<OrgSession | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [loginForm, setLoginForm] = useState({ email: "", password: "" });
  const [wrongOrg, setWrongOrg] = useState(false);

  useEffect(() => {
    if (!authAction) return;
    // CSRF_EXEMPT: TOKEN_AUTH_FLOW — validates a one-time auth-action token before a session exists
    fetch("/api/partner-org/auth-action/validate", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token: authAction.token, purpose: authAction.purpose === "activate" ? "partner_org_activation" : "partner_org_password_reset" }),
    }).then(r => setActionValid(r.ok)).catch(() => setActionValid(false));
  }, [authAction]);

  const submitAuthAction = async () => {
    if (!authAction || actionPassword.length < 8) return;
    setSubmitting(true);
    try {
      // CSRF_EXEMPT: TOKEN_AUTH_FLOW — consumes a one-time auth-action token before a session exists
      const res = await fetch("/api/partner-org/auth-action/consume", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: authAction.token, password: actionPassword,
          purpose: authAction.purpose === "activate" ? "partner_org_activation" : "partner_org_password_reset" }),
      });
      if (!res.ok) { setActionValid(false); return; }
      setActionDone(true);
    } finally { setSubmitting(false); }
  };

  // Team management state
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState(false);
  const [proposalsError, setProposalsError] = useState(false);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteForm, setInviteForm] = useState({ firstName: "", lastName: "", email: "", role: "member" });
  const [inviting, setInviting] = useState(false);

  // Proposals state
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposalsLoading, setProposalsLoading] = useState(false);
  const [showNewProposalForm, setShowNewProposalForm] = useState(false);
  const [proposalForm, setProposalForm] = useState({
    merchantName: "",
    merchantEmail: "",
    merchantMonthlyVolume: "",
    merchantEffectiveRate: "",
    pricingPlan: "interchangePlus",
    customMessage: "",
  });
  const [creatingProposal, setCreatingProposal] = useState(false);
  const [sendingProposalId, setSendingProposalId] = useState<number | null>(null);

  const clearPartnerSession=useCallback(()=>{setSession(null);setTeamMembers([]);setProposals([]);setShowInviteForm(false);setShowNewProposalForm(false);setLoginForm(f=>({...f,password:""}));setInviteForm({firstName:"",lastName:"",email:"",role:"member"});setProposalForm({merchantName:"",merchantEmail:"",merchantMonthlyVolume:"",merchantEffectiveRate:"",pricingPlan:"interchangePlus",customMessage:""})},[]);

  useEffect(() => {
    const controller=new AbortController();let current=true;
    clearPartnerSession();setWrongOrg(false);setLoading(true);
    fetch("/api/partner-org/session", { credentials: "include",signal:readDeadline(controller.signal, 20000) })
      .then(r => { if (!r.ok) throw new Error("no session"); return r.json(); })
      .then((data: OrgSession) => {
        if(!current)return;
        if (!slug || data.org.slug === slug) setSession(data);
        else setWrongOrg(true);
      }).catch(()=>{}).finally(()=>{if(current)setLoading(false)});
    return ()=>{current=false;controller.abort()};
  }, [slug,clearPartnerSession]);

  const loadTeam = async () => {
    setTeamLoading(true);
    try {
      const res = await fetch("/api/partner-org/team", { credentials: "include" });
      if (!res.ok) throw new Error("team");
      setTeamMembers(await res.json()); setTeamError(false);
    } catch { setTeamError(true); }
    finally { setTeamLoading(false); }
  };

  const handleLogin = async () => {
    if (!loginForm.email || !loginForm.password) {
      toast({ title: "Enter your email and password", variant: "destructive" });
      return;
    }
    setSubmitting(true);
    try {
      // CSRF_EXEMPT: PUBLIC_FLOW — partner org login; pre-authentication, no session exists yet
      const res = await fetch("/api/partner-org/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ ...loginForm, slug }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.message || "You could not be signed in", variant: "destructive" });
        return;
      }
      setSession(data);
      setLoading(true);
      setLoading(false);
      toast({ title: `Welcome, ${data.user.firstName}` });
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = async () => {
    // CSRF_EXEMPT: PUBLIC_FLOW — partner org logout; session-termination, low CSRF risk
    await fetch("/api/partner-org/logout", { method: "POST", credentials: "include" });
    clearPartnerSession();setLoginForm({email:"",password:""});
  };

  const loadProposals = async () => {
    setProposalsLoading(true);
    try {
      const res = await fetch("/api/partner-org/proposals", { credentials: "include" });
      if (!res.ok) throw new Error("proposals");
      setProposals(await res.json()); setProposalsError(false);
    } catch { setProposalsError(true); }
    finally { setProposalsLoading(false); }
  };

  const closeProposalForm = () => {
    if (!mayDiscard(Object.entries(proposalForm).some(([key, value]) => key !== "pricingPlan" && value.trim() !== ""))) return;
    setProposalForm({ merchantName: "", merchantEmail: "", merchantMonthlyVolume: "", merchantEffectiveRate: "", pricingPlan: "interchangePlus", customMessage: "" });
    setShowNewProposalForm(false);
  };
  const closeInviteForm = () => {
    if (!mayDiscard(Object.entries(inviteForm).some(([key, value]) => key !== "role" && value.trim() !== ""))) return;
    setInviteForm({ firstName: "", lastName: "", email: "", role: "member" });
    setShowInviteForm(false);
  };
  const copyLink = (link: string) => void navigator.clipboard.writeText(link).then(
    () => toast({ title: "Link copied" }),
    () => toast({ title: "Not copied", description: "Select the text and copy it yourself.", variant: "destructive" }),
  );

  const handleCreateProposal = async () => {
    if (!proposalForm.merchantName.trim()) {
      toast({ title: "Enter the business name", variant: "destructive" });
      return;
    }
    if (proposalForm.merchantEmail.trim() && !/^\S+@\S+\.\S+$/.test(proposalForm.merchantEmail.trim())) {
      toast({ title: "Check the business email", description: "It should look like name@business.com.", variant: "destructive" });
      return;
    }
    const volume = proposalForm.merchantMonthlyVolume.replace(/[$,\s]/g, ""), rate = proposalForm.merchantEffectiveRate.replace(/[%\s]/g, "");
    if (volume && !(Number(volume) > 0)) {
      toast({ title: "Check the monthly card volume", description: "Enter a number such as 50000, or leave it empty.", variant: "destructive" });
      return;
    }
    if (rate && !(Number(rate) > 0 && Number(rate) < 100)) {
      toast({ title: "Check the current rate", description: "Enter a percentage such as 3.2, or leave it empty.", variant: "destructive" });
      return;
    }
    setCreatingProposal(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch("/api/partner-org/proposals", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ ...proposalForm, merchantMonthlyVolume: volume, merchantEffectiveRate: rate }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.message || "The proposal was not created", variant: "destructive" });
        return;
      }
      toast({ title: "Proposal created", description: "Copy its link to share it." });
      setProposalForm({ merchantName: "", merchantEmail: "", merchantMonthlyVolume: "", merchantEffectiveRate: "", pricingPlan: "interchangePlus", customMessage: "" });
      setShowNewProposalForm(false);
      loadProposals();
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setCreatingProposal(false);
    }
  };

  const handleSendProposal = async (proposal: Proposal) => {
    if (proposal.merchantEmail && !confirm(`Email this proposal to ${proposal.merchantName} at ${proposal.merchantEmail}?`)) return;
    if (!proposal.merchantEmail) {
      toast({ title: "No email on file for this merchant", description: "Create a new proposal with their email address, or copy the link and send it yourself.", variant: "destructive" });
      return;
    }
    setSendingProposalId(proposal.id);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch(`/api/partner-org/proposals/${proposal.id}/send`, {
        method: "POST", headers, credentials: "include",
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: data.message || "The proposal was not sent", variant: "destructive" });
        return;
      }
      toast({ title: "Proposal sent", description: `Delivered to ${proposal.merchantEmail}` });
      loadProposals();
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setSendingProposalId(null);
    }
  };

  const handleDeleteProposal = async (id: number) => {
    if (!confirm("Delete this proposal? This cannot be undone.")) return;
    try {
      const headers: Record<string, string> = {};
      const csrf = getCsrfToken();
      if (csrf) headers["X-CSRF-Token"] = csrf;
      const res = await fetch(`/api/partner-org/proposals/${id}`, { method: "DELETE", headers, credentials: "include" });
      if (!res.ok) throw new Error("delete");
      loadProposals();
      toast({ title: "Proposal deleted" });
    } catch { toast({ title: "The proposal was not deleted", description: "Try again.", variant: "destructive" }); }
  };

  const proposalStatusBadge = (p: Proposal) => {
    if (p.acceptedAt) return <Badge className="bg-green-100 text-green-800 border-green-200 gap-1"><CheckCircle2 className="w-3 h-3" />Accepted</Badge>;
    if (p.viewCount > 0) return <Badge className="bg-blue-100 text-blue-800 border-blue-200 gap-1"><Eye className="w-3 h-3" />Viewed</Badge>;
    if (p.deliveredAt) return <Badge className="bg-sky-100 text-sky-800 border-sky-200 gap-1"><Send className="w-3 h-3" />Sent</Badge>;
    return <Badge variant="secondary" className="gap-1"><Clock className="w-3 h-3" />Draft</Badge>;
  };

  const handleInvite = async () => {
    if (!inviteForm.firstName.trim() || !/^\S+@\S+\.\S+$/.test(inviteForm.email.trim())) {
      toast({ title: "Enter a first name and a full email address", variant: "destructive" });
      return;
    }
    setInviting(true);
    try {
      const inviteHeaders: Record<string, string> = { "Content-Type": "application/json" };
      const csrfInvite = getCsrfToken();
      if (csrfInvite) inviteHeaders["X-CSRF-Token"] = csrfInvite;
      const res = await fetch("/api/partner-org/invite-user", {
        method: "POST",
        headers: inviteHeaders,
        credentials: "include",
        body: JSON.stringify(inviteForm),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({ title: res.status === 503 ? "Invitation not sent" : "Not invited", description: data.message || "Try again in a moment.", variant: "destructive" });
        if (res.status === 503) loadTeam();
        return;
      }
      toast({ title: "Invitation sent", description: `${inviteForm.firstName} can set a password from the email.` });
      setInviteForm({ firstName: "", lastName: "", email: "", role: "member" });
      setShowInviteForm(false);
      loadTeam();
    } catch {
      toast({ title: "We could not reach the server. Try again.", variant: "destructive" });
    } finally {
      setInviting(false);
    }
  };

  const primaryColor = session?.org.primaryColor || "#2563eb";

  if (authAction) {
    return <div className="crm-standalone min-h-screen bg-muted/30 flex items-center justify-center px-4">
      <Card className="w-full max-w-sm"><CardContent className="p-8 space-y-4">
        <h1 className="text-xl font-bold">{actionDone ? "Password updated" : "Set your password"}</h1>
        {actionValid === null ? <Loader2 className="w-5 h-5 animate-spin" /> : actionValid === false ?
          <p className="text-sm text-muted-foreground">This link has expired or was already used. Ask your organization administrator or Liberty Bancard for a new one.</p> : actionDone ?
          <>{slug && slug !== "login" ? <Button className="min-h-11 w-full" onClick={() => window.location.assign(`/partner-org/${slug}`)}>Go to sign in</Button>
            : <p className="text-sm text-muted-foreground">Sign in at your organization's own portal address. Ask your administrator if you do not have it.</p>}</> :
          <><Label htmlFor="org-new-password">New password (at least 8 characters)</Label><Input id="org-new-password" className="min-h-11" type="password" autoComplete="new-password" value={actionPassword} onChange={e => setActionPassword(e.target.value)} />
          <Button className="w-full" onClick={submitAuthAction} disabled={submitting || actionPassword.length < 8}>Set password</Button></>}
      </CardContent></Card>
    </div>;
  }

  useEffect(()=>{if(!session)return;if(portalTab==="team"&&session.user.role==="admin")void loadTeam();if(portalTab==="proposals")void loadProposals()},[portalTab,session?.user.id]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
      </div>
    );
  }

  // Logged in but wrong org — show 403 instead of silently falling to the login form
  if (wrongOrg) {
    return (
      <div className="crm-standalone min-h-screen bg-muted/30 flex items-center justify-center px-4">
        <Card className="w-full max-w-sm shadow-lg border-0">
          <CardContent className="p-8 text-center">
            <div className="w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-4 bg-red-50">
              <Building2 className="w-7 h-7 text-red-500" />
            </div>
            <h1 className="text-xl font-bold text-foreground mb-2">This is a different organization</h1>
            <p className="text-sm text-muted-foreground mb-6">
              You are signed in to another partner organization, so this page is not available to you.
            </p>
            <Button
              variant="outline"
              className="w-full"
              onClick={async () => {
                // CSRF_EXEMPT: PUBLIC_FLOW — partner org logout; session-termination, low CSRF risk
                await fetch("/api/partner-org/logout", { method: "POST", credentials: "include" });
                setWrongOrg(false);
                setSession(null);
              }}
            >
              Sign out and switch
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Login screen
  if (!session) {
    return (
      <div className="crm-standalone min-h-screen bg-muted/30 flex items-center justify-center px-4">
        <SEO title="Partner portal sign in" description="Log in to your white-label partner dashboard" path={`/partner-org/${slug}`} noindex={true} />
        <Card className="w-full max-w-sm shadow-lg border-0">
          <CardContent className="p-8">
            <div className="text-center mb-6">
              <div
                className="w-14 h-14 rounded-xl flex items-center justify-center mx-auto mb-4"
                style={{ backgroundColor: `${primaryColor}20` }}
              >
                <Building2 className="w-7 h-7" style={{ color: primaryColor }} />
              </div>
              <h1 className="text-2xl font-bold text-foreground">Partner portal</h1>
              {slug && <p className="text-sm text-muted-foreground mt-1 capitalize">{slug.replace(/-/g, " ")}</p>}
            </div>
            <div className="space-y-4">
              <div>
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  value={loginForm.email}
                  onChange={e => setLoginForm(f => ({ ...f, email: e.target.value }))}
                  autoComplete="username"
                  className="min-h-11"
                  onKeyDown={e => e.key === "Enter" && handleLogin()}
                  data-testid="input-login-email"
                />
              </div>
              <div>
                <Label htmlFor="login-password">Password</Label>
                <Input
                  id="login-password"
                  type="password"
                  value={loginForm.password}
                  onChange={e => setLoginForm(f => ({ ...f, password: e.target.value }))}
                  autoComplete="current-password"
                  className="min-h-11"
                  onKeyDown={e => e.key === "Enter" && handleLogin()}
                  data-testid="input-login-password"
                />
              </div>
              <Button
                className="min-h-11 w-full gap-2"
                style={{ backgroundColor: primaryColor, borderColor: primaryColor }}
                onClick={handleLogin}
                disabled={submitting}
                data-testid="button-login"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><LogIn className="w-4 h-4" /> Sign in</>}
              </Button>
              <p className="text-xs text-center text-muted-foreground">
                Need access? Contact your organization administrator.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Dashboard
  const orgName = session.org.name;
  const isAdmin = session.user.role === "admin";

  return (
    <div className="crm-standalone min-h-screen bg-background">
      <SEO title={`${orgName} Partner Dashboard`} description="Your organization workspace and reviewed merchant status" path={`/partner-org/${slug}`} noindex={true} />

      {/* Header */}
      <header className="bg-card border-b sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {session.org.logoUrl ? (
              <img src={session.org.logoUrl} alt={orgName} className="h-9 w-auto object-contain" />
            ) : (
              <div
                className="h-9 px-4 flex items-center rounded-md font-bold text-white text-sm"
                style={{ backgroundColor: primaryColor }}
              >
                {orgName}
              </div>
            )}
            <span className="text-xs text-muted-foreground hidden sm:block">Partner portal</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground hidden sm:block">
              {session.user.firstName} {session.user.lastName}
            </span>
            <Button variant="outline" size="sm" onClick={handleLogout} className="min-h-11 gap-2" data-testid="button-logout">
              <LogOut className="w-4 h-4" /> Sign out
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5 md:py-6">
        <div className="mb-6">
          <h1 className="text-2xl font-bold text-foreground" data-testid="text-dashboard-title">
            Welcome, {session.user.firstName}
          </h1>
          <p className="text-muted-foreground text-sm mt-1">{orgName}</p>
        </div>

        <div className="space-y-6">
            {/* Tabs */}
            <Tabs value={portalTab==="team"&&!isAdmin?"workspace":portalTab} className="space-y-4 min-w-0" onValueChange={v => {
              setPortalTab(v as typeof portalTab);
              if (v === "team") loadTeam();
              if (v === "proposals") loadProposals();
            }}>
              <ViewSelect label="Section" value={portalTab==="team"&&!isAdmin?"workspace":portalTab} onChange={v=>setPortalTab(v as typeof portalTab)}
                options={[{value:"workspace",label:"Merchants and applications"},{value:"proposals",label:"Proposals"},...(isAdmin?[{value:"team",label:"Team"}]:[])]} />
              <div className="hidden md:block"><TabsList>
                <TabsTrigger value="workspace" data-testid="tab-workspace">Merchants and applications</TabsTrigger>
                <TabsTrigger value="proposals" data-testid="tab-proposals">Proposals</TabsTrigger>
                {isAdmin && <TabsTrigger value="team" data-testid="tab-team">Team</TabsTrigger>}
              </TabsList></div>

              <TabsContent value="workspace" forceMount className="data-[state=inactive]:hidden"><PartnerOrganizationWorkspace orgId={session.org.id} userId={session.user.id} onAccessLost={clearPartnerSession}/></TabsContent>

              <TabsContent value="proposals">
                <Card className="border-0 shadow-sm">
                  <CardHeader className="pb-3 flex flex-row items-center justify-between">
                    <CardTitle className="text-base">Proposals ({proposals.length})</CardTitle>
                    {!showNewProposalForm && (
                      <Button
                        className="min-h-11 gap-2"
                        style={{ backgroundColor: primaryColor }}
                        onClick={() => setShowNewProposalForm(true)}
                        data-testid="button-new-proposal"
                      >
                        <Plus className="w-4 h-4" /> New proposal
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent>
                    {/* New proposal form */}
                    {showNewProposalForm && (
                      <div className="border  rounded-lg p-5 mb-6 bg-muted/30">
                        <div className="flex items-center justify-between mb-4">
                          <h3 className="font-semibold text-foreground text-sm">New proposal</h3>
                          <button
                            onClick={closeProposalForm}
                            aria-label="Close the new proposal form"
                            className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                            data-testid="button-cancel-proposal"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div className="sm:col-span-2">
                            <Label htmlFor="prop-merchant">Business name (required)</Label>
                            <Input
                              id="prop-merchant"
                              value={proposalForm.merchantName}
                              onChange={e => setProposalForm(f => ({ ...f, merchantName: e.target.value }))}
                              maxLength={200}
                              data-testid="input-proposal-merchant"
                            />
                          </div>
                          <div>
                            <Label htmlFor="prop-email">Business email</Label>
                            <Input
                              id="prop-email"
                              type="email"
                              value={proposalForm.merchantEmail}
                              onChange={e => setProposalForm(f => ({ ...f, merchantEmail: e.target.value }))}
                              placeholder="name@business.com"
                              data-testid="input-proposal-email"
                            />
                          </div>
                          <div>
                            <Label htmlFor="prop-plan">Pricing plan</Label>
                            <Select value={proposalForm.pricingPlan} onValueChange={v => setProposalForm(f => ({ ...f, pricingPlan: v }))}>
                              <SelectTrigger id="prop-plan" data-testid="select-proposal-plan">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="interchangePlus">Interchange plus</SelectItem>
                                <SelectItem value="cashDiscount">Cash discount</SelectItem>
                                <SelectItem value="flatRate">Flat rate</SelectItem>
                                <SelectItem value="tieredReduction">Tiered reduction</SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div>
                            <Label htmlFor="prop-volume">Monthly card volume ($)</Label>
                            <Input
                              id="prop-volume" inputMode="decimal"
                              value={proposalForm.merchantMonthlyVolume}
                              onChange={e => setProposalForm(f => ({ ...f, merchantMonthlyVolume: e.target.value }))}
                              placeholder="50000"
                              data-testid="input-proposal-volume"
                            />
                          </div>
                          <div>
                            <Label htmlFor="prop-rate">Current effective rate (%)</Label>
                            <Input
                              id="prop-rate" inputMode="decimal"
                              value={proposalForm.merchantEffectiveRate}
                              onChange={e => setProposalForm(f => ({ ...f, merchantEffectiveRate: e.target.value }))}
                              placeholder="3.2"
                              data-testid="input-proposal-rate"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <Label htmlFor="prop-message">Message (optional)</Label>
                            <Textarea
                              id="prop-message"
                              value={proposalForm.customMessage}
                              onChange={e => setProposalForm(f => ({ ...f, customMessage: e.target.value }))}
                              maxLength={2000}
                              rows={3}
                              data-testid="input-proposal-message"
                            />
                          </div>
                        </div>
                        <div className="flex gap-3 mt-4">
                          <Button
                            className="min-h-11 gap-2"
                            style={{ backgroundColor: primaryColor }}
                            onClick={handleCreateProposal}
                            disabled={creatingProposal}
                            data-testid="button-create-proposal"
                          >
                            {creatingProposal ? <Loader2 className="w-4 h-4 animate-spin" /> : <><Plus className="w-4 h-4" /> Create proposal</>}
                          </Button>
                          <Button variant="outline" className="min-h-11" onClick={closeProposalForm}>
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}

                    {/* Proposals list */}
                    {proposalsLoading ? (
                      <div className="flex items-center gap-2 py-10 justify-center text-muted-foreground">
                        <Loader2 className="w-5 h-5 animate-spin" /> Loading proposals…
                      </div>
                    ) : proposalsError ? (
                      <div role="alert" className="text-sm">Proposals could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void loadProposals()}>Try again</Button></div>
                    ) : proposals.length === 0 ? (
                      <div className="text-center py-14 text-muted-foreground">
                        <FileText className="w-10 h-10 mx-auto mb-3 opacity-40" />
                        <p className="font-medium mb-1">No proposals yet</p>
                        <p className="text-xs max-w-sm mx-auto">
                          Create a co-branded proposal for any merchant. It carries your logo and contact details.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {proposals.map(proposal => (
                          <div
                            key={proposal.id}
                            className="border  rounded-lg p-4 bg-card "
                            data-testid={`card-proposal-${proposal.id}`}
                          >
                            <div className="flex items-start justify-between gap-3 flex-wrap">
                              <div>
                                <div className="flex items-center gap-2 flex-wrap mb-1">
                                  <span className="font-semibold text-foreground text-sm" data-testid={`text-proposal-merchant-${proposal.id}`}>
                                    {proposal.merchantName}
                                  </span>
                                  {proposalStatusBadge(proposal)}
                                </div>
                                <div className="text-sm text-muted-foreground space-y-0.5">
                                  {proposal.merchantEmail && <div>Email: {proposal.merchantEmail}</div>}
                                  {proposal.merchantMonthlyVolume && <div>Card volume: {formatMoney(proposal.merchantMonthlyVolume)} a month</div>}
                                  {proposal.merchantEffectiveRate && <div>Current rate: {proposal.merchantEffectiveRate.replace(/%/g, "")}%</div>}
                                  <div>Created: {formatBusinessDate(proposal.createdAt)}</div>
                                  {proposal.viewCount > 0 && (
                                    <div className="font-medium text-foreground">
                                      Viewed {plural(proposal.viewCount, "time")}{proposal.viewedAt ? `, last on ${formatBusinessDate(proposal.viewedAt)}` : ""}
                                    </div>
                                  )}
                                  {proposal.acceptedAt && (
                                    <div className="font-medium text-foreground">
                                      Accepted {formatBusinessDate(proposal.acceptedAt)}
                                    </div>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="min-h-11 gap-2"
                                  onClick={() => copyLink(proposal.viewerUrl)}
                                  data-testid={`button-copy-proposal-${proposal.id}`}
                                >
                                  <Copy className="w-3 h-3" /> Copy link
                                </Button>
                                <Button size="sm" variant="outline" className="min-h-11 gap-2" data-testid={`button-view-proposal-${proposal.id}`} asChild>
                                  <a href={proposal.viewerUrl} target="_blank" rel="noopener noreferrer">
                                    <ExternalLink className="w-3 h-3" /> Preview
                                  </a>
                                </Button>
                                {proposal.merchantEmail && (
                                  <Button
                                    size="sm"
                                    className="min-h-11 gap-2"
                                    style={{ backgroundColor: primaryColor }}
                                    onClick={() => handleSendProposal(proposal)}
                                    disabled={sendingProposalId === proposal.id}
                                    data-testid={`button-send-proposal-${proposal.id}`}
                                  >
                                    {sendingProposalId === proposal.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <><Send className="w-3 h-3" /> Send email</>
                                    )}
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  aria-label={`Delete the proposal for ${proposal.merchantName}`} className="min-h-11 text-destructive"
                                  onClick={() => handleDeleteProposal(proposal.id)}
                                  data-testid={`button-delete-proposal-${proposal.id}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </TabsContent>

              {isAdmin && (
                <TabsContent value="team">
                  <Card className="border-0 shadow-sm">
                    <CardHeader className="pb-3 flex flex-row items-center justify-between">
                      <CardTitle className="text-base">Team</CardTitle>
                      {!showInviteForm && (
                        <Button
                          className="min-h-11 gap-2"
                          style={{ backgroundColor: primaryColor }}
                          onClick={() => setShowInviteForm(true)}
                          data-testid="button-invite-member"
                        >
                          <UserPlus className="w-4 h-4" /> Invite member
                        </Button>
                      )}
                    </CardHeader>
                    <CardContent>
                      {/* Invite form */}
                      {showInviteForm && (
                        <div className="border  rounded-lg p-5 mb-6 bg-muted/30">
                          <div className="flex items-center justify-between mb-4">
                            <h3 className="font-semibold text-foreground text-sm">Invite a team member</h3>
                            <button
                              onClick={closeInviteForm}
                            aria-label="Close the invite form"
                              className="inline-flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
                              data-testid="button-cancel-invite"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                              <Label htmlFor="invite-first">First name (required)</Label>
                              <Input
                                id="invite-first"
                                value={inviteForm.firstName}
                                onChange={e => setInviteForm(f => ({ ...f, firstName: e.target.value }))}
                                maxLength={100}
                                data-testid="input-invite-first"
                              />
                            </div>
                            <div>
                              <Label htmlFor="invite-last">Last name</Label>
                              <Input
                                id="invite-last"
                                value={inviteForm.lastName}
                                onChange={e => setInviteForm(f => ({ ...f, lastName: e.target.value }))}
                                maxLength={100}
                                data-testid="input-invite-last"
                              />
                            </div>
                            <div>
                              <Label htmlFor="invite-email">Email (required)</Label>
                              <Input
                                id="invite-email"
                                type="email"
                                value={inviteForm.email}
                                onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))}
                                placeholder="name@yourcompany.com"
                                data-testid="input-invite-email"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <Label htmlFor="invite-role">Role</Label>
                              <Select value={inviteForm.role} onValueChange={v => setInviteForm(f => ({ ...f, role: v }))}>
                                <SelectTrigger id="invite-role" data-testid="select-invite-role">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="member">Member: can view merchants and proposals</SelectItem>
                                  <SelectItem value="admin">Admin: can also invite team members</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                          <p className="mt-4 text-sm text-muted-foreground">We email them a link to choose their own password. It works for 72 hours.</p>
                          <div className="flex gap-3 mt-4">
                            <Button
                              className="min-h-11 gap-2"
                              style={{ backgroundColor: primaryColor }}
                              onClick={handleInvite}
                              disabled={inviting}
                              data-testid="button-submit-invite"
                            >
                              {inviting ? <Loader2 className="w-4 h-4 animate-spin" /> : <><UserPlus className="w-4 h-4" /> Invite member</>}
                            </Button>
                            <Button variant="outline" className="min-h-11" onClick={closeInviteForm}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}

                      {/* Team list */}
                      {teamLoading ? (
                        <div className="flex items-center gap-2 py-8 justify-center text-muted-foreground">
                          <Loader2 className="w-5 h-5 animate-spin" /> Loading team…
                        </div>
                      ) : teamError ? (
                        <div role="alert" className="text-sm">The team could not be loaded. <Button variant="outline" className="ml-2 min-h-11" onClick={() => void loadTeam()}>Try again</Button></div>
                      ) : teamMembers.length === 0 ? (
                        <div className="text-center py-12 text-muted-foreground">
                          <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
                          <p>No team members yet.</p>
                          <p className="text-xs mt-1">Invite someone to give them access to this portal.</p>
                        </div>
                      ) : (
                        <ul className="divide-y">{teamMembers.map(member => (
                          <li key={member.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm" data-testid={`row-member-${member.id}`}>
                            <span className="min-w-0"><span className="block font-medium">{member.firstName} {member.lastName}</span><span className="block break-all text-muted-foreground">{member.email}</span></span>
                            <span className="text-muted-foreground">{member.role === "admin" ? "Admin" : "Member"}, {member.status === "active" ? "active" : member.status === "invited" || member.status === "pending" ? "invited" : "not active"}. Added {formatBusinessDate(member.createdAt)}</span>
                          </li>))}</ul>
                      )}
                    </CardContent>
                  </Card>
                </TabsContent>
              )}
            </Tabs>

            {/* Partner link */}
            <Card className="border-0 shadow-sm mt-6">
              <CardContent className="p-5">
                <p className="text-sm font-medium text-foreground mb-2">Your public page</p>
                <p className="text-xs text-muted-foreground mb-3">Share this link with businesses you know. Requests sent from it are credited to your organization.</p>
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <code className="min-w-0 flex-1 break-all rounded border bg-muted/30 px-3 py-2 text-sm text-foreground">
                    {window.location.origin}/partner/{session.org.slug}
                  </code>
                  <Button
                    variant="outline"
                    className="min-h-11 shrink-0"
                    onClick={() => copyLink(`${window.location.origin}/partner/${session.org.slug}`)}
                    data-testid="button-copy-link"
                  >
                    Copy link
                  </Button>
                </div>
              </CardContent>
            </Card>
        </div>
      </main>

      <footer className="border-t  mt-16 py-6 text-center text-xs text-muted-foreground">
        <p>Powered by <a href="https://libertybancard.com" className="underline">Liberty Bancard</a></p>
      </footer>
    </div>
  );
}
