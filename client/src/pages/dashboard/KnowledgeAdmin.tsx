import { useState, useId } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { decodeJsonResponse, isRecord } from "@/lib/decode-json-response";
import { readerState } from "@/lib/reader-state";
import { ResourcesNav } from "@/components/dashboard/ResourcesNav";
import { CrmDataState, CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { useC4RetainedSelection } from "@/hooks/use-c4-retained-selection";
import { knowledgeAdminViews } from "@/lib/crm-destination-state";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, formatBusinessDateTime, plural } from "@shared/crm-format";

interface KnowledgeSource {
  id: number;
  title: string;
  sourceType: string;
  status: string;
  audience: string;
  version: number;
  lastIndexedAt: string | null;
  publishedAt: string | null;
  updatedAt: string;
  content?: string;
}

interface Stats {
  totalSources: number;
  publishedSources: number;
  totalChunks: number;
  indexedSources: number;
  openaiConfigured: boolean;
}

const AUDIENCE: Record<string, string> = { public: "Everyone, website visitors included", merchant: "Signed-in merchants", staff: "Staff only", all: "Everyone who is signed in" };
const STATUS: Record<string, string> = { draft: "Draft", published: "Published", archived: "Archived" };
const LIMIT = 50_000;

const isReindexReceipt = (v: unknown): v is { ok: true; sources: number; chunks: number } =>
  isRecord(v) && v.ok === true && Number.isFinite(v.sources) && Number.isFinite(v.chunks);
const isPublishReceipt = (v: unknown): v is { source: { indexed: boolean } } => isRecord(v) && isRecord(v.source) && typeof v.source.indexed === "boolean";
const isIndexReceipt = (v: unknown): v is { ok: true; chunksWritten: number } =>
  isRecord(v) && v.ok === true && Number.isFinite(v.chunksWritten);

