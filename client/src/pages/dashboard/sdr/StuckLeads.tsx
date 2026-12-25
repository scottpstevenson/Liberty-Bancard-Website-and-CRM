import { sdrStageLabel } from "./labels";
import { formatBusinessDate, formatPhone, plural } from "@shared/crm-format";
import { useAuth } from "@/hooks/use-auth";
import { humanErrorMessage } from "@/lib/api-error";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Users, AlertTriangle, Mail, Phone, UserCheck, RefreshCw, ChevronRight } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useState } from "react";

interface StuckLeadData {
  type: "overdue" | "compliance_blocked" | "waiting_statement" | "stage_age";
  leadId: number | null;
  merchantId: number;
  businessName: string;
  currentStage: string | null;
  nextActionAt: string | null;
  reason: string;
  stageAgeDays?: number;
  assignedOwnerType?: string;
}

/** Why the lead is here, said once and in words; the stage has its own badge. */
function stuckReason(lead: StuckLeadData): string {
  if (lead.type === "compliance_blocked") {
    if (lead.reason.startsWith("DNC")) return "They asked not to be contacted, or are on a do-not-contact list.";
    return lead.reason.startsWith("Complaint") ? "They made a complaint." : "A legal matter is recorded.";
  }
  const days = plural(lead.stageAgeDays ?? 0, "day");
  if (lead.type === "waiting_statement") return `Statement not received after ${days}`;
  if (lead.type === "stage_age") return `Nothing has happened for ${days}`;
  return lead.nextActionAt ? `Next step was due ${formatBusinessDate(lead.nextActionAt)}` : "Next step is overdue";
}

interface SdrContact {
  id: number;
  merchantId: number | null;
  merchantSource: string | null;
  contactName: string | null;
  title: string | null;
  email: string | null;
  mobile: string | null;
  directPhone: string | null;
  primaryContactFlag: boolean | null;
  roleGuess: string | null;
  bestContactChannel: string | null;
}

