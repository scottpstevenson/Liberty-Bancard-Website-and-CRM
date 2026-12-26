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
import { useAuth } from "@/hooks/use-auth";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { BackToPosts, ContentCounts, postWhen } from "@/components/dashboard/ContentPieces";
import { plainError } from "@/lib/report-error";
import { businessInputToInstant, instantToBusinessInput } from "@shared/business-time";
import { ReaderStatus } from "@/components/dashboard/ReaderStatus";
import { readerState } from "@/lib/reader-state";
import { Loader2, X } from "lucide-react";

const PILLARS = ["Cost & Pricing", "Programs", "Industry", "Compliance & Security"] as const;
const CATEGORIES = ["Education", "Cost Savings", "Industry", "Programs", "Getting Started", "Technology", "Compliance", "Security"] as const;

interface Post {
  id: number;
  slug: string;
  title: string;
  excerpt: string;
  category: string;
  author: string;
  authorId?: number | null;
  readTime: string;
  status: string;
  pillar?: string | null;
  cluster?: string | null;
  seoTitle?: string | null;
  metaDescription: string;
  keywords: string;
  content: any[];
  faqs?: any[] | null;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  createdAt: string;
  reviewerNotes?: string | null;
}

interface Author {
  id: number;
  slug: string;
  name: string;
  title: string;
}

const MOVED: Record<string, string> = { draft: "Post moved to Drafts", needs_review: "Post sent for review", scheduled: "Post scheduled", published: "Post published", archived: "Post archived" };