export default function KnowledgeAdmin() {
  const { toast } = useToast();
  const titleId = useId();
  const audienceId = useId();
  const contentId = useId();
  const contentHelpId = useId();
  const tabSelection = useC4RetainedSelection("/dashboard/knowledge-admin", "tab", knowledgeAdminViews, "sources");
  const queryClient = useQueryClient();
  const [newSourceOpen, setNewSourceOpen] = useState(false);
  const [editSource, setEditSource] = useState<KnowledgeSource | null>(null);
  const [archiving, setArchiving] = useState<KnowledgeSource | null>(null);
  const [discarding, setDiscarding] = useState(false);
  const [form, setForm] = useState({ title: "", audience: "public", content: "" });

  const { data: statsData, isError: statsError, refetch: retryStats } = useQuery<Stats>({
    queryKey: ["/api/knowledge/stats"],
  });

  const { data: sourcesData, isLoading, isError: sourcesError, refetch: retrySources } = useQuery<{ sources: KnowledgeSource[] }>({
    queryKey: ["/api/knowledge/sources"],
  });

  const unansweredQuery = useQuery<{ questions: any[] }>({
    queryKey: ["/api/knowledge/unanswered"],
  });
  const unansweredData = unansweredQuery.data;

  const feedbackQuery = useQuery<{ feedback: any[] }>({
    queryKey: ["/api/knowledge/feedback"],
  });
  const feedbackData = feedbackQuery.data;
  const unansweredState = readerState(unansweredQuery);
  const feedbackState = readerState(feedbackQuery);
  const sourcesState = readerState({ isLoading, isError: sourcesError, data: sourcesData });

  const createMutation = useMutation({
    mutationFn: (data: { title: string; audience: string; content: string; status: string }) =>
      apiRequest("POST", "/api/knowledge/sources", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/sources"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/stats"] });
      setNewSourceOpen(false);
      setForm({ title: "", audience: "public", content: "" });
      toast({ title: "Draft saved", description: "Publish it when the AI assistant may use it." });
    },
      });

  const publishMutation = useMutation({
    mutationFn: async (id: number) => decodeJsonResponse(await apiRequest("POST", `/api/knowledge/sources/${id}/publish`), isPublishReceipt, "Publish"),
    onSuccess: (receipt) => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/sources"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/stats"] });
      setEditSource(null);
      if (receipt.source.indexed) toast({ title: "Source published", description: "The AI assistant can use it now." });
      else toast({ title: "The source is still a draft", description: "The AI service did not answer, so it could not be published. Try again in a few minutes.", variant: "destructive" });
    },
    onError: (e: Error) => toast({ title: "The source was not published", description: plainError(e, "It is still a draft. Try again in a few minutes."), variant: "destructive" }),
  });

  const archiveMutation = useMutation({
    mutationFn: (id: number) => apiRequest("POST", `/api/knowledge/sources/${id}/archive`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/sources"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/stats"] });
      setArchiving(null);
      toast({ title: "Source archived" });
    },
    onError: () => toast({ title: "The source was not archived", description: "Nothing changed. Try again in a moment.", variant: "destructive" }),
  });

  const indexMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("POST", `/api/knowledge/sources/${id}/index`);
      return decodeJsonResponse(res, isIndexReceipt, "Index");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/sources"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/stats"] });
      toast({ title: "Source refreshed", description: "The AI assistant uses the latest text." });
    },
    onError: (e: Error) => toast({ title: "The source was not refreshed", description: plainError(e, "The assistant keeps using the earlier text. Try again in a few minutes."), variant: "destructive" }),
  });

  const reindexMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/knowledge/reindex");
      return decodeJsonResponse(res, isReindexReceipt, "Re-index");
    },
    onSuccess: (receipt) => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/sources"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/stats"] });
      toast({ title: "Sources refreshed", description: `The AI assistant uses the latest text of ${plural(receipt.sources, "source")}.` });
    },
    onError: (e: Error) => toast({ title: "The sources were not refreshed", description: plainError(e, "The assistant keeps using the earlier text. Try again in a few minutes."), variant: "destructive" }),
  });

  const resolveMutation = useMutation({
    mutationFn: ({ id, note }: { id: number; note: string }) =>
      apiRequest("POST", `/api/knowledge/unanswered/${id}/resolve`, { note }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge/unanswered"] });
      toast({ title: "Question closed" });
    },
    onError: () => toast({ title: "The question was not closed", description: "It is still in the list. Try again in a moment.", variant: "destructive" }),
  });

  const sources = sourcesData?.sources ?? [];
  const stats = statsData;
  const unanswered = unansweredData?.questions ?? [];
  const feedback = feedbackData?.feedback ?? [];

  const typed = form.title.trim() !== "" || form.content.trim() !== "";
  const openNew = (start = { title: "", audience: "public", content: "" }) => { createMutation.reset(); setForm(start); setNewSourceOpen(true); };
  const closeNew = () => { if (createMutation.isPending) return; if (typed) setDiscarding(true); else setNewSourceOpen(false); };
  const stale = (what: string, label: string, retry: () => void) => <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-sm"><span>These {what} may be out of date; the latest could not be loaded.</span><Button variant="outline" className="min-h-11" onClick={retry}>{label}</Button></div>;

  return (
    <CrmPage className="space-y-6" data-testid="knowledge-admin-page">
      <ResourcesNav current="/dashboard/knowledge-admin" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <CrmPageHeader title="Knowledge for the AI assistant" description="The approved Liberty text the assistant answers from. It uses published sources only." />
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" onClick={() => openNew()} data-testid="button-add-source">Add source</Button>
          <Button variant="outline" className="min-h-11" onClick={() => reindexMutation.mutate()} disabled={reindexMutation.isPending || !stats?.openaiConfigured || !stats.publishedSources} data-testid="button-reindex-all">{reindexMutation.isPending ? "Refreshing…" : "Refresh all"}</Button>
        </div>
      </div>

      {statsError ? <div role="alert" className="space-y-2">
        <p>The totals could not be loaded.</p>
        <Button variant="outline" className="min-h-11" onClick={() => void retryStats()}>Load totals again</Button>
      </div> : stats && (
        <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border bg-card px-4 py-3">
          {([["Sources", stats.totalSources], ["Published", stats.publishedSources], ["In use by the assistant", stats.indexedSources]] as const).map(([label, value]) =>
            <div key={label}><dt className="text-sm text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
      )}
      {stats && !statsError && !stats.openaiConfigured && (
        <p role="status" className="rounded-lg border bg-card px-4 py-3 text-sm">The AI service is not set up, so sources cannot be published or refreshed. You can still write drafts. Ask an admin to connect it.</p>
      )}

      <Tabs value={tabSelection.value} onValueChange={(v) => tabSelection.setValue(v as typeof knowledgeAdminViews[number])}>
        <PageTabsRow label="Knowledge section" value={tabSelection.value} onChange={(v) => tabSelection.setValue(v as typeof knowledgeAdminViews[number])} tabs={[
          { value: "sources", label: `Sources${sourcesState === "ready" || sourcesState === "stale" ? ` (${sources.length})` : ""}`, testId: "tab-sources" },
          { value: "unanswered", label: `Unanswered${unanswered.length > 0 ? ` (${unanswered.length}${unanswered.length === 50 ? "+" : ""})` : ""}`, testId: "tab-unanswered" },
          { value: "feedback", label: "Feedback", testId: "tab-feedback" },
        ]} />

        <TabsContent value="sources" className="mt-4">
          {sourcesState === "unavailable" ? (
            <div role="alert" className="space-y-3 py-6">
              <p>The sources could not be loaded. This does not mean there are none.</p>
              <Button variant="outline" className="min-h-11" onClick={() => void retrySources()}>Retry sources</Button>
            </div>
          ) : sourcesState === "loading" ? (
            <CrmDataState state="loading" message="Loading sources…" />
          ) : sources.length === 0 ? (
            <CrmDataState state="empty" message="No sources yet. Add one, such as an answer to a common question, then publish it so the assistant can use it." />
          ) : (
            <div className="rounded-lg border bg-card px-4">
              {sourcesState === "stale" && stale("sources", "Retry sources", () => void retrySources())}
              <ul className="divide-y">{sources.map(src => (
                <li key={src.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3" data-testid={`source-card-${src.id}`}>
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><span className="min-w-0 break-words">{src.title}</span><Badge variant={src.status === "published" ? "default" : "outline"}>{STATUS[src.status] ?? "Other"}</Badge></div>
                    <p className="mt-0.5 text-xs text-muted-foreground">{AUDIENCE[src.audience] ?? "Audience not recorded"} · Updated {formatBusinessDate(src.updatedAt)}{src.status === "published" && !src.lastIndexedAt ? " · Not in use yet, choose Refresh" : ""}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {src.status === "draft" && <Button variant="outline" className="min-h-11" aria-label={`Publish ${src.title}`} onClick={() => publishMutation.mutate(src.id)} disabled={publishMutation.isPending || !stats?.openaiConfigured} data-testid={`button-publish-${src.id}`}>{publishMutation.isPending && publishMutation.variables === src.id ? "Publishing…" : "Publish"}</Button>}
                    {src.status === "published" && <Button variant="outline" className="min-h-11" aria-label={`Refresh ${src.title}`} onClick={() => indexMutation.mutate(src.id)} disabled={indexMutation.isPending || !stats?.openaiConfigured} data-testid={`button-index-${src.id}`}>{indexMutation.isPending && indexMutation.variables === src.id ? "Refreshing…" : "Refresh"}</Button>}
                    <Button variant="ghost" className="min-h-11" aria-label={`View ${src.title}`} onClick={() => setEditSource(src)} data-testid={`button-view-${src.id}`}>View</Button>
                    {src.status !== "archived" && <Button variant="ghost" className="min-h-11" onClick={() => setArchiving(src)} aria-label={`Archive source ${src.title ?? src.id}`} data-testid={`button-archive-${src.id}`}>Archive</Button>}
                  </div>
                </li>))}</ul>
            </div>
          )}
        </TabsContent>

        <TabsContent value="unanswered" className="mt-4">
          {unansweredState === "loading" ? (
            <CrmDataState state="loading" message="Loading unanswered questions…" />
          ) : unansweredState === "unavailable" ? (
            <CrmDataState state="unavailable" message="Unanswered questions could not be loaded." onRetry={() => void unansweredQuery.refetch()} />
          ) : unanswered.length === 0 ? (
            <CrmDataState state="empty" message="No unanswered questions. Questions the assistant could not answer well show here." />
          ) : (
            <div className="rounded-lg border bg-card px-4">
              {unansweredState === "stale" && stale("questions", "Retry questions", () => void unansweredQuery.refetch())}
              <ul className="divide-y">{unanswered.map((q: any) => (
                <li key={q.id} className="space-y-2 py-3" data-testid={`unanswered-${q.id}`}>
                  <p className="break-words text-sm font-medium">{q.question}</p>
                  <p className="text-xs text-muted-foreground">{AUDIENCE[q.audience] ?? "Audience not recorded"} · {formatBusinessDateTime(q.created_at)}</p>
                  {q.ai_response && <details className="text-sm text-muted-foreground"><summary className="inline-flex min-h-11 cursor-pointer items-center">What the assistant said</summary><p className="whitespace-pre-wrap break-words pb-2">{q.ai_response}</p></details>}
                  <div className="flex flex-wrap gap-2">
                    <Button variant="outline" className="min-h-11" onClick={() => openNew({ title: `Question: ${q.question.slice(0, 80)}`, audience: AUDIENCE[q.audience] ? q.audience : "public", content: "" })} data-testid={`button-create-from-${q.id}`}>Write the answer</Button>
                    <Button variant="ghost" className="min-h-11" disabled={resolveMutation.isPending} onClick={() => resolveMutation.mutate({ id: q.id, note: "Reviewed, no action needed" })} data-testid={`button-resolve-${q.id}`}>Close question</Button>
                  </div>
                </li>))}</ul>
            </div>
          )}
        </TabsContent>

        <TabsContent value="feedback" className="mt-4">
          {feedbackState === "loading" ? (
            <CrmDataState state="loading" message="Loading feedback…" />
          ) : feedbackState === "unavailable" ? (
            <CrmDataState state="unavailable" message="Feedback could not be loaded." onRetry={() => void feedbackQuery.refetch()} />
          ) : feedback.length === 0 ? (
            <CrmDataState state="empty" message="No feedback yet. It shows here when someone rates an answer from the assistant." />
          ) : (
            <div className="rounded-lg border bg-card px-4">
              {feedbackState === "stale" && stale("ratings", "Retry feedback", () => void feedbackQuery.refetch())}
              <ul className="divide-y">{feedback.map((f: any) => (
                <li key={f.id} className="flex items-start gap-3 py-3">
                  {f.rating === "thumbs_up" ? <ThumbsUp className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> : <ThumbsDown className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden="true" />}
                  <div className="min-w-0 flex-1"><p className="text-sm font-medium">{f.rating === "thumbs_up" ? "Helpful" : "Not helpful"} <span className="text-xs font-normal text-muted-foreground">{formatBusinessDateTime(f.created_at)}</span></p>
                    {f.comment && <p className="break-words text-sm">{f.comment}</p>}
                    {f.message_content && <p className="line-clamp-3 break-words text-sm text-muted-foreground">{f.message_content}</p>}</div>
                </li>))}</ul>
            </div>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={newSourceOpen} onOpenChange={(open) => { if (!open) closeNew(); }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add a source</DialogTitle>
            <DialogDescription>Text the assistant may answer from once you publish it.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <label htmlFor={titleId} className="text-sm font-medium">Title <span aria-hidden="true">*</span></label>
              <Input
                id={titleId}
                required
                aria-required="true"
                value={form.title}
                onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
                placeholder="How to prevent chargebacks"
                maxLength={200}
                className="mt-1 min-h-11"
                data-testid="input-source-title"
              />
            </div>
            <div>
              <label htmlFor={audienceId} className="text-sm font-medium">Audience: who may get this answer</label>
              <Select value={form.audience} onValueChange={v => setForm(f => ({ ...f, audience: v }))}>
                <SelectTrigger id={audienceId} className="mt-1 min-h-11" data-testid="select-source-audience">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(AUDIENCE).map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor={contentId} className="text-sm font-medium">Content <span aria-hidden="true">*</span></label>
              <Textarea
                id={contentId}
                required
                aria-required="true"
                aria-describedby={contentHelpId}
                value={form.content}
                onChange={e => setForm(f => ({ ...f, content: e.target.value }))}
                placeholder="Paste or type the approved text"
                className="crm-prose-editor mt-1"
                data-testid="textarea-source-content"
              />
              <p id={contentHelpId} className="text-xs text-muted-foreground mt-1">{form.content.length.toLocaleString("en-US")} of 50,000 characters. It is saved as a draft.</p>
              {createMutation.isError && (
                <p role="alert" className="text-sm text-destructive mt-2">{plainError(createMutation.error, "The draft was not saved. Your text is still here; try again in a moment.")}</p>
              )}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="min-h-11" onClick={closeNew}>Cancel</Button>
            <Button
              className="min-h-11"
              onClick={() => createMutation.mutate({ ...form, title: form.title.trim(), status: "draft" })}
              disabled={createMutation.isPending || !form.title.trim() || !form.content.trim() || form.content.length > LIMIT}
              data-testid="button-create-source"
            >
              {createMutation.isPending ? "Saving…" : "Save draft"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {editSource && (
        <Dialog open onOpenChange={() => setEditSource(null)}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle className="break-words">{editSource.title}</DialogTitle>
              <DialogDescription>{STATUS[editSource.status] ?? "Other"} · {AUDIENCE[editSource.audience] ?? "Audience not recorded"}{editSource.lastIndexedAt ? ` · In use since ${formatBusinessDate(editSource.lastIndexedAt)}` : ""}</DialogDescription>
            </DialogHeader>
            <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-words rounded-md border p-3 text-sm leading-5" tabIndex={0} aria-label="Source text">
              {editSource.content ?? "The text could not be loaded. Close this and refresh the page."}
            </div>
            <DialogFooter>
              <Button variant="outline" className="min-h-11" onClick={() => setEditSource(null)}>Close</Button>
              {editSource.status === "draft" && <Button className="min-h-11" onClick={() => publishMutation.mutate(editSource.id)} disabled={publishMutation.isPending || !stats?.openaiConfigured}>{publishMutation.isPending ? "Publishing…" : "Publish"}</Button>}
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
      <ConfirmDialog open={!!archiving} title="Archive this source?" description={`The assistant stops using “${archiving?.title}”. The text stays in this list as archived and cannot be published again here.`} confirmLabel="Archive source" busy={archiveMutation.isPending} onConfirm={() => archiving && archiveMutation.mutate(archiving.id)} onClose={() => setArchiving(null)} testId="dialog-archive-source" />
      <ConfirmDialog open={discarding} title="Close without saving?" description="The text you typed has not been saved." confirmLabel="Close without saving" cancelLabel="Keep writing" destructive onConfirm={() => { setDiscarding(false); setNewSourceOpen(false); }} onClose={() => setDiscarding(false)} testId="dialog-discard-source" />
    </CrmPage>
  );
}
