import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/crm/ConfirmDialog";
import { formatBusinessDate, formatBusinessDateTime } from "@shared/crm-format";

/** The counts above a list of posts, in one line. A dash until the posts have been read. */
export function ContentCounts({ items }: { items: Array<{ label: string; value: number | null; testId: string }> }) {
  return <dl className="flex flex-wrap gap-x-8 gap-y-3 rounded-lg border bg-card px-4 py-3">
    {items.map(i => <div key={i.testId}><dt className="text-sm text-muted-foreground">{i.label}</dt><dd className="text-xl font-semibold tabular-nums" data-testid={i.testId}>{i.value ?? "—"}</dd></div>)}
  </dl>;
}

export type PostStatus = { status: string; scheduledAt?: string | null; publishedAt?: string | null };
/** When a post goes out or went out, Eastern time. A draft has neither. */
export function postWhen(post: PostStatus) {
  if (post.status === "published") return post.publishedAt ? `Published ${formatBusinessDate(post.publishedAt)}` : "Publish date not recorded";
  if (post.status === "scheduled") return post.scheduledAt ? `Scheduled for ${formatBusinessDateTime(post.scheduledAt)}` : "No publish time set";
  return null;
}

/** Back button for a post form: asks first when something typed has not been saved. */
export function BackToPosts({ dirty, onBack, testId, label }: { dirty: boolean; onBack: () => void; testId: string; label: string }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!dirty) return;
    const guard = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [dirty]);
  return <>
    <Button variant="ghost" onClick={() => dirty ? setAsking(true) : onBack()} className="min-h-11 -ml-3" data-testid={testId}>{label}</Button>
    <ConfirmDialog open={asking} title="Leave without saving?" description="Your changes to this post have not been saved." confirmLabel="Leave without saving" cancelLabel="Keep editing" destructive onConfirm={() => { setAsking(false); onBack(); }} onClose={() => setAsking(false)} testId="dialog-discard-post" />
  </>;
}
