import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, X } from "lucide-react";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { ContentCounts, postWhen } from "@/components/dashboard/ContentPieces";
import { Label } from "@/components/ui/label";
import { plainError } from "@/lib/report-error";
import { formatBusinessDate, plural } from "@shared/crm-format";
import { ReaderStatus } from "@/components/dashboard/ReaderStatus";
import { readerState } from "@/lib/reader-state";
import { useQuery, useMutation } from "@tanstack/react-query";
import type { GeneratedBlogPostResponse } from "@/lib/all-blog-data";

const CATEGORIES = [
  "Education",
  "Cost Savings",
  "Industry",
  "Programs",
  "Getting Started",
  "Technology",
  "Compliance",
  "Security",
];

interface ArticleSignupRow {
  articleSlug: string;
  signupCount: number;
  lastSignupAt: string;
}

export default function BlogGenerator() {
  const { toast } = useToast();
  const [keyword, setKeyword] = useState("");
  const [keywords, setKeywords] = useState<string[]>([]);
  const [category, setCategory] = useState("Education");
  const [autoSchedule, setAutoSchedule] = useState(true);
  const [asking, setAsking] = useState<{ kind: "publish" | "delete"; id: number; title: string } | null>(null);

  const signupsQuery = useQuery<ArticleSignupRow[]>({
    queryKey: ["/api/analytics/newsletter-article-signups"],
  });
  const articleSignups = signupsQuery.data ?? [];
  const signupsState = readerState(signupsQuery);

  const postsQuery = useQuery<GeneratedBlogPostResponse[]>({
    queryKey: ["/api/blog/generated"],
  });
  const savedPosts = postsQuery.data ?? [];
  const postsState = readerState(postsQuery);

  const generateMutation = useMutation({
    mutationFn: async () => {
      const res = await apiRequest("POST", "/api/blog/generate", {
        keywords,
        category,
        autoSchedule,
      });
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Blog post written", description: autoSchedule ? "It is scheduled. Read it before it goes out." : "It is saved as a draft." });
      setKeywords([]);
      setKeyword("");
      queryClient.invalidateQueries({ queryKey: ["/api/blog/generated"] });
    },
    onError: (err: Error) => {
      toast({ title: "The post was not written", description: plainError(err, "Nothing was saved. Try again in a few minutes."), variant: "destructive" });
    },
  });

  const publishMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await apiRequest("PATCH", `/api/blog/generated/${id}/publish`, {});
      return res.json();
    },
    onSuccess: () => {
      toast({ title: "Post published" });
      setAsking(null);
      queryClient.invalidateQueries({ queryKey: ["/api/blog/generated"] });
      queryClient.invalidateQueries({ queryKey: ["/api/blog/generated/published"] });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/blog/generated/${id}`, undefined);
    },
    onSuccess: () => {
      toast({ title: "Post deleted" });
      setAsking(null);
      queryClient.invalidateQueries({ queryKey: ["/api/blog/generated"] });
      queryClient.invalidateQueries({ queryKey: ["/api/content/posts"] });
    },
  });

  const addKeyword = () => {
    const trimmed = keyword.trim();
    if (trimmed && !keywords.includes(trimmed)) {
      setKeywords([...keywords, trimmed]);
      setKeyword("");
    }
  };

  const removeKeyword = (k: string) => {
    setKeywords(keywords.filter((kw) => kw !== k));
  };

  const count = (status: string) => postsState === "ready" || postsState === "stale" ? savedPosts.filter((p) => p.status === status).length : null;
  const acting = asking?.kind === "publish" ? publishMutation : deleteMutation;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-foreground" data-testid="text-blog-gen-heading">
          Blog generator
        </h2>
        <p className="text-muted-foreground mt-1" data-testid="text-blog-gen-subtitle">
          AI writes a blog post from your keywords. Scheduled posts go on the website by themselves, so read each one first.
        </p>
      </div>

      <ContentCounts items={[
        { label: "Drafts", value: count("draft"), testId: "text-draft-count" },
        { label: "Scheduled", value: count("scheduled"), testId: "text-scheduled-count" },
        { label: "Published", value: count("published"), testId: "text-published-count" },
      ]} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Write a new post
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div>
              <Label htmlFor="blog-keyword" className="mb-1.5 block">Keywords</Label>
              <div className="flex gap-2">
                <Input
                  id="blog-keyword"
                  className="min-h-11"
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addKeyword();
                    }
                  }}
                  placeholder="Credit card fees for restaurants"
                  data-testid="input-keyword"
                />
                <Button
                  variant="outline"
                  className="min-h-11"
                  disabled={!keyword.trim() || keywords.length >= 10}
                  onClick={addKeyword}
                  data-testid="button-add-keyword"
                >
                  Add
                </Button>
              </div>
              {keywords.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-2">
                  {keywords.map((k) => (
                    <Badge key={k} variant="secondary" className="max-w-full py-0 pr-0">
                      <span className="min-w-0 break-words">{k}</span>
                      <button type="button" className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center" aria-label={`Remove ${k}`} onClick={() => removeKeyword(k)} data-testid={`button-remove-keyword-${k}`}>
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>

            <div>
              <Label htmlFor="blog-category" className="mb-1.5 block">Category</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger id="blog-category" className="min-h-11" data-testid="select-category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>
                      {cat}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label htmlFor="autoSchedule" className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-foreground">
              <input
                type="checkbox"
                id="autoSchedule"
                checked={autoSchedule}
                onChange={(e) => setAutoSchedule(e.target.checked)}
                className="h-5 w-5 shrink-0 rounded"
                data-testid="checkbox-auto-schedule"
              />
              Put it in the next open slot, 2 to 3 posts a week
            </label>

            <Button
              onClick={() => generateMutation.mutate()}
              disabled={generateMutation.isPending || keywords.length === 0}
              className="min-h-11 w-full gap-2 sm:w-auto"
              data-testid="button-generate"
            >
              {generateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Writing…
                </>
              ) : (
                <>
                  Write post
                </>
              )}
            </Button>
            {keywords.length === 0 && <p className="text-xs text-muted-foreground">Add at least one keyword to start.</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              Keyword ideas
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="mb-2 text-sm text-muted-foreground">Choose one, then replace the words in brackets.</p>
            <div>
              {[
                "cheapest credit card processing for [industry]",
                "how to reduce payment processing fees",
                "best POS system for [industry]",
                "[industry] payment processing guide",
                "interchange-plus vs flat-rate pricing",
                "cash discount program compliance",
                "how to avoid hidden processing fees",
                "payment processing for small business [city]",
                "credit card processing fees explained",
                "best merchant services for [industry]",
              ].map((idea, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setKeyword(idea);
                    document.getElementById("blog-keyword")?.focus();
                  }}
                  className="block min-h-11 w-full text-left text-sm text-foreground px-3 py-2 rounded-md hover:bg-muted/50 transition-colors"
                  data-testid={`button-idea-${i}`}
                >
                  {idea}
                </button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            Posts ({postsState === "ready" || postsState === "stale" ? savedPosts.length : "—"})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {postsState === "loading" || postsState === "unavailable" ? (
            <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
          ) : savedPosts.length === 0 ? (
            <p className="text-muted-foreground py-4" data-testid="text-no-posts">
              No posts yet. Add a keyword above and choose Write post.
            </p>
          ) : (
            <div>
              <ReaderStatus state={postsState} subject="Posts" onRetry={() => void postsQuery.refetch()} />
              {savedPosts.map((post) => (
                <div
                  key={post.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b py-3 last:border-0"
                  data-testid={`row-post-${post.id}`}
                >
                  <div className="min-w-0 flex-1 basis-56">
                    <h3 className="text-sm font-medium text-foreground break-words">{post.title}</h3>
                    <p className="mt-0.5 text-xs text-muted-foreground">{[postWhen(post) ?? "Draft", post.category, post.readTime].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    {post.status === "published" && (
                      <Button
                        variant="ghost"
                        className="min-h-11"
                        aria-label={`View ${post.title}`}
                        onClick={() => window.open(`/blog/${post.slug}`, "_blank")}
                        data-testid={`button-view-${post.id}`}
                      >
                        View
                      </Button>
                    )}
                    {post.status !== "published" && (
                      <Button
                        variant="ghost"
                        className="min-h-11"
                        aria-label={`Publish ${post.title}`}
                        onClick={() => { publishMutation.reset(); setAsking({ kind: "publish", id: post.id, title: post.title }); }}
                        data-testid={`button-publish-${post.id}`}
                      >
                        Publish
                      </Button>
                    )}
                    <Button
                      variant="ghost"
                      aria-label={`Delete ${post.title}`}
                      onClick={() => { deleteMutation.reset(); setAsking({ kind: "delete", id: post.id, title: post.title }); }}
                      className="min-h-11 text-destructive hover:text-destructive"
                      data-testid={`button-delete-${post.id}`}
                    >
                      Delete
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            Newsletter signups by article
          </CardTitle>
        </CardHeader>
        <CardContent>
          {signupsState === "loading" || signupsState === "unavailable" ? (
            <ReaderStatus state={signupsState} subject="Newsletter signups" onRetry={() => void signupsQuery.refetch()} />
          ) : articleSignups.length === 0 ? (
            <p className="text-muted-foreground py-4" data-testid="text-no-article-signups">
              No signups yet. People who join the newsletter from a blog post are counted here.
            </p>
          ) : (
            <div className="space-y-2">
              <ReaderStatus state={signupsState} subject="Newsletter signups" onRetry={() => void signupsQuery.refetch()} />
              {articleSignups.map((row) => (
                <div
                  key={row.articleSlug}
                  className="flex items-center justify-between border-b py-3 last:border-0"
                  data-testid={`row-article-signup-${row.articleSlug}`}
                >
                  <div className="flex-1 min-w-0 mr-4">
                    <p className="text-sm font-medium text-foreground truncate">/blog/{row.articleSlug}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Last signup {formatBusinessDate(row.lastSignupAt)}
                    </p>
                  </div>
                  <Badge variant="secondary" className="shrink-0">
                    {plural(row.signupCount, "signup")}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
      <ConfirmDialog
        open={!!asking}
        title={asking?.kind === "publish" ? "Publish this post now?" : "Delete this post?"}
        description={asking?.kind === "publish" ? `“${asking.title}” goes on the public website right away.` : `“${asking?.title}” is removed for good, also from the website if it was published.`}
        confirmLabel={asking?.kind === "publish" ? "Publish post" : "Delete post"}
        destructive={asking?.kind === "delete"}
        busy={acting.isPending}
        problem={acting.isError ? plainError(acting.error, "Nothing was changed. Try again in a moment.") : undefined}
        onConfirm={() => asking && acting.mutate(asking.id)}
        onClose={() => setAsking(null)}
        testId="dialog-blog-post"
      />
    </div>
  );
}
