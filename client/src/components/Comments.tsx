import { useState, useRef, useEffect } from "react";
import { useMutation } from "@tanstack/react-query";
import { formatAge, formatBusinessDateTime, plural } from "@shared/crm-format";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { requestProblem } from "@/lib/request-problem";
import { apiRequest, queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import type { Comment } from "@shared/schema";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MessageSquare,
  Reply,
  Trash2,
  Pin,
  PinOff,
  Send,
  ChevronDown,
  ChevronRight,
  AtSign,
} from "lucide-react";

interface CommentsProps {
  entityType: "contact" | "deal" | "ticket" | "task";
  entityId: number;
}

interface CommentTree extends Comment {
  children: CommentTree[];
}

function buildTree(comments: Comment[]): CommentTree[] {
  const map = new Map<number, CommentTree>();
  const roots: CommentTree[] = [];

  const sorted = [...comments].sort(
    (a, b) => new Date(a.createdAt!).getTime() - new Date(b.createdAt!).getTime()
  );

  sorted.forEach((c) => {
    map.set(c.id, { ...c, children: [] });
  });

  sorted.forEach((c) => {
    const node = map.get(c.id)!;
    if (c.parentId && map.has(c.parentId)) {
      map.get(c.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  const pinned = roots.filter((c) => c.pinned);
  const unpinned = roots.filter((c) => !c.pinned);
  return [...pinned, ...unpinned];
}

function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name
    .split(" ")
    .map((w) => w[0])
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

function MentionInput({
  value,
  onChange,
  placeholder,
  testId,
  label = "Comment",
}: {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  testId: string;
  label?: string;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mentionFilter, setMentionFilter] = useState("");
  const [cursorPos, setCursorPos] = useState(0);

  const staff = useCrmQuery<Array<{ name: string }>>({ queryKey: ["/api/records/staff", "names"], staleTime: 300_000, queryFn: async ({ signal }) => (await apiRequest("GET", "/api/records/staff?q=&reviewers=false", undefined, undefined, signal)).json() });
  const teamMembers = Array.isArray(staff.data) ? [...new Set(staff.data.map((person) => person.name).filter(Boolean))] : [];

  const filtered = teamMembers.filter((m) =>
    m.toLowerCase().includes(mentionFilter.toLowerCase())
  );

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    const pos = e.target.selectionStart || 0;
    onChange(val);
    setCursorPos(pos);

    const textBefore = val.slice(0, pos);
    const atMatch = textBefore.match(/@(\w*)$/);
    if (atMatch) {
      setShowSuggestions(true);
      setMentionFilter(atMatch[1]);
    } else {
      setShowSuggestions(false);
    }
  };

  const insertMention = (member: string) => {
    const textBefore = value.slice(0, cursorPos);
    const atMatch = textBefore.match(/@(\w*)$/);
    if (atMatch) {
      const start = cursorPos - atMatch[0].length;
      const newValue = value.slice(0, start) + `@${member} ` + value.slice(cursorPos);
      onChange(newValue);
    }
    setShowSuggestions(false);
    textareaRef.current?.focus();
  };

  return (
    <div className="relative">
      <Textarea
        ref={textareaRef}
        value={value}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label={label}
        className="resize-none text-base md:text-sm"
        rows={2}
        data-testid={testId}
      />
      {showSuggestions && filtered.length > 0 && (
        <div className="absolute bottom-full left-0 mb-1 bg-popover border rounded-md shadow-md z-50 w-56 max-h-40 overflow-y-auto" data-testid="mention-suggestions">
          {filtered.map((member) => (
            <button
              key={member}
              type="button"
              className="flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted"
              onClick={() => insertMention(member)}
              data-testid={`mention-option-${member.replace(/\s+/g, "-").toLowerCase()}`}
            >
              <AtSign className="w-3 h-3 text-muted-foreground" />
              {member}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CommentNode({
  comment,
  entityType,
  entityId,
  depth,
}: {
  comment: CommentTree;
  entityType: string;
  entityId: number;
  depth: number;
}) {
  const { toast } = useToast();
  const [showReply, setShowReply] = useState(false);
  const [replyContent, setReplyContent] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const qk = ["/api/comments", entityType, entityId];

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/comments", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setReplyContent("");
      setShowReply(false);
    },
    onError: () => {
      toast({ title: "The reply was not added", description: "Your text is still here. Try again.", variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await apiRequest("DELETE", `/api/comments/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setDeleting(false);
      toast({ title: "Comment deleted" });
    },
  });

  const pinMutation = useMutation({
    mutationFn: async ({ id, pinned }: { id: number; pinned: boolean }) => {
      const res = await apiRequest("PUT", `/api/comments/${id}`, { pinned });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
    },
    onError: () => {
      toast({ title: comment.pinned ? "The comment was not unpinned" : "The comment was not pinned", description: "Try again.", variant: "destructive" });
    },
  });

  const handleReply = () => {
    if (!replyContent.trim()) return;
    const mentions = Array.from(replyContent.matchAll(/@([\w\s]+?)(?=\s|$)/g)).map((m) => m[1].trim());
    createMutation.mutate({
      entityType,
      entityId,
      parentId: comment.id,
      content: replyContent.trim(),
      mentions: mentions.length > 0 ? mentions : undefined,
    });
  };

  const renderContent = (content: string) => {
    const parts = content.split(/(@[\w\s]+?)(?=\s|$|@)/g);
    return parts.map((part, i) => {
      if (part.startsWith("@")) {
        return (
          <span key={i} className="text-primary font-medium">
            {part}
          </span>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  return (
    <div
      className={depth > 0 ? "ml-3 border-l pl-3 sm:ml-6" : ""}
      data-testid={`comment-${comment.id}`}
    >
      <div className="flex gap-2 py-2">
        <Avatar className="h-7 w-7 flex-shrink-0">
          <AvatarFallback className="text-xs">
            {getInitials(comment.authorName)}
          </AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium" data-testid={`comment-author-${comment.id}`}>
              {comment.authorName || "Name not recorded"}
            </span>
            <span className="text-xs text-muted-foreground" title={formatBusinessDateTime(comment.createdAt)} data-testid={`comment-time-${comment.id}`}>
              {comment.createdAt ? `${formatAge(comment.createdAt)} ago` : ""}
            </span>
            {comment.pinned && (
              <Badge variant="outline" className="text-xs no-default-hover-elevate no-default-active-elevate" data-testid={`comment-pinned-${comment.id}`}>
                <Pin className="w-2.5 h-2.5 mr-0.5" /> Pinned
              </Badge>
            )}
          </div>
          <div className="mt-0.5 whitespace-pre-wrap break-words text-sm [overflow-wrap:anywhere]" data-testid={`comment-content-${comment.id}`}>
            {renderContent(comment.content)}
          </div>
          <div className="-ml-2 flex flex-wrap items-center gap-x-1">
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 gap-1 px-2 text-xs text-muted-foreground md:min-h-8"
              onClick={() => setShowReply(!showReply)}
              data-testid={`button-reply-${comment.id}`}
            >
              <Reply className="w-3 h-3" /> Reply
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 gap-1 px-2 text-xs text-muted-foreground md:min-h-8"
              onClick={() => pinMutation.mutate({ id: comment.id, pinned: !comment.pinned })}
              data-testid={`button-pin-${comment.id}`}
            >
              {comment.pinned ? <PinOff className="w-3 h-3" /> : <Pin className="w-3 h-3" />}
              {comment.pinned ? "Unpin" : "Pin"}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 gap-1 px-2 text-xs text-muted-foreground md:min-h-8"
              onClick={() => { deleteMutation.reset(); setDeleting(true); }}
              data-testid={`button-delete-comment-${comment.id}`}
            >
              <Trash2 className="w-3 h-3" /> Delete
            </Button>
            {comment.children.length > 0 && (
              <Button
                size="sm"
                variant="ghost"
                className="min-h-11 gap-1 px-2 text-xs text-muted-foreground md:min-h-8"
                onClick={() => setCollapsed(!collapsed)}
                data-testid={`button-toggle-replies-${comment.id}`}
              >
                {collapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                {plural(comment.children.length, "reply", "replies")}
              </Button>
            )}
          </div>
          <ConfirmDialog open={deleting} title="Delete this comment?" description={comment.children.length ? "It cannot be brought back. Its replies stay." : "It cannot be brought back."} confirmLabel="Delete" destructive busy={deleteMutation.isPending}
            problem={deleteMutation.isError ? requestProblem(deleteMutation.error, "The comment was not deleted. Try again.") : undefined} onConfirm={() => deleteMutation.mutate(comment.id)} onClose={() => setDeleting(false)} testId="dialog-delete-comment" />
          {showReply && (
            <div className="mt-2 flex gap-2 [&>:first-child]:flex-1" data-testid={`reply-form-${comment.id}`}>
              <MentionInput
                value={replyContent}
                onChange={setReplyContent}
                placeholder="Write a reply"
                testId={`input-reply-${comment.id}`}
                label="Reply to comment"
              />
              <Button
                size="icon"
                className="size-11 shrink-0"
                onClick={handleReply}
                disabled={createMutation.isPending || !replyContent.trim()}
                aria-label="Add reply"
                data-testid={`button-submit-reply-${comment.id}`}
              >
                <Send className="w-4 h-4" />
              </Button>
            </div>
          )}
        </div>
      </div>
      {!collapsed &&
        comment.children.map((child) => (
          <CommentNode
            key={child.id}
            comment={child}
            entityType={entityType}
            entityId={entityId}
            depth={depth + 1}
          />
        ))}
    </div>
  );
}

export default function Comments({ entityType, entityId }: CommentsProps) {
  const { toast } = useToast();
  const [newContent, setNewContent] = useState("");
  const qk = ["/api/comments", entityType, entityId];

  const { data: comments, isLoading, isError, refetch } = useCrmQuery<Comment[]>({
    queryKey: qk,
    queryFn: async ({ signal }) => {
      const rows = await (await apiRequest("GET", `/api/comments?entityType=${entityType}&entityId=${entityId}`, undefined, undefined, signal)).json();
      if (!Array.isArray(rows)) throw new Error("Comments could not be read.");
      return rows;
    },
    enabled: !!entityId,
  });

  const createMutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const res = await apiRequest("POST", "/api/comments", data);
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk });
      setNewContent("");
    },
    onError: () => {
      toast({ title: "The comment was not added", description: "Your text is still here. Try again.", variant: "destructive" });
    },
  });

  const handleSubmit = () => {
    if (!newContent.trim()) return;
    const mentions = Array.from(newContent.matchAll(/@([\w\s]+?)(?=\s|$)/g)).map((m) => m[1].trim());
    createMutation.mutate({
      entityType,
      entityId,
      content: newContent.trim(),
      mentions: mentions.length > 0 ? mentions : undefined,
    });
  };

  const tree = buildTree(comments || []);

  if (isLoading) {
    return (
      <div className="space-y-3" data-testid="comments-loading">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (isError) return <CrmDataState state="unavailable" message="Comments could not be loaded. This does not mean there are none." onRetry={() => void refetch()} />;

  return (
    <div className="space-y-3" data-testid="comments-section">
      <div className="flex items-center gap-2">
        <MessageSquare className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium" data-testid="text-comment-count">
          {plural((comments || []).length, "comment")}
        </span>
      </div>

      <div className="flex gap-2" data-testid="comment-form">
        <div className="flex-1">
          <MentionInput
            value={newContent}
            onChange={setNewContent}
            placeholder="Write a comment. Type @ to name a colleague."
            testId="input-new-comment"
            label="Add a comment"
          />
        </div>
        <Button
          size="icon"
          className="size-11 shrink-0"
          onClick={handleSubmit}
          disabled={createMutation.isPending || !newContent.trim()}
          aria-label="Add comment"
          data-testid="button-submit-comment"
        >
          <Send className="w-4 h-4" />
        </Button>
      </div>

      <div className="divide-y" data-testid="comments-list">
        {tree.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center" data-testid="text-no-comments">
            No comments yet.
          </p>
        )}
        {tree.map((comment) => (
          <CommentNode
            key={comment.id}
            comment={comment}
            entityType={entityType}
            entityId={entityId}
            depth={0}
          />
        ))}
      </div>
    </div>
  );
}
