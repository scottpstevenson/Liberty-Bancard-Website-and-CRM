import { PageTitle } from "@/components/ui/page-header";
import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { PageTabsRow } from "@/components/crm/PageTabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { BackToPosts, ContentCounts, postWhen } from "@/components/dashboard/ContentPieces";
import { plainError } from "@/lib/report-error";
import { businessInputToInstant, instantToBusinessInput } from "@shared/business-time";
import { plural } from "@shared/crm-format";
import { ReaderStatus } from "@/components/dashboard/ReaderStatus";
import { readerState } from "@/lib/reader-state";
import { Loader2 } from "lucide-react";

const PILLARS = ["Cost & Pricing", "Programs", "Industry", "Compliance & Security"] as const;
const TONES = ["educational", "story", "data", "contrarian", "community"] as const;

interface SocialPost {
  id: number;
  platform: string;
  body: string;
  hashtags: string[] | null;
  linkUrl: string | null;
  status: string;
  pillar: string | null;
  cluster: string | null;
  authorName: string | null;
  scheduledAt: string | null;
  publishedAt: string | null;
  externalPostUrl: string | null;
  createdAt: string;
}

const TONE: Record<string, string> = { educational: "Educational", story: "Story", data: "Data", contrarian: "Contrarian", community: "Community" };
/** The scheduled time typed as Eastern, or a sentence saying what is wrong with it. */
function scheduledFor(status: string, input: string): { at: string | null; problem?: string } {
  const at = businessInputToInstant(input);
  if (status !== "scheduled") return { at: at?.toISOString() ?? null };
  if (!at || at <= new Date()) return { at: null, problem: "Choose a date and time in the future." };
  return { at: at.toISOString() };
}
const splitTags = (input: string) => input.split(/[,\s]+/).map(s => s.replace(/^#/, "").trim()).filter(Boolean);
/** Same limits as the server, said in words. */
function contentProblem(body: string, tags: string[], link: string) {
  if (!body.trim()) return "Write the post first.";
  if (body.length > 3000) return "LinkedIn allows 3,000 characters. Shorten the post.";
  if (tags.length > 15 || tags.some(t => t.length > 60)) return "Use up to 15 hashtags, each up to 60 characters.";
  if (link && !/^https?:\/\/[^\s.]+\.[^\s]+$/.test(link)) return "Enter the full link, starting with https://";
  return "";
}

export default function SocialComposer() {
  const { toast } = useToast();
  const [tab, setTab] = useState("drafts");
  const [editingId, setEditingId] = useState<number | null>(null);

  // Generate state
  const [genPillar, setGenPillar] = useState<string>("Cost & Pricing");
  const [genTopic, setGenTopic] = useState("");
  const [genTone, setGenTone] = useState<string>("educational");
  const [genLink, setGenLink] = useState("");
  const [genCount, setGenCount] = useState(1);

  // Manual compose
  const [body, setBody] = useState("");
  const [hashtagsInput, setHashtagsInput] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [composeStatus, setComposeStatus] = useState("draft");
  const [composePillar, setComposePillar] = useState<string>("Cost & Pricing");
  const [composeScheduledAt, setComposeScheduledAt] = useState("");
  const [composeProblem, setComposeProblem] = useState("");
  const [asking, setAsking] = useState<{ kind: "ready" | "delete"; post: SocialPost } | null>(null);

  const postsQuery = useQuery<SocialPost[]>({
    queryKey: ["/api/social/posts"],
  });
  const connection = useQuery<{ linkedInConnected: boolean }>({ queryKey: ["/api/social/connection"], retry: false });
  const connected = connection.data?.linkedInConnected;
  // Not connected: the button only marks the post ready, so it says that. Unknown keeps the general wording.
  const publishLabel = connected === false ? "Mark ready to copy" : "Publish";
  const [openPosts, setOpenPosts] = useState<ReadonlySet<number>>(new Set());
  const togglePost = (id: number) => setOpenPosts(now => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
  const posts = postsQuery.data ?? [];
  const postsState = readerState(postsQuery);

  const editingPost = editingId ? posts.find((p) => p.id === editingId) : null;

  const generateMutation = useMutation({
    mutationFn: async () => apiRequest("POST", "/api/social/generate", {
      pillar: genPillar,
      topic: genTopic,
      tone: genTone,
      linkUrl: genLink || undefined,
      count: genCount,
    }),
    onSuccess: () => {
      toast({ title: `${plural(genCount, "draft")} written` });
      queryClient.invalidateQueries({ queryKey: ["/api/social/posts"] });
      setTab("drafts");
      setGenTopic("");
    },
    onError: (err: any) => toast({ title: "The drafts were not written", description: plainError(err, "Nothing was saved. Try again in a few minutes."), variant: "destructive" }),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const tags = splitTags(hashtagsInput);
      const body0 = {
        platform: "linkedin",
        body,
        hashtags: tags.length > 0 ? tags : undefined,
        linkUrl: linkUrl.trim() || undefined,
        pillar: composePillar,
        status: composeStatus,
        ...(composeStatus === "scheduled" ? { scheduledAt: scheduledFor(composeStatus, composeScheduledAt).at } : {}),
      };
      return apiRequest("POST", "/api/social/posts", body0);
    },
    onSuccess: () => {
      toast({ title: "Post saved" });
      setBody(""); setHashtagsInput(""); setLinkUrl(""); setComposeScheduledAt("");
      queryClient.invalidateQueries({ queryKey: ["/api/social/posts"] });
      setTab("drafts");
    },
    onError: (err: any) => toast({ title: "The post was not saved", description: plainError(err), variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: any }) => apiRequest("PATCH", `/api/social/posts/${id}`, updates),
    onSuccess: () => {
      toast({ title: "Post saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/social/posts"] });
    },
    onError: (err: any) => toast({ title: "The post was not saved", description: plainError(err), variant: "destructive" }),
  });

  const publishMutation = useMutation({
    mutationFn: async (id: number) => (await apiRequest("POST", `/api/social/posts/${id}/publish`, {})).json(),
    onSuccess: (result: { awaitingProviderConfirmation?: boolean }) => {
      toast(result.awaitingProviderConfirmation
        ? { title: "Post is ready", description: "LinkedIn is not connected. Copy the post, put it on LinkedIn, then edit it here and set it to Published." }
        : { title: "Published on LinkedIn" });
      setAsking(null);
      queryClient.invalidateQueries({ queryKey: ["/api/social/posts"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/social/posts/${id}`, undefined),
    onSuccess: () => {
      toast({ title: "Post deleted" });
      setAsking(null);
      queryClient.invalidateQueries({ queryKey: ["/api/social/posts"] });
      setEditingId(null);
    },
  });

  const count = (...statuses: string[]) => postsState === "ready" || postsState === "stale" ? posts.filter(p => statuses.includes(p.status)).length : null;
  const acting = asking?.kind === "delete" ? deleteMutation : publishMutation;
  const composeSave = () => {
    const problem = contentProblem(body, splitTags(hashtagsInput), linkUrl.trim()) || scheduledFor(composeStatus, composeScheduledAt).problem || "";
    setComposeProblem(problem);
    if (!problem) createMutation.mutate();
  };

  const copyPost = async (p: SocialPost) => {
    const text = p.body + (p.linkUrl && !p.body.includes(p.linkUrl) ? "\n\n" + p.linkUrl : "") + (p.hashtags && p.hashtags.length ? "\n\n" + p.hashtags.map(h => h.startsWith("#") ? h : "#" + h).join(" ") : "");
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Post copied" });
    } catch {
      toast({ title: "The post was not copied", description: "Your browser blocked it. Select the text and copy it yourself.", variant: "destructive" });
    }
  };

  if (editingPost) {
    return <EditingForm key={editingPost.id} post={editingPost} onBack={() => setEditingId(null)} onSave={(u) => updateMutation.mutateAsync({ id: editingPost.id, updates: u })} saving={updateMutation.isPending} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <PageTitle className="text-2xl font-bold" data-testid="text-social-heading">LinkedIn posts</PageTitle>
        <p className="text-muted-foreground mt-1">Write and plan LinkedIn posts. {connected === false ? "LinkedIn is not connected, so copy a finished post and put it on LinkedIn yourself." : connected ? "LinkedIn is connected." : "If LinkedIn is not connected, copy a finished post and put it on LinkedIn yourself."}</p>
      </div>

      <ContentCounts items={[
        { label: "Drafts and in review", value: count("draft", "needs_review"), testId: "text-soc-drafts" },
        { label: "Scheduled", value: count("scheduled"), testId: "text-soc-scheduled" },
        { label: "Ready or published", value: count("published", "ready_to_publish"), testId: "text-soc-published" },
      ]} />

      <Tabs value={tab} onValueChange={setTab}>
        <PageTabsRow label="LinkedIn view" value={tab} onChange={setTab} tabs={[
          { value: "drafts", label: "Posts", testId: "tab-drafts" },
          { value: "compose", label: "Write", testId: "tab-compose" },
          { value: "ai", label: "Write with AI", testId: "tab-ai" },
        ]} />

        <TabsContent value="drafts" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="text-lg">All posts ({postsState === "ready" || postsState === "stale" ? posts.length : "—"})</CardTitle></CardHeader>
            <CardContent>
              {postsState === "loading" || postsState === "unavailable" ? (
                <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
              ) : posts.length === 0 ? (
                <p className="text-muted-foreground py-4" data-testid="text-no-social">No LinkedIn posts yet. Open Write to start one.</p>
              ) : (
                <div>
                  <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
                  {posts.map(p => (
                    <div key={p.id} className="border-b py-4 last:border-0" data-testid={`row-social-${p.id}`}>
                      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground"><SocialBadge status={p.status} />{[postWhen(p), p.pillar].filter(Boolean).join(" · ")}</div>
                      <button type="button" className="block min-h-11 w-full rounded-md text-left hover:bg-muted/40" aria-expanded={openPosts.has(p.id)} onClick={() => togglePost(p.id)} data-testid={`button-show-post-${p.id}`}>
                        <span className={`text-sm break-words ${openPosts.has(p.id) ? "block whitespace-pre-wrap" : "line-clamp-2"}`} data-testid={`text-body-${p.id}`}>{p.body}</span>
                        <span className="text-sm font-medium text-primary underline underline-offset-4">{openPosts.has(p.id) ? "Show less" : "Show all"}</span>
                      </button>
                      {openPosts.has(p.id) && p.hashtags && p.hashtags.length > 0 && (
                        <p className="mt-2 break-words text-sm text-muted-foreground">{p.hashtags.map(h => h.startsWith("#") ? h : "#" + h).join(" ")}</p>
                      )}
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button variant="outline" className="min-h-11" aria-label={`Copy post ${p.id}`} onClick={() => copyPost(p)} data-testid={`button-copy-${p.id}`}>Copy</Button>
                        <Button variant="outline" className="min-h-11" aria-label={`Edit post ${p.id}`} onClick={() => setEditingId(p.id)} data-testid={`button-edit-soc-${p.id}`}>Edit</Button>
                        {p.status !== "published" && p.status !== "ready_to_publish" && <Button variant="outline" className="min-h-11" aria-label={connected === false ? `Mark post ${p.id} ready to copy` : `Publish post ${p.id}`} onClick={() => { publishMutation.reset(); setAsking({ kind: "ready", post: p }); }} data-testid={`button-pub-${p.id}`}>{publishLabel}</Button>}
                        <Button variant="ghost" className="min-h-11 text-destructive" aria-label={`Delete post ${p.id}`} onClick={() => { deleteMutation.reset(); setAsking({ kind: "delete", post: p }); }} data-testid={`button-del-${p.id}`}>Delete</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="compose" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="text-lg">Write a LinkedIn post</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="compose-pillar">Subject area</Label>
                  <Select value={composePillar} onValueChange={setComposePillar}>
                    <SelectTrigger id="compose-pillar" className="min-h-11" data-testid="select-compose-pillar"><SelectValue /></SelectTrigger>
                    <SelectContent>{PILLARS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="compose-status">Status</Label>
                  <Select value={composeStatus} onValueChange={setComposeStatus}>
                    <SelectTrigger id="compose-status" className="min-h-11" data-testid="select-compose-status"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="needs_review">Needs review</SelectItem>
                      <SelectItem value="scheduled">Scheduled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="compose-body">Post ({body.length.toLocaleString("en-US")} of 3,000 characters)</Label>
                <Textarea
                  rows={8}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="Start with a strong first line, then two to four short paragraphs."
                  id="compose-body" data-testid="input-body"
                />
              </div>
              <div>
                <Label htmlFor="compose-tags">Hashtags (optional)</Label>
                <Input value={hashtagsInput} onChange={(e) => setHashtagsInput(e.target.value)} placeholder="payments, smallbusiness" id="compose-tags" className="min-h-11" data-testid="input-hashtags" />
              </div>
              <div>
                <Label htmlFor="compose-link">Link (optional)</Label>
                <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} placeholder="https://libertybancard.com/blog/..." id="compose-link" className="min-h-11" data-testid="input-link" />
              </div>
              {composeStatus === "scheduled" && (
                <div>
                  <Label htmlFor="compose-schedule">Publish at (Eastern time)</Label>
                  <Input type="datetime-local" value={composeScheduledAt} onChange={(e) => setComposeScheduledAt(e.target.value)} id="compose-schedule" className="min-h-11" data-testid="input-compose-schedule" />
                </div>
              )}
              {composeProblem && <p role="alert" className="text-sm text-destructive">{composeProblem}</p>}
              <Button disabled={!body.trim() || createMutation.isPending} onClick={composeSave} className="min-h-11" data-testid="button-create-post">{createMutation.isPending ? "Saving…" : "Save post"}</Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="text-lg">Write drafts with AI</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="gen-pillar">Subject area</Label>
                  <Select value={genPillar} onValueChange={setGenPillar}>
                    <SelectTrigger id="gen-pillar" className="min-h-11" data-testid="select-gen-pillar"><SelectValue /></SelectTrigger>
                    <SelectContent>{PILLARS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="gen-tone">Tone</Label>
                  <Select value={genTone} onValueChange={setGenTone}>
                    <SelectTrigger id="gen-tone" className="min-h-11" data-testid="select-gen-tone"><SelectValue /></SelectTrigger>
                    <SelectContent>{TONES.map(t => <SelectItem key={t} value={t}>{TONE[t] ?? t}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>
              <div>
                <Label htmlFor="gen-topic">Topic</Label>
                <Input value={genTopic} onChange={(e) => setGenTopic(e.target.value)} placeholder="Why the effective rate matters" id="gen-topic" className="min-h-11" data-testid="input-gen-topic" />
              </div>
              <div>
                <Label htmlFor="gen-link">Link (optional)</Label>
                <Input value={genLink} onChange={(e) => setGenLink(e.target.value)} placeholder="https://libertybancard.com/blog/..." id="gen-link" className="min-h-11" data-testid="input-gen-link" />
              </div>
              <div>
                <Label htmlFor="gen-count">How many drafts, 1 to 5</Label>
                <Input type="number" min={1} max={5} value={genCount} onChange={(e) => setGenCount(Math.min(5, Math.max(1, Number(e.target.value) || 1)))} id="gen-count" className="min-h-11" data-testid="input-gen-count" />
              </div>
              <Button
                disabled={genTopic.trim().length < 3 || generateMutation.isPending}
                onClick={() => generateMutation.mutate()}
                className="min-h-11 w-full gap-2 sm:w-auto"
                data-testid="button-generate-social"
              >
                {generateMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Writing…</> : `Write ${plural(genCount, "draft")}`}
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
      <ConfirmDialog
        open={!!asking}
        title={asking?.kind === "delete" ? "Delete this post?" : connected === false ? "Mark this post ready to copy?" : "Publish this post?"}
        description={asking?.kind === "delete" ? "It is removed from the CRM for good. A copy already on LinkedIn stays there." : connected === false ? "Nothing is posted. It is marked ready, so you can copy it to LinkedIn yourself." : connected ? "It goes out on LinkedIn right away." : "If LinkedIn is connected it goes out right away. If not, it is marked ready for you to copy to LinkedIn."}
        confirmLabel={asking?.kind === "delete" ? "Delete post" : connected === false ? "Mark ready to copy" : "Publish post"}
        destructive={asking?.kind === "delete"}
        busy={acting.isPending}
        problem={acting.isError ? plainError(acting.error, asking?.kind === "ready" ? "The post was not published. If sending is paused for the whole CRM, it has to be turned back on first." : undefined) : undefined}
        onConfirm={() => { if (!asking) return; if (asking.kind === "delete") deleteMutation.mutate(asking.post.id); else publishMutation.mutate(asking.post.id); }}
        onClose={() => setAsking(null)}
        testId="dialog-social-post"
      />
    </div>
  );
}

function SocialBadge({ status }: { status: string }) {
  const map: Record<string, { variant: any; label: string }> = {
    draft: { variant: "outline", label: "Draft" },
    needs_review: { variant: "secondary", label: "Needs review" },
    scheduled: { variant: "secondary", label: "Scheduled" },
    ready_to_publish: { variant: "secondary", label: "Ready" },
    published: { variant: "default", label: "Published" },
    archived: { variant: "outline", label: "Archived" },
  };
  const m = map[status] || { variant: "outline", label: status };
  return <Badge variant={m.variant} className="text-xs">{m.label}</Badge>;
}

function EditingForm({ post, onBack, onSave, saving }: { post: SocialPost; onBack: () => void; onSave: (u: any) => Promise<unknown>; saving: boolean }) {
  const [body, setBody] = useState(post.body);
  const [hashtags, setHashtags] = useState((post.hashtags || []).join(", "));
  const [linkUrl, setLinkUrl] = useState(post.linkUrl || "");
  const [scheduledAt, setScheduledAt] = useState(post.scheduledAt ? instantToBusinessInput(post.scheduledAt) : "");
  const [status, setStatus] = useState(post.status);
  const [problem, setProblem] = useState("");
  const now = JSON.stringify([body, hashtags, linkUrl, scheduledAt, status]);
  const [saved, setSaved] = useState(now);
  const save = async () => {
    const when = scheduledFor(status, scheduledAt), tags = splitTags(hashtags);
    const wrong = contentProblem(body, tags, linkUrl.trim()) || when.problem || "";
    setProblem(wrong);
    if (wrong) return;
    try { await onSave({ body, hashtags: tags, linkUrl: linkUrl.trim() || null, status, scheduledAt: when.at }); setSaved(now); } catch { /* the reason is in the message */ }
  };

  return (
    <div className="space-y-4">
      <BackToPosts dirty={now !== saved} onBack={onBack} testId="button-back-soc" label="Back to posts" />
      <Card>
        <CardContent className="pt-6 space-y-4">
          <div>
            <Label htmlFor="edit-body">Post ({body.length.toLocaleString("en-US")} of 3,000 characters)</Label>
            <Textarea rows={10} value={body} onChange={(e) => setBody(e.target.value)} id="edit-body" data-testid="input-edit-body" />
          </div>
          <div>
            <Label htmlFor="edit-tags">Hashtags</Label>
            <Input value={hashtags} onChange={(e) => setHashtags(e.target.value)} id="edit-tags" className="min-h-11" data-testid="input-edit-tags" />
          </div>
          <div>
            <Label htmlFor="edit-link">Link</Label>
            <Input value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} id="edit-link" className="min-h-11" data-testid="input-edit-link" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="edit-status">Status</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger id="edit-status" className="min-h-11" data-testid="select-edit-status"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="draft">Draft</SelectItem>
                  <SelectItem value="needs_review">Needs review</SelectItem>
                  <SelectItem value="scheduled">Scheduled</SelectItem>
                  {post.status === "ready_to_publish" && <SelectItem value="ready_to_publish">Ready</SelectItem>}
                  <SelectItem value="published">Published</SelectItem>
                  <SelectItem value="archived">Archived</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label htmlFor="edit-schedule">Publish at (Eastern time)</Label>
              <Input type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} id="edit-schedule" className="min-h-11" data-testid="input-edit-schedule" />
            </div>
          </div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <Button disabled={saving || now === saved} onClick={() => void save()} className="min-h-11" data-testid="button-save-soc">{saving ? "Saving…" : "Save post"}</Button>
        </CardContent>
      </Card>
    </div>
  );
}
