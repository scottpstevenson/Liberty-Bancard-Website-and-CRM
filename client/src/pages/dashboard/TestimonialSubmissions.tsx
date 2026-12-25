import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { formatBusinessDate, formatPhone } from "@shared/crm-format";
import type { TestimonialSubmission } from "@shared/schema";
import { PageTitle } from "@/components/ui/page-header";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { MailTag } from "@/components/communications/MailParts";
import { useCrmActorIdentity, useCrmQuery as useQuery } from "@/hooks/use-crm-query";
import { useOwnerNames } from "@/hooks/use-owner-names";
import { useToast } from "@/hooks/use-toast";
import { c4WorkspaceSelection, testimonialUrl, testimonialViews } from "@/lib/crm-destination-state";
import { plainLabel } from "@/lib/plain-label";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { requestProblem } from "@/lib/request-problem";

type SubmissionUpdate = { status?: "pending" | "approved" | "rejected"; publish?: boolean; reviewNotes?: string | null };
type StatusFilter = "all" | "pending" | "approved" | "rejected";
type Command = { id: number; updates: SubmissionUpdate; done: string };

const statusLabels: Record<string, string> = { pending: "Waiting for review", approved: "Approved", rejected: "Rejected" };
const emptyText: Record<StatusFilter, string> = { pending: "No stories are waiting for review", approved: "No approved stories yet", rejected: "No rejected stories", all: "No stories yet" };

