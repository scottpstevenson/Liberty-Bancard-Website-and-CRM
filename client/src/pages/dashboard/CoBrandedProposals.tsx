import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Copy,
  ExternalLink,
  Send,
  MoreVertical,
  Zap,
  Search,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { formatBusinessDate } from "@shared/crm-format";
import { plainError } from "@/lib/report-error";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { CoBrandedProposal, Contact } from "@shared/schema";

type ProposalWithContact = CoBrandedProposal & {
  contact: Pick<Contact, "id" | "firstName" | "lastName" | "email" | "ghlContactId"> | null;
  partnerName: string | null;
  viewerUrl?: string;
};

const STATUS: Record<string, string> = { draft: "Draft", sent: "Sent", viewed: "Viewed", accepted: "Accepted", declined: "Declined", expired: "Expired" };

type SortKey = "merchantName" | "status" | "viewCount" | "createdAt";

function SortTh({
  label, skey, sortKey, sortDir, onSort,
}: {
  label: string; skey: SortKey; sortKey: SortKey; sortDir: "asc" | "desc";
  onSort: (k: SortKey) => void;
}) {
  const active = sortKey === skey;
  return (
    <button
      type="button"
      aria-label={`Sort by ${label.toLowerCase()}`}
      className="flex min-h-11 items-center gap-1 whitespace-nowrap transition-colors hover:text-foreground"
      onClick={() => onSort(skey)}
      data-testid={`sort-${skey}`}
    >
      {label}
      {active
        ? sortDir === "asc" ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />
        : <ChevronDown className="w-3 h-3 opacity-30" />}
    </button>
  );
}

