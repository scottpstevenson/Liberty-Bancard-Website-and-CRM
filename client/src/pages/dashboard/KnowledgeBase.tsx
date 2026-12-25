import {knowledgeExcerpt} from "@/lib/knowledge-excerpt";
import { CrmPage, CrmPageHeader } from "@/components/crm/CrmPresentation";
import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useAuth } from "@/hooks/use-auth";
import { ReaderStatus } from "@/components/dashboard/ReaderStatus";
import { readerState } from "@/lib/reader-state";
import { ResourcesNav } from "@/components/dashboard/ResourcesNav";
import { useToast } from "@/hooks/use-toast";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { plainError } from "@/lib/report-error";
import { Search, BookOpen, HelpCircle, Plus, ChevronDown, ChevronUp, Loader2 } from "lucide-react";
import type { KnowledgeBaseArticle } from "@shared/schema";
import { KB_CATEGORIES } from "@shared/schema";

const ALL_CATEGORIES = ["All", ...KB_CATEGORIES] as const;

export default function KnowledgeBase() {
  const { user } = useAuth();
  const { toast } = useToast();
  const isAdmin = user?.role === "admin";

  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<KnowledgeBaseArticle | null>(null);
  const [discardOpen, setDiscardOpen] = useState(false);

  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState<string>(KB_CATEGORIES[0]);
  const [formContent, setFormContent] = useState("");
  const [formTags, setFormTags] = useState("");
  const [formPublished, setFormPublished] = useState(true);

  const articlesQuery = useQuery<KnowledgeBaseArticle[]>({
    queryKey: ["/api/knowledge-base"],
  });
  // An unpublished article is hidden from everyone else, so the person who can edit it must still be able to find it.
  const draftsQuery = useQuery<KnowledgeBaseArticle[]>({ queryKey: ["/api/knowledge-base?drafts=1"], enabled: isAdmin });
  const drafts = isAdmin && Array.isArray(draftsQuery.data) ? draftsQuery.data : [];
  const articles = articlesQuery.data && [...drafts, ...articlesQuery.data];
  const articlesState = readerState(articlesQuery);

  const saveMutation = useMutation({
    mutationFn: async (data: { title: string; category: string; content: string; tags: string[]; isPublished: boolean }) => {
      const res = await apiRequest(editing ? "PATCH" : "POST", editing ? `/api/knowledge-base/${editing.id}` : "/api/knowledge-base", data);
      return await res.json();
    },
    onSuccess: (_saved, data) => {
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge-base"] });
      queryClient.invalidateQueries({ queryKey: ["/api/knowledge-base?drafts=1"] });
      setDialogOpen(false);
      toast({ title: "Article saved", description: data.isPublished ? "Everyone on the team can read it." : "It is a draft. Only admins can see it here." });
    },
  });

  function openForm(article: KnowledgeBaseArticle | null) {
    saveMutation.reset();
    setEditing(article);
    setFormTitle(article?.title ?? "");
    setFormCategory(article?.category ?? KB_CATEGORIES[0]);
    setFormContent(article?.content ?? "");
    setFormTags(article?.tags?.join(", ") ?? "");
    setFormPublished(article ? !!article.isPublished : true);
    setDialogOpen(true);
  }

  const changed = formTitle !== (editing?.title ?? "") || formContent !== (editing?.content ?? "") || formTags !== (editing?.tags?.join(", ") ?? "")
    || formCategory !== (editing?.category ?? KB_CATEGORIES[0]) || formPublished !== (editing ? !!editing.isPublished : true);

  function closeForm() {
    if (saveMutation.isPending) return;
    if (changed) setDiscardOpen(true);
    else setDialogOpen(false);
  }

  function handleSubmit() {
    if (!formTitle.trim() || !formContent.trim()) return;
    saveMutation.mutate({
      title: formTitle.trim(),
      category: formCategory,
      content: formContent,
      tags: formTags.split(",").map((t) => t.trim()).filter(Boolean),
      isPublished: formPublished,
    });
  }

  const filtered = (articles || []).filter((a) => {
    if (selectedCategory !== "All" && a.category !== selectedCategory) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        a.title.toLowerCase().includes(q) ||
        a.content.toLowerCase().includes(q) ||
        !!a.tags?.some((tag) => tag.toLowerCase().includes(q))
      );
    }
    return true;
  });

  if (articlesState === "loading") {
    return (
      <div className="flex items-center justify-center py-20" data-testid="loading-knowledge-base">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <CrmPage className="space-y-6" data-testid="page-knowledge-base">
      <ResourcesNav current="/dashboard/knowledge-base" />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <CrmPageHeader title="Knowledge Base" icon={<BookOpen className="w-6 h-6" />} titleTestId="heading-knowledge-base" />
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              aria-label="Search knowledge articles" placeholder="Search articles…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 w-64"
              data-testid="input-search-articles"
            />
          </div>
          {isAdmin && (
            <>
            <Button onClick={() => openForm(null)} data-testid="button-add-article">
              <Plus className="w-4 h-4 mr-2" />
              Add article
            </Button>
            <Dialog open={dialogOpen} onOpenChange={(open) => { if (!open) closeForm(); }}>
              <DialogContent className="max-w-lg">
                <DialogHeader>
                  <DialogTitle>{editing ? "Edit article" : "Add article"}</DialogTitle>
                </DialogHeader>
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="kb-title">Title</Label>
                    <Input
                      id="kb-title"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Article title"
                      data-testid="input-article-title"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="kb-category">Category</Label>
                    <Select value={formCategory} onValueChange={setFormCategory}>
                      <SelectTrigger id="kb-category" data-testid="select-article-category">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {[...new Set<string>([...KB_CATEGORIES, formCategory])].map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="kb-content">Content</Label>
                    <Textarea
                      id="kb-content"
                      value={formContent}
                      onChange={(e) => setFormContent(e.target.value)}
                      placeholder="What people need to know"
                      rows={6}
                      data-testid="input-article-content"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="kb-tags">Tags, separated by commas</Label>
                    <Input
                      id="kb-tags"
                      value={formTags}
                      onChange={(e) => setFormTags(e.target.value)}
                      placeholder="e.g. terminal, setup, PCI"
                      data-testid="input-article-tags"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="kb-published"
                      checked={formPublished}
                      onCheckedChange={(checked) => setFormPublished(!!checked)}
                      data-testid="checkbox-article-published"
                    />
                    <Label htmlFor="kb-published" className="flex min-h-11 items-center">Show it to the whole team</Label>
                  </div>
                  {saveMutation.isError && <p role="alert" className="text-sm text-destructive">{plainError(saveMutation.error, "The article was not saved. Your text is still here. Try again.")}</p>}
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={closeForm}>Cancel</Button>
                  <Button
                    onClick={handleSubmit}
                    disabled={saveMutation.isPending || !formTitle.trim() || !formContent.trim()}
                    data-testid="button-submit-article"
                  >
                    {saveMutation.isPending ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-2" />
                    ) : null}
                    Save article
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <ConfirmDialog
              open={discardOpen}
              title="Discard your changes?"
              description="What you typed in this article has not been saved."
              confirmLabel="Discard changes"
              cancelLabel="Keep editing"
              destructive
              onConfirm={() => { setDiscardOpen(false); setDialogOpen(false); }}
              onClose={() => setDiscardOpen(false)}
              testId="dialog-discard-article"
            />
            </>
          )}
        </div>
      </div>

      <ReaderStatus state={articlesState === "stale" ? "stale" : "ready"} subject="Knowledge base articles" onRetry={() => void articlesQuery.refetch()} />
      <label className="flex items-center gap-3 text-sm font-medium sm:hidden">Category
        <select className="min-w-0 flex-1 rounded-lg border bg-card px-3" value={selectedCategory}
          onChange={e=>setSelectedCategory(e.target.value)}>
          {ALL_CATEGORIES.map(cat=><option key={cat}>{cat}</option>)}
        </select>
      </label>
      <div className="hidden sm:flex flex-wrap gap-2" data-testid="category-filters">
        {ALL_CATEGORIES.map((cat) => (
          <Button
            key={cat}
            aria-pressed={selectedCategory===cat}
            variant={selectedCategory === cat ? "default" : "outline"}
            size="sm"
            onClick={() => setSelectedCategory(cat)}
            data-testid={`button-category-${cat.toLowerCase().replace(/\s+/g, "-").replace(/&/g, "and")}`}
          >
            {cat}
          </Button>
        ))}
      </div>

      {isAdmin && draftsQuery.isError && <p role="status" className="text-sm text-muted-foreground">Drafts could not be loaded, so only published articles are shown.</p>}

      {articlesState === "unavailable" ? (
        <ReaderStatus state="unavailable" subject="Knowledge base articles" onRetry={() => void articlesQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <Card data-testid="empty-state">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <HelpCircle className="w-12 h-12 text-muted-foreground mb-4" />
            <h3 className="text-lg font-medium mb-2" data-testid="text-no-articles">{search.trim() || selectedCategory !== "All" ? "No articles match" : "No articles yet"}</h3>
            <p className="text-sm text-muted-foreground">
              {search.trim() || selectedCategory !== "All"
                ? "Try another word or category."
                : isAdmin ? "Add the first article with the button above." : "Nothing has been published yet."}
            </p>
            {(search.trim() || selectedCategory !== "All") && <Button variant="outline" className="mt-4" onClick={() => { setSearch(""); setSelectedCategory("All"); }} data-testid="button-clear-article-filters">Show all articles</Button>}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-testid="articles-grid">
          {filtered.map((article) => {
            const isExpanded = expandedId === article.id;
            return (
              <Card
                key={article.id}
                className="hover-elevate transition-colors"
                data-testid={`card-article-${article.id}`}
              >
                <CardHeader className="flex flex-row items-start justify-between gap-2 pb-2">
                  <div className="space-y-1 min-w-0">
                    <Badge variant="secondary" className="text-xs" data-testid={`badge-category-${article.id}`}>
                      {article.category}
                    </Badge>
                    {!article.isPublished && <Badge variant="outline" className="ml-2 text-xs">Draft</Badge>}
                    <CardTitle className="text-base" data-testid={`text-title-${article.id}`}>
                      <button type="button" id={`knowledge-title-${article.id}`} aria-expanded={isExpanded} aria-controls={`knowledge-content-${article.id}`} className="min-h-11 w-full break-words text-left rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2" onClick={()=>setExpandedId(isExpanded?null:article.id)} data-testid={`button-read-article-${article.id}`}>{article.title}</button>
                    </CardTitle>
                  </div>
                  {isExpanded ? (
                    <ChevronUp className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0 mt-1" />
                  )}
                </CardHeader>
                <CardContent className="space-y-3">
                  <p
                    id={`knowledge-content-${article.id}`}
                    className={`break-words text-sm text-muted-foreground ${isExpanded ? "whitespace-pre-line" : "line-clamp-3"}`}
                    data-testid={`text-content-${article.id}`}
                  >
                    {isExpanded ? article.content : knowledgeExcerpt(article.content)}
                  </p>

                  {article.tags && article.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1" data-testid={`tags-${article.id}`}>
                      {article.tags.map((tag) => (
                        <Badge key={tag} variant="outline" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  )}

                  {isAdmin && isExpanded && (
                    <Button variant="outline" onClick={() => openForm(article)} data-testid={`button-edit-article-${article.id}`}>Edit article</Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </CrmPage>
  );
}