export default function TestimonialSubmissions() {
  const { toast } = useToast();
  const staffName = useOwnerNames();
  const viewState = c4WorkspaceSelection(useSearch(), "testimonialView", testimonialViews, "pending");
  const filter = viewState.value as StatusFilter;
  const [, navigate] = useLocation();
  const setFilter = (value: StatusFilter) => navigate(testimonialUrl(window.location.search, window.location.hash, value));
  const [notesById, setNotesById] = useState<Record<number, string>>({});
  const [confirming, setConfirming] = useState<{ story: TestimonialSubmission; action: "publish" | "unpublish" | "reject" | "reopen" } | null>(null);
  const actorIdentity = useCrmActorIdentity();
  useEffect(() => { setNotesById({}); setConfirming(null); }, [actorIdentity]);

  // One read covers every status, so the counts stay true whichever status is showing.
  const { data: submissions, isLoading, isError, error, refetch } = useQuery<TestimonialSubmission[]>({
    queryKey: ["/api/testimonial-submissions"],
    enabled: !viewState.issues.length,
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/testimonial-submissions", { credentials: "include", signal });
      if (!res.ok) throw new Error(`${res.status}: Story records unavailable`);
      const rows = await res.json();
      if (!Array.isArray(rows) || rows.some(row => !Number.isInteger(row?.id))) throw new Error("Story record shape unavailable");
      return rows;
    },
  });

  const update = useMutation({
    mutationFn: async ({ id, updates }: Command) => {
      if (viewState.issues.length || isLoading || isError || !submissions?.some(row => row.id === id)) throw new Error("Reload the stories, then try again.");
      return (await apiRequest("PATCH", `/api/testimonial-submissions/${id}`, updates)).json();
    },
    onSuccess: (_row, { id, updates, done }) => {
      if ("reviewNotes" in updates) setNotesById(({ [id]: _saved, ...rest }) => rest);
      setConfirming(null);
      queryClient.invalidateQueries({ queryKey: ["/api/testimonial-submissions"] });
      toast({ title: done });
    },
    onError: err => { if (!confirming) toast({ title: "The story was not changed", description: requestProblem(err, "Try again."), variant: "destructive" }); },
  });

  const readAvailable = !viewState.issues.length && !isLoading && !isError && !!submissions;
  const all = readAvailable ? submissions : [];
  const list = filter === "all" ? all : all.filter(story => story.status === filter);
  const countOf = (status: string) => all.filter(story => story.status === status).length;
  const counts = [["Waiting", "pending", countOf("pending")], ["Approved", "approved", countOf("approved")], ["On the website", "published", all.filter(story => story.status === "approved" && story.publish).length], ["Rejected", "rejected", countOf("rejected")]] as const;

  /** What is typed in the notes box; the saved note until someone types. Decisions save it too. */
  const noteText = (story: TestimonialSubmission) => notesById[story.id] ?? story.reviewNotes ?? "";
  const noteChanged = (story: TestimonialSubmission) => noteText(story) !== (story.reviewNotes ?? "");
  const withNote = (story: TestimonialSubmission) => noteChanged(story) ? { reviewNotes: noteText(story).trim() || null } : {};
  const confirmations = {
    publish: { title: "Show this story on the website?", description: "Anyone can read it on the public testimonials page.", label: "Show on website", done: "Story is on the website", updates: { publish: true } },
    unpublish: { title: "Take this story off the website?", description: "It stays approved here. You can show it again later.", label: "Take off website", done: "Story taken off the website", updates: { publish: false } },
    reject: { title: "Reject this story?", description: "It will not be shown on the website. The person is not told. You can reopen it later.", label: "Reject", done: "Story rejected", updates: { status: "rejected" as const, publish: false } },
    reopen: { title: "Reopen this story?", description: "It comes off the website and goes back to waiting for review.", label: "Reopen", done: "Story reopened", updates: { status: "pending" as const, publish: false } },
  };

  return (
    <div className="space-y-4" data-testid="page-testimonial-submissions">
      <div>
        <PageTitle className="text-xl font-semibold" data-testid="text-page-title">Testimonials</PageTitle>
        <p className="mt-1 max-w-[68ch] text-sm text-muted-foreground">Stories merchants sent through the website. Approve one, then choose whether to show it on the public testimonials page.</p>
      </div>

      <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
        {counts.map(([label, key, value]) => <div key={key} className="flex items-baseline gap-1.5" data-testid={`card-stat-${key}`}><dt className="text-muted-foreground">{label}</dt>
          <dd className="font-semibold tabular-nums" data-testid={`text-count-${key}`}>{isLoading ? "Loading" : readAvailable ? value : "Unavailable"}</dd></div>)}
      </dl>

      <Tabs value={filter} onValueChange={value => setFilter(value as StatusFilter)}>
        <TabsList data-testid="tabs-status-filter">
          <TabsTrigger value="pending" data-testid="tab-pending">Waiting</TabsTrigger>
          <TabsTrigger value="approved" data-testid="tab-approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected" data-testid="tab-rejected">Rejected</TabsTrigger>
          <TabsTrigger value="all" data-testid="tab-all">All</TabsTrigger>
        </TabsList>
      </Tabs>

      {viewState.issues.length ? <CrmDataState state="unavailable" message="This link has conflicting filters. Pick Waiting, Approved, Rejected or All." />
      : isError ? <CrmDataState state={/^403:/.test(error?.message || "") ? "denied" : "unavailable"} message="Stories could not be loaded. This does not mean there are none." onRetry={() => void refetch()} />
      : isLoading ? <div role="status" aria-label="Loading stories" className="space-y-3">{[0, 1].map(i => <Skeleton key={i} className="h-40 w-full" />)}</div>
      : list.length === 0 ? (
        <div className="rounded-lg border p-8 text-center text-sm" data-testid="text-no-submissions">
          <p className="font-medium">{emptyText[filter]}</p>
          <p className="mt-1 text-muted-foreground">Stories sent through the website's testimonial form appear here.</p>
        </div>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {list.map(story => {
            const saving = update.isPending && update.variables?.id === story.id;
            return (
              <li key={story.id} className="space-y-4 p-4 sm:p-5" data-testid={`card-submission-${story.id}`} aria-busy={saving}>
                <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="break-words text-base font-semibold" data-testid={`text-name-${story.id}`}>{story.name}</h2>
                      <span data-testid={`badge-status-${story.status}`}><MailTag tone={story.status === "approved" ? "good" : "quiet"}>{statusLabels[story.status] ?? "Status not recorded"}</MailTag></span>
                      {story.status === "approved" && story.publish && <span data-testid={`badge-published-${story.id}`}><MailTag tone="good">On the website</MailTag></span>}
                    </div>
                    {(story.businessName || story.industry) && <p className="mt-0.5 break-words text-sm">
                      {story.businessName && <span data-testid={`text-business-${story.id}`}>{story.businessName}</span>}{story.businessName && story.industry && ", "}
                      {story.industry && <span data-testid={`badge-industry-${story.id}`}>{plainLabel(story.industry)}</span>}</p>}
                    <p className="mt-0.5 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
                      <span className="break-words [overflow-wrap:anywhere]" data-testid={`text-email-${story.id}`}>{story.email}</span>
                      {story.phone && <span data-testid={`text-phone-${story.id}`}>{formatPhone(story.phone)}</span>}
                      {story.savingsAmount && <span data-testid={`text-savings-${story.id}`}>Says they save {story.savingsAmount}</span>}
                    </p>
                  </div>
                  <p className="text-sm text-muted-foreground" data-testid={`text-created-${story.id}`}>Sent {formatBusinessDate(story.createdAt)}</p>
                </div>

                <p className="max-w-[68ch] whitespace-pre-wrap break-words text-base leading-relaxed [overflow-wrap:anywhere] md:text-[15px]" data-testid={`text-story-${story.id}`}>{story.story}</p>
                {story.videoLink && <a href={story.videoLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4" data-testid={`link-video-${story.id}`}>Open their video</a>}

                <div className="max-w-[68ch] space-y-1.5">
                  <Label htmlFor={`story-note-${story.id}`}>Note for staff</Label>
                  <Textarea id={`story-note-${story.id}`} rows={2} maxLength={5000} className="text-base md:text-sm" value={noteText(story)} disabled={saving}
                    onChange={event => setNotesById(notes => ({ ...notes, [story.id]: event.target.value }))} data-testid={`textarea-notes-${story.id}`} />
                  {noteChanged(story) && <Button variant="outline" size="sm" className="min-h-11" disabled={saving} data-testid={`button-save-note-${story.id}`}
                    onClick={() => update.mutate({ id: story.id, updates: { reviewNotes: noteText(story).trim() || null }, done: "Note saved" })}>Save note</Button>}
                  {story.reviewedBy && <p className="text-sm text-muted-foreground" data-testid={`text-reviewed-by-${story.id}`}>Reviewed by {staffName(story.reviewedBy)}{story.reviewedAt && ` on ${formatBusinessDate(story.reviewedAt)}`}</p>}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {story.status !== "approved" && <Button className="min-h-11" disabled={update.isPending} data-testid={`button-approve-${story.id}`}
                    onClick={() => update.mutate({ id: story.id, updates: { status: "approved", ...withNote(story) }, done: "Story approved" })}>Approve</Button>}
                  {story.status !== "rejected" && <Button variant="outline" className="min-h-11" disabled={update.isPending} data-testid={`button-reject-${story.id}`}
                    onClick={() => { update.reset(); setConfirming({ story, action: "reject" }); }}>Reject</Button>}
                  {story.status !== "pending" && <Button variant="ghost" className="min-h-11" disabled={update.isPending} data-testid={`button-reopen-${story.id}`}
                    onClick={() => { if (story.publish) { update.reset(); setConfirming({ story, action: "reopen" }); } else update.mutate({ id: story.id, updates: confirmations.reopen.updates, done: confirmations.reopen.done }); }}>Reopen</Button>}
                  {story.status === "approved" && <span className="flex min-h-11 items-center gap-2">
                    <Switch id={`publish-${story.id}`} checked={!!story.publish} disabled={update.isPending} data-testid={`switch-publish-${story.id}`}
                      onCheckedChange={checked => { update.reset(); setConfirming({ story, action: checked ? "publish" : "unpublish" }); }} />
                    <Label htmlFor={`publish-${story.id}`} className="flex min-h-11 items-center" data-testid={`text-publish-label-${story.id}`}>Show on the website</Label>
                  </span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {confirming && <ConfirmDialog open title={confirmations[confirming.action].title} description={confirmations[confirming.action].description} confirmLabel={confirmations[confirming.action].label}
        destructive={confirming.action === "reject"} busy={update.isPending} problem={update.isError ? requestProblem(update.error, "The story was not changed. Try again.") : undefined} testId="dialog-confirm-story"
        onClose={() => setConfirming(null)} onConfirm={() => update.mutate({ id: confirming.story.id, updates: { ...confirmations[confirming.action].updates, ...(confirming.action === "reject" ? withNote(confirming.story) : {}) }, done: confirmations[confirming.action].done })} />}
    </div>
  );
}