export default function CoBrandedProposals() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [selectedProposal, setSelectedProposal] = useState<ProposalWithContact | null>(null);
  const [workflowKey, setWorkflowKey] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("desc");
    }
  };

  const [toSend, setToSend] = useState<ProposalWithContact | null>(null);
  const { data: proposals = [], isLoading, isError, refetch } = useQuery<ProposalWithContact[]>({
    queryKey: ["/api/co-branded-proposals"],
  });

  const sendMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("POST", `/api/co-branded-proposals/${id}/send`);
    },
    onSuccess: () => {
      toast({ title: "Proposal sent" });
      queryClient.invalidateQueries({ queryKey: ["/api/co-branded-proposals"] });
    },
    onError: (err: Error) => {
      toast({
        title: "Proposal not sent",
        description: plainError(err),
        variant: "destructive",
      });
    },
  });

  const enrollMutation = useMutation({
    mutationFn: async ({ id, workflowKey }: { id: number; workflowKey: string }) => {
      await apiRequest("POST", `/api/co-branded-proposals/${id}/enroll-workflow`, { workflowKey });
    },
    onSuccess: () => {
      toast({ title: "Follow-up started" });
      setSelectedProposal(null);
      setWorkflowKey("");
    },
    onError: (err: Error) => {
      toast({
        title: "Follow-up not started",
        description: plainError(err),
        variant: "destructive",
      });
    },
  });

  const copyLink = async (token: string) => {
    const url = `${window.location.origin}/co-branded-proposal/${token}`;
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "Link not copied", description: "Open the proposal and copy the address from your browser.", variant: "destructive" });
    }
  };

  const filteredProposals = proposals.filter((p) =>
    p.merchantName?.toLowerCase().includes(search.toLowerCase()) ||
    p.partnerName?.toLowerCase().includes(search.toLowerCase())
  );

  const sortedProposals = [...filteredProposals].sort((a, b) => {
    const dir = sortDir === "asc" ? 1 : -1;
    switch (sortKey) {
      case "merchantName": return dir * (a.merchantName ?? "").localeCompare(b.merchantName ?? "");
      case "status":       return dir * (a.status ?? "").localeCompare(b.status ?? "");
      case "viewCount":    return dir * ((a.viewCount ?? 0) - (b.viewCount ?? 0));
      case "createdAt":    return dir * (new Date(a.createdAt ?? 0).getTime() - new Date(b.createdAt ?? 0).getTime());
      default: return 0;
    }
  });

  return (
    <CrmPage className="space-y-4">
      <CrmPageHeader title="Co-branded proposals" description="Savings proposals that carry a partner's name. Make a new one from a deal." titleTestId="text-page-title" />

      <div className="flex items-center gap-2 max-w-sm">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search by merchant or partner"
            placeholder="Search by merchant or partner"
            className="min-h-11 pl-8"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="input-search-proposals"
          />
        </div>
      </div>

      {isError ? <CrmDataState state="unavailable" message="Proposals could not be loaded." onRetry={() => void refetch()} /> : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  <SortTh label="Merchant" skey="merchantName" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                </TableHead>
                <TableHead>Partner</TableHead>
                <TableHead>
                  <SortTh label="Status" skey="status" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                </TableHead>
                <TableHead>
                  <SortTh label="Views" skey="viewCount" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                </TableHead>
                <TableHead>Accepted</TableHead>
                <TableHead>
                  <SortTh label="Created" skey="createdAt" sortKey={sortKey} sortDir={sortDir} onSort={handleSort} />
                </TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={7}>
                      <Skeleton className="h-6 w-full" />
                    </TableCell>
                  </TableRow>
                ))
              ) : sortedProposals.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="h-24 whitespace-normal text-center text-muted-foreground">
                    {proposals.length ? "No proposal matches that name." : "No co-branded proposals yet. Open a deal that came from a partner to make one."}
                  </TableCell>
                </TableRow>
              ) : (
                sortedProposals.map((proposal) => (
                  <TableRow key={proposal.id} data-testid={`row-proposal-${proposal.id}`}>
                    <TableCell>
                      <span className="break-words font-medium">{proposal.merchantName || "Name not recorded"}</span>
                    </TableCell>
                    <TableCell className="text-sm">
                      {proposal.partnerName ?? <span className="text-muted-foreground">Not recorded</span>}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={proposal.status === "accepted" ? "default" : "secondary"}
                      >
                        {STATUS[proposal.status ?? "draft"] ?? "Unknown"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm tabular-nums" data-testid={`text-view-count-${proposal.id}`}>
                      {proposal.viewCount ?? 0}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm" data-testid={`text-accepted-at-${proposal.id}`}>
                      {proposal.acceptedAt
                        ? formatBusinessDate(proposal.acceptedAt)
                        : <span className="text-muted-foreground">{proposal.status === "accepted" ? "Date not recorded" : "Not yet"}</span>}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-sm">
                      {formatBusinessDate(proposal.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="outline" className="min-h-11" aria-label={`Actions for ${proposal.merchantName || "this proposal"}`} data-testid={`button-actions-${proposal.id}`}>
                            Actions <MoreVertical className="ml-1 h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56 [&_[role=menuitem]]:min-h-11">
                          <DropdownMenuItem
                            onClick={() => void copyLink(proposal.token)}
                            className="gap-2"
                            data-testid={`button-copy-link-${proposal.id}`}
                          >
                            <Copy className="w-4 h-4" /> Copy link
                          </DropdownMenuItem>
                          <DropdownMenuItem asChild>
                            <a
                              href={`/co-branded-proposal/${proposal.token}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="gap-2 w-full cursor-pointer"
                              data-testid={`button-preview-${proposal.id}`}
                            >
                              <ExternalLink className="w-4 h-4" /> Open as the customer
                            </a>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            onClick={() => setToSend(proposal)}
                            disabled={sendMutation.isPending}
                            className="gap-2"
                            data-testid={`button-send-ghl-${proposal.id}`}
                          >
                            <Send className="w-4 h-4" />
                            {sendMutation.isPending ? "Sending…" : "Email to the merchant"}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => setSelectedProposal(proposal)}
                            className="gap-2"
                            data-testid={`button-enroll-workflow-${proposal.id}`}
                          >
                            <Zap className="w-4 h-4" /> Start a follow-up
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={!!selectedProposal} onOpenChange={(open) => { if (!open) { setSelectedProposal(null); setWorkflowKey(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Start a follow-up</DialogTitle>
            <DialogDescription>{selectedProposal?.merchantName || "The merchant"} joins the GoHighLevel follow-up you choose. It only starts if this contact can be emailed.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="proposal-follow-up" className="text-sm font-medium">Follow-up</label>
              <Select value={workflowKey} onValueChange={setWorkflowKey}>
                <SelectTrigger id="proposal-follow-up" data-testid="select-workflow">
                  <SelectValue placeholder="Choose a follow-up" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="proposal_followup">Proposal follow-up</SelectItem>
                  <SelectItem value="long_term_nurture">Long-term check-ins</SelectItem>
                  <SelectItem value="statement_analyzed">After a statement review</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2 pt-2 [&_button]:min-h-11">
              <Button variant="outline" onClick={() => setSelectedProposal(null)}>
                Cancel
              </Button>
              <Button
                disabled={!workflowKey || enrollMutation.isPending}
                onClick={() =>
                  selectedProposal &&
                  enrollMutation.mutate({ id: selectedProposal.id, workflowKey })
                }
                data-testid="button-confirm-enroll"
              >
                {enrollMutation.isPending ? "Starting…" : "Start follow-up"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!toSend} onOpenChange={(open) => { if (!open) setToSend(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Email this proposal?</AlertDialogTitle>
            <AlertDialogDescription>{toSend?.contact?.email ? `${toSend.merchantName || "The merchant"} gets an email at ${toSend.contact.email} with a link to the proposal.` : "This merchant has no email address on file, so it cannot be sent. Add one to the contact first."}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={!toSend?.contact?.email} onClick={() => { if (toSend) sendMutation.mutate(toSend.id); setToSend(null); }} data-testid="button-confirm-send-proposal">Email proposal</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </CrmPage>
  );
}