export default function ContentEditor() {
  const { toast } = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState("queue");
  const [editingId, setEditingId] = useState<number | null>(null);

  // AI draft form state
  const [pillar, setPillar] = useState<string>("Cost & Pricing");
  const [cluster, setCluster] = useState("");
  const [topic, setTopic] = useState("");
  const [keywordInput, setKeywordInput] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [category, setCategory] = useState("Education");
  const [audience, setAudience] = useState("");

  const postsQuery = useQuery<Post[]>({
    queryKey: ["/api/content/posts"],
  });
  const posts = postsQuery.data ?? [];
  const postsState = readerState(postsQuery);
  const authorsQuery = useQuery<Author[]>({
    queryKey: ["/api/authors"],
  });
  const authors = authorsQuery.data ?? [];

  const editingPost = editingId ? posts.find((p) => p.id === editingId) || null : null;

  const draftMutation = useMutation({
    mutationFn: async () => {
      const body = {
        pillar,
        cluster: cluster || undefined,
        topic,
        keywords,
        category,
        audience: audience || undefined,
      };
      return await apiRequest("POST", "/api/content/draft", body);
    },
    onSuccess: () => {
      toast({ title: "Draft written", description: "It is in the list as Needs review." });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
      setTab("queue");
      setTopic("");
      setKeywords([]);
    },
    onError: (err: any) => toast({ title: "The draft was not written", description: plainError(err, "Nothing was saved. Try again in a few minutes."), variant: "destructive" }),
  });

  const transitionMutation = useMutation({
    mutationFn: async ({ id, status, scheduledAt }: { id: number; status: string; scheduledAt?: string }) => {
      return await apiRequest("POST", `/api/content/posts/${id}/transition`, { status, scheduledAt });
    },
    onSuccess: (_d, vars) => {
      toast({ title: MOVED[vars.status] ?? "Post updated" });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
    },
    onError: (err: any) => toast({ title: "The post was not changed", description: plainError(err), variant: "destructive" }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, updates }: { id: number; updates: Partial<Post> }) => {
      return await apiRequest("PATCH", `/api/content/posts/${id}`, updates);
    },
    onSuccess: () => {
      toast({ title: "Changes saved" });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
    },
    onError: (err: any) => toast({ title: "Changes were not saved", description: plainError(err), variant: "destructive" }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => apiRequest("DELETE", `/api/blog/generated/${id}`, undefined),
    onSuccess: () => {
      toast({ title: "Post deleted" });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
      setEditingId(null);
    },
    onError: (err: any) => toast({ title: "The post was not deleted", description: plainError(err), variant: "destructive" }),
  });

  const count = (status: string) => postsState === "ready" || postsState === "stale" ? posts.filter((p) => p.status === status).length : null;

  const addKeyword = () => {
    const k = keywordInput.trim();
    if (k && !keywords.includes(k)) setKeywords([...keywords, k]);
    setKeywordInput("");
  };

  if (editingPost) {
    return (
      <ContentEditorForm
        key={editingPost.id}
        post={editingPost}
        authors={authors}
        onBack={() => setEditingId(null)}
        onSave={(updates) => updateMutation.mutateAsync({ id: editingPost.id, updates })}
        onTransition={(status, scheduledAt) => transitionMutation.mutateAsync({ id: editingPost.id, status, scheduledAt })}
        onDelete={user?.role === "admin" ? () => deleteMutation.mutateAsync(editingPost.id) : undefined}
        saving={updateMutation.isPending || transitionMutation.isPending || deleteMutation.isPending}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground" data-testid="text-content-heading">Blog posts</h2>
        <p className="text-muted-foreground mt-1">Write, review, schedule and publish posts for the website.</p>
      </div>

      <ContentCounts items={[
        { label: "Drafts", value: count("draft"), testId: "text-count-drafts" },
        { label: "Needs review", value: count("needs_review"), testId: "text-count-review" },
        { label: "Scheduled", value: count("scheduled"), testId: "text-count-scheduled" },
        { label: "Published", value: count("published"), testId: "text-count-published" },
      ]} />

      <Tabs value={tab} onValueChange={setTab}>
        <PageTabsRow label="Content view" value={tab} onChange={setTab} tabs={[
          { value: "queue", label: "Posts", testId: "tab-queue" },
          { value: "ai", label: "Write with AI", testId: "tab-ai-draft" },
        ]} />

        <TabsContent value="queue" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="text-lg">All posts ({postsState === "ready" || postsState === "stale" ? posts.length : "—"})</CardTitle></CardHeader>
            <CardContent>
              {postsState === "loading" || postsState === "unavailable" ? (
                <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
              ) : posts.length === 0 ? (
                <p className="text-muted-foreground py-4" data-testid="text-no-posts">No posts yet. Open Write with AI to start one.</p>
              ) : (
                <div>
                  <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
                  {posts.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-3 last:border-0" data-testid={`row-content-${p.id}`}>
                      <div className="min-w-0 flex-1 basis-56">
                        <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><span className="min-w-0 break-words">{p.title}</span><StatusBadge status={p.status} /></div>
                        <p className="mt-0.5 text-xs text-muted-foreground">{[postWhen(p), p.pillar, p.author, p.readTime].filter(Boolean).join(" · ")}</p>
                      </div>
                      <div className="flex shrink-0 gap-2">
                        {p.status === "published" && <Button variant="ghost" className="min-h-11" aria-label={`View ${p.title}`} onClick={() => window.open(`/blog/${p.slug}`, "_blank")} data-testid={`button-view-${p.id}`}>View</Button>}
                        <Button variant="outline" className="min-h-11" aria-label={`Edit ${p.title}`} onClick={() => setEditingId(p.id)} data-testid={`button-edit-${p.id}`}>Edit</Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="ai" className="mt-4">
          <Card>
            <CardHeader><CardTitle className="text-lg">Write a draft with AI</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="draft-pillar">Subject area</Label>
                  <Select value={pillar} onValueChange={setPillar}>
                    <SelectTrigger id="draft-pillar" className="min-h-11" data-testid="select-pillar"><SelectValue /></SelectTrigger>
                    <SelectContent>{PILLARS.map(p => <SelectItem key={p} value={p}>{p}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <div>
                  <Label htmlFor="draft-category">Category</Label>
                  <Select value={category} onValueChange={setCategory}>
                    <SelectTrigger id="draft-category" className="min-h-11" data-testid="select-cat"><SelectValue /></SelectTrigger>
                    <SelectContent>{CATEGORIES.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
              </div>

              <div>
                <Label htmlFor="draft-cluster">Topic group (optional)</Label>
                <Input value={cluster} onChange={(e) => setCluster(e.target.value)} placeholder="Effective rate" id="draft-cluster" className="min-h-11" data-testid="input-cluster" />
              </div>

              <div>
                <Label htmlFor="draft-topic">Topic or working title</Label>
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="How to read your processing statement" id="draft-topic" className="min-h-11" data-testid="input-topic" />
              </div>

              <div>
                <Label htmlFor="draft-keyword">Keywords</Label>
                <div className="flex gap-2">
                  <Input
                    value={keywordInput}
                    onChange={(e) => setKeywordInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addKeyword(); } }}
                    placeholder="Add a keyword and press Enter"
                    id="draft-keyword" className="min-h-11" data-testid="input-keyword"
                  />
                  <Button variant="outline" className="min-h-11" onClick={addKeyword} data-testid="button-add-keyword">Add</Button>
                </div>
                {keywords.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {keywords.map((k) => (
                      <Badge key={k} variant="secondary" className="max-w-full py-0 pr-0" data-testid={`badge-kw-${k}`}>
                        <span className="min-w-0 break-words">{k}</span>
                        <button type="button" aria-label={`Remove ${k}`} onClick={() => setKeywords(keywords.filter((x) => x !== k))} className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center"><X className="h-4 w-4" aria-hidden="true" /></button>
                      </Badge>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <Label htmlFor="draft-audience">Audience (optional)</Label>
                <Input value={audience} onChange={(e) => setAudience(e.target.value)} placeholder="Restaurant owners" id="draft-audience" className="min-h-11" data-testid="input-audience" />
              </div>

              <Button
                className="min-h-11 w-full gap-2 sm:w-auto"
                disabled={!topic || keywords.length === 0 || draftMutation.isPending}
                onClick={() => draftMutation.mutate()}
                data-testid="button-draft"
              >
                {draftMutation.isPending ? <><Loader2 className="w-4 h-4 animate-spin" /> Writing…</> : "Write draft"}
              </Button>
              <p className="text-xs text-muted-foreground">Needs a topic and at least one keyword. The draft is saved as Needs review; nothing is published.</p>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { variant: any; label: string }> = {
    draft: { variant: "outline", label: "Draft" },
    needs_review: { variant: "secondary", label: "Needs review" },
    scheduled: { variant: "secondary", label: "Scheduled" },
    published: { variant: "default", label: "Published" },
    archived: { variant: "outline", label: "Archived" },
  };
  const m = map[status] || { variant: "outline", label: status };
  return <Badge variant={m.variant} className="text-xs">{m.label}</Badge>;
}

type Section = { type: string; text?: string; items?: string[]; [key: string]: unknown };
const SECTION: Record<string, string> = { paragraph: "Paragraph", heading: "Heading", list: "List, one item per line", cta: "Call to action", quote: "Quote" };

function ContentEditorForm({
  post, authors, onBack, onSave, onTransition, onDelete, saving,
}: {
  post: Post;
  authors: Author[];
  onBack: () => void;
  onSave: (updates: Partial<Post>) => Promise<unknown>;
  onTransition: (status: string, scheduledAt?: string) => Promise<unknown>;
  /** Only an admin may delete a post. */
  onDelete?: () => Promise<unknown>;
  saving: boolean;
}) {
  const start = {
    title: post.title, excerpt: post.excerpt, seoTitle: post.seoTitle || post.title, metaDescription: post.metaDescription, keywords: post.keywords,
    authorId: post.authorId ? String(post.authorId) : "", reviewerNotes: post.reviewerNotes || "",
  };
  const [form, setForm] = useState(start);
  const [saved, setSaved] = useState(JSON.stringify([start, post.content]));
  const [sections, setSections] = useState<Section[]>(Array.isArray(post.content) ? post.content : []);
  const [scheduleAt, setScheduleAt] = useState(post.status === "scheduled" && post.scheduledAt ? instantToBusinessInput(post.scheduledAt) : "");
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState<"publish" | "delete" | null>(null);
  const field = (key: keyof typeof start) => ({ id: `post-${key}`, value: form[key], onChange: (e: { target: { value: string } }) => setForm(v => ({ ...v, [key]: e.target.value })) });
  const dirty = JSON.stringify([form, sections]) !== saved;

  const save = async () => {
    if (!form.title.trim()) { setProblem("Enter a title."); return false; }
    const author = authors.find((a) => String(a.id) === form.authorId);
    try {
      await onSave({
        ...form,
        content: sections.map(s => Array.isArray(s.items) ? { ...s, items: s.items.map(x => x.trim()).filter(Boolean) } : s),
        authorId: form.authorId ? Number(form.authorId) : null,
        author: author?.name || post.author,
      });
      setSaved(JSON.stringify([form, sections]));
      setProblem("");
      return true;
    } catch { return false; }
  };
  /** Moving a post keeps what was typed: unsaved changes are saved first, and nothing moves if that fails. */
  const move = async (status: string, at?: string) => {
    if (dirty && !(await save())) return;
    try { await onTransition(status, at); setAsking(null); } catch { /* the reason is in the message */ }
  };
  const schedule = () => {
    const at = businessInputToInstant(scheduleAt);
    if (!at || at <= new Date()) { setProblem("Choose a publish date and time in the future."); return; }
    setProblem("");
    void move("scheduled", at.toISOString());
  };

  return (
    <div className="space-y-4">
      <BackToPosts dirty={dirty} onBack={onBack} testId="button-back" label="Back to posts" />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="break-words text-2xl font-bold" data-testid="text-edit-title">{post.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><StatusBadge status={post.status} />{[postWhen(post), post.pillar].filter(Boolean).join(" · ")}</div>
        </div>
        {post.status === "published" && <Button variant="outline" className="min-h-11" onClick={() => window.open(`/blog/${post.slug}`, "_blank")}>View on the website</Button>}
      </div>

      <Card>
        <CardContent className="space-y-4 pt-6">
          <div><Label htmlFor="post-title">Title</Label><Input {...field("title")} className="min-h-11" data-testid="input-title" /></div>
          <div><Label htmlFor="post-excerpt">Summary shown in the blog list</Label><Textarea rows={2} {...field("excerpt")} data-testid="input-excerpt" /></div>
          <fieldset className="space-y-3"><legend className="text-sm font-medium">Post text</legend>
            {sections.length === 0 && <p className="text-sm text-muted-foreground">This post has no text yet. Add a paragraph to start.</p>}
            {sections.map((s, i) => {
              const list = Array.isArray(s.items);
              return <div key={i} className="space-y-1"><div className="flex items-end justify-between gap-2"><Label htmlFor={`post-section-${i}`} className="text-xs text-muted-foreground">{SECTION[s.type] ?? "Section"}</Label>
                <Button type="button" variant="ghost" className="min-h-11 text-muted-foreground" aria-label={`Remove section ${i + 1}, ${(SECTION[s.type] ?? "section").toLowerCase()}`} onClick={() => setSections(v => v.filter((_, n) => n !== i))}>Remove</Button></div>
                <Textarea id={`post-section-${i}`} rows={list ? Math.max(3, s.items!.length) : s.type === "heading" ? 1 : 4} className={s.type === "heading" ? "min-h-11 font-semibold" : ""} value={list ? s.items!.join("\n") : s.text ?? ""}
                  onChange={e => { const value = e.target.value; setSections(v => v.map((x, n) => n !== i ? x : list ? { ...x, items: value.split("\n") } : { ...x, text: value })); }} data-testid={`input-section-${i}`} /></div>;
            })}
            <div className="flex flex-wrap gap-2">{([["paragraph", "Add paragraph"], ["heading", "Add heading"], ["list", "Add list"]] as const).map(([type, label]) => <Button key={type} type="button" variant="outline" className="min-h-11" data-testid={`button-add-${type}`} onClick={() => setSections(v => [...v, type === "list" ? { type, items: [""] } : type === "heading" ? { type, level: 2, text: "" } : { type, text: "" }])}>{label}</Button>)}</div>
          </fieldset>
          <details className="rounded-md border"><summary className="flex min-h-11 cursor-pointer items-center px-3 text-sm font-medium">How it shows in Google</summary><div className="space-y-4 px-3 pb-3">
            <div><Label htmlFor="post-seoTitle">Search title</Label><Input {...field("seoTitle")} className="min-h-11" data-testid="input-seo-title" /><p className="mt-1 text-xs text-muted-foreground">{form.seoTitle.length} characters. Google shows about 60.</p></div>
            <div><Label htmlFor="post-metaDescription">Search description</Label><Textarea rows={2} {...field("metaDescription")} data-testid="input-meta" /><p className="mt-1 text-xs text-muted-foreground">{form.metaDescription.length} characters. Google shows about 160.</p></div>
            <div><Label htmlFor="post-keywords">Keywords, separated by commas</Label><Input {...field("keywords")} className="min-h-11" data-testid="input-keywords" /></div>
          </div></details>
          <div>
            <Label htmlFor="post-author">Author</Label>
            <Select value={form.authorId} onValueChange={v => setForm(f => ({ ...f, authorId: v }))}>
              <SelectTrigger id="post-author" className="min-h-11" data-testid="select-author"><SelectValue placeholder={post.author} /></SelectTrigger>
              <SelectContent>
                {authors.map((a) => (<SelectItem key={a.id} value={String(a.id)}>{a.name}, {a.title}</SelectItem>))}
              </SelectContent>
            </Select>
          </div>
          <div><Label htmlFor="post-reviewerNotes">Notes for the reviewer</Label><Textarea rows={3} {...field("reviewerNotes")} data-testid="input-notes" /><p className="mt-1 text-xs text-muted-foreground">Only staff see these.</p></div>
          {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
          <Button onClick={() => void save()} disabled={saving || !dirty} className="min-h-11" data-testid="button-save">{saving ? "Saving…" : "Save changes"}</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-lg">Publish</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0 flex-1 basis-56 sm:max-w-xs"><Label htmlFor="post-schedule">Publish at (Eastern time)</Label><Input id="post-schedule" type="datetime-local" className="min-h-11" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} data-testid="input-schedule" /></div>
            <Button onClick={schedule} disabled={saving} variant="outline" className="min-h-11" data-testid="button-schedule">Schedule post</Button>
          </div>
          <div className="flex flex-wrap gap-2">
            {post.status !== "published" && <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => setAsking("publish")} data-testid="button-publish">Publish now</Button>}
            {post.status !== "needs_review" && <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => void move("needs_review")} data-testid="button-state-review">Send for review</Button>}
            {post.status !== "draft" && <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => void move("draft")} data-testid="button-state-draft">Move to drafts</Button>}
            {post.status !== "archived" && <Button variant="outline" className="min-h-11" disabled={saving} onClick={() => void move("archived")} data-testid="button-state-archive">Archive</Button>}
            {onDelete && <Button variant="outline" className="min-h-11 text-destructive" disabled={saving} onClick={() => setAsking("delete")} data-testid="button-delete">Delete</Button>}
          </div>
          {post.status === "published" && <p className="text-xs text-muted-foreground">Sending for review, moving to drafts or archiving takes the post off the website.</p>}
        </CardContent>
      </Card>
      <ConfirmDialog open={!!asking} title={asking === "delete" ? "Delete this post?" : "Publish this post now?"}
        description={asking === "delete" ? "It is removed for good, also from the website if it was published." : "It goes on the public website right away. Unsaved changes are saved first."}
        confirmLabel={asking === "delete" ? "Delete post" : "Publish post"} destructive={asking === "delete"} busy={saving}
        onConfirm={() => { if (asking === "delete") void onDelete?.().catch(() => undefined); else void move("published"); }} onClose={() => setAsking(null)} testId="dialog-content-post" />
    </div>
  );
}