function MerchantContactsSection({ merchantId }: { merchantId: number }) {
  const { data, isLoading, isError } = useQuery<SdrContact[]>({
    queryKey: ["/api/sdr/merchants", merchantId, "contacts"],
    queryFn: async () => {
      const res = await fetch(`/api/sdr/merchants/${merchantId}/contacts`, { credentials: "include" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.json();
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground" data-testid={`contacts-loading-${merchantId}`}>
        <Loader2 className="w-3 h-3 animate-spin" /> Loading people…
      </div>
    );
  }

  if (isError) {
    return <div className="py-2 text-xs text-muted-foreground" role="alert" data-testid={`contacts-error-${merchantId}`}>The people at this business could not be loaded. Close and open it to try again.</div>;
  }

  const contacts = data || [];

  if (contacts.length === 0) {
    return (
      <div className="py-2 text-xs text-muted-foreground italic" data-testid={`contacts-empty-${merchantId}`}>
        No people recorded for this business yet.
      </div>
    );
  }

  const isApolloSource = contacts.some((c) => c.merchantSource?.toLowerCase().includes("apollo"));

  return (
    <div className="mt-3 space-y-2" data-testid={`contacts-section-${merchantId}`}>
      <div className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
        <Users className="w-3 h-3" /> People to speak to
        {isApolloSource && (
          <Badge variant="secondary" className="ml-1 text-xs" data-testid={`badge-apollo-source-${merchantId}`}>
            Apollo
          </Badge>
        )}
      </div>
      {contacts.map((contact) => {
        const contactIsApollo = contact.merchantSource?.toLowerCase().includes("apollo");
        return (
          <div
            key={contact.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-1 pl-2 border-l-2 border-border text-xs"
            data-testid={`contact-detail-${contact.id}`}
          >
            <span className="font-medium text-foreground" data-testid={`contact-name-${contact.id}`}>
              {contact.contactName || "Name not recorded"}
            </span>
            {contact.title && (
              <span className="text-muted-foreground" data-testid={`contact-title-${contact.id}`}>{contact.title}</span>
            )}
            {contact.email && (
              <a
                href={`mailto:${contact.email}`}
                className="flex items-center gap-1 text-primary underline underline-offset-2"
                data-testid={`contact-email-${contact.id}`}
              >
                <Mail className="w-3 h-3" />{contact.email}
              </a>
            )}
            {(contact.directPhone || contact.mobile) && (
              <span className="flex items-center gap-1 text-muted-foreground" data-testid={`contact-phone-${contact.id}`}>
                <Phone className="w-3 h-3" />{formatPhone(contact.directPhone || contact.mobile)}
              </span>
            )}
            <div className="flex items-center gap-1 ml-auto">
              {contact.primaryContactFlag && (
                <Badge variant="secondary" className="text-xs" data-testid={`badge-primary-contact-${contact.id}`}>
                  Main contact
                </Badge>
              )}
              {contactIsApollo && (
                <Badge variant="secondary" className="text-xs" data-testid={`badge-apollo-contact-${contact.id}`}>
                  Apollo
                </Badge>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StuckLeads() {
  const { toast } = useToast();
  const isAdmin = useAuth().user?.role === "admin";
  const [expandedMerchant, setExpandedMerchant] = useState<number | null>(null);

  const { data, isLoading, isError, refetch } = useQuery<StuckLeadData[]>({
    queryKey: ["/api/sdr/dashboard/stuck-leads"],
  });

  const handoffMutation = useMutation({
    mutationFn: async (leadId: number) => {
      return apiRequest("POST", `/api/sdr/leads/${leadId}/handoff`, { assignedUserId: "manual_review", note: "Passed on from Stuck leads" });
    },
    onSuccess: () => {
      toast({ title: "Passed to a person", description: "The assistant will leave this business alone until it is given back." });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/dashboard/stuck-leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/sdr/dashboard/summary"] });
    },
    onError: (err: any) => {
      toast({ title: "Not passed to a person", description: humanErrorMessage(err), variant: "destructive" });
    },
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" aria-hidden />
        <span className="ml-2 text-sm text-muted-foreground" role="status">Loading…</span>
      </div>
    );
  }

  if (isError) {
    return (
      <Card data-testid="card-sdr-stuck-leads-error">
        <CardContent className="p-6 text-center">
          <AlertTriangle className="w-8 h-8 text-destructive mx-auto mb-2" />
          <p className="text-sm text-muted-foreground mb-3">Stuck leads could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()} data-testid="btn-retry-stuck-leads">
            <RefreshCw className="w-4 h-4 mr-1" /> Try again
          </Button>
        </CardContent>
      </Card>
    );
  }

  const leads = data || [];

  const typeLabels: Record<string, string> = {
    overdue: "Overdue",
    compliance_blocked: "Do not contact",
    waiting_statement: "Waiting for a statement",
    stage_age: "No movement",
  };

  const typeVariants: Record<string, "destructive" | "secondary" | "outline"> = {
    compliance_blocked: "destructive",
    overdue: "secondary",
    waiting_statement: "outline",
    stage_age: "secondary",
  };

  return (
    <Card data-testid="card-sdr-stuck-leads">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <AlertTriangle className="w-5 h-5 text-muted-foreground" />
          Stuck leads ({leads.length})
        </CardTitle>
      </CardHeader>
      <CardContent>
        {leads.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No stuck leads. A lead shows here when its next step is overdue or nothing has happened for a while.
          </div>
        ) : (
          <div className="space-y-2">
            {leads.map((lead, idx) => {
              const isExpanded = expandedMerchant === lead.merchantId;
              return (
                <div key={`${lead.merchantId}-${idx}`} className="rounded-lg bg-muted/50 overflow-hidden" data-testid={`stuck-lead-${lead.merchantId}`}>
                  <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex-1 min-w-0">
                      <button
                        className="group min-h-11 w-full text-left"
                        aria-expanded={isExpanded}
                        onClick={() => setExpandedMerchant(isExpanded ? null : lead.merchantId)}
                        data-testid={`btn-expand-lead-${lead.merchantId}`}
                      >
                        <div className="flex items-center gap-1 text-sm font-medium underline-offset-2 group-hover:underline">
                          {lead.businessName}
                          <ChevronRight className={`w-3.5 h-3.5 text-muted-foreground transition-transform ${isExpanded ? "rotate-90" : ""}`} />
                        </div>
                      </button>
                      <div className="text-xs text-muted-foreground">{stuckReason(lead)}</div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 sm:ml-2">
                      {lead.currentStage && (
                        <Badge variant="outline" className="text-xs">{sdrStageLabel(lead.currentStage)}</Badge>
                      )}
                      <Badge variant={typeVariants[lead.type] || "secondary"} className="text-xs">
                        {typeLabels[lead.type] || lead.type}
                      </Badge>
                      {isAdmin && lead.assignedOwnerType !== "human" && lead.type !== "compliance_blocked" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-full sm:w-auto"
                          onClick={() => lead.leadId && handoffMutation.mutate(lead.leadId)}
                          disabled={handoffMutation.isPending}
                          data-testid={`btn-handoff-${lead.merchantId}`}
                        >
                          <UserCheck className="w-3 h-3 mr-1" />
                          Pass to a person
                        </Button>
                      )}
                    </div>
                  </div>
                  {isExpanded && (
                    <div className="px-3 pb-3 border-t border-border/50">
                      <MerchantContactsSection merchantId={lead.merchantId} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
