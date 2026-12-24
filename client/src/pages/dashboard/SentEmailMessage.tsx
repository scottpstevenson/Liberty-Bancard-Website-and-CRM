import { DeliveryTrace } from "./DeliveryEvidence";
import { Link } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useMemo, useState } from "react";
import { CrmDataState } from "@/components/crm/CrmPresentation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useCrmQuery } from "@/hooks/use-crm-query";
import { apiRequest } from "@/lib/queryClient";

type SavedContent = { html: string; text: string | null };
type SmtpReceipt = { response: string; queueId: string | null };

function readOnlyEmailDocument(html: string) {
  const fragment = document.createElement("template");
  fragment.innerHTML = html;
  for (const element of fragment.content.querySelectorAll(
    "base, meta, script, link, iframe, frame, object, embed, form, area, svg, math, audio, video, template",
  )) {
    element.remove();
  }
  for (const anchor of fragment.content.querySelectorAll("a")) {
    anchor.removeAttribute("href");
    anchor.removeAttribute("ping");
  }
  // A sandbox alone permits network requests. This CSP blocks remote assets and tracking pixels.
  return `<!doctype html><html><head><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
    <style>body { margin: 0; padding: 16px; color: #111827; background: #fff; font: 14px/1.6 Arial, sans-serif; overflow-wrap: anywhere; } img { max-width: 100%; }</style>
    </head><body>${fragment.innerHTML}</body></html>`;
}

function MessageContent({ content }: { content: SavedContent }) {
  const [plain, setPlain] = useState(!content.html);
  const preview = useMemo(() => readOnlyEmailDocument(content.html), [content.html]);

  return (
    <div className="space-y-3">
      {content.html && content.text && (
        <div className="flex gap-2" role="group" aria-label="Message format">
          <Button size="sm" variant={plain ? "outline" : "secondary"} aria-pressed={!plain} onClick={() => setPlain(false)}>Formatted</Button>
          <Button size="sm" variant={plain ? "secondary" : "outline"} aria-pressed={plain} onClick={() => setPlain(true)}>Plain text</Button>
        </div>
      )}
      {plain ? (
        <pre className="max-h-[55dvh] overflow-auto whitespace-pre-wrap break-words border-l-2 pl-4 font-sans text-[15px] leading-relaxed">
          {content.text}
        </pre>
      ) : (
        <>
          <iframe
            sandbox=""
            referrerPolicy="no-referrer"
            srcDoc={preview}
            title="Sent email body"
            className="block h-[50dvh] min-h-48 w-full rounded-lg border bg-white"
          />
          <p className="text-xs text-muted-foreground">Links and remote images are disabled in this view.</p>
        </>
      )}
    </div>
  );
}

export function SentEmailMessage({ id, staffTest, subject, recipient, sender, sentAt, contactHref, onClose, restoreFocus }: {
  id: number;
  staffTest: boolean;
  subject: string;
  recipient: string | null;
  sender: string | null;
  sentAt: string | null;
  contactHref: string | null;
  onClose: () => void;
  restoreFocus: () => void;
}) {
  const {user}=useAuth();
  const path = `/api/inbox/sent-email/${id}/content`;
  const url = staffTest ? path + "?source=seed" : path;
  const query = useCrmQuery<{ content: SavedContent | null; smtpReceipt: SmtpReceipt | null }>({
    queryKey: [url],
    queryFn: async ({ signal }) => (await apiRequest("GET", url, undefined, undefined, signal)).json(),
    gcTime: 0,
    retry: false,
  });

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="overflow-y-auto max-md:!h-[100dvh] max-md:!max-h-[100dvh] max-md:!w-screen max-md:!max-w-none max-md:!rounded-none max-md:content-start md:max-h-[90dvh] md:w-[calc(100vw-2rem)] md:max-w-[min(46rem,calc(100vw-2rem))]" onCloseAutoFocus={event => {
        event.preventDefault();
        restoreFocus();
      }}>
        <DialogHeader className="pr-10 text-left">
          <DialogTitle className="break-words text-xl leading-snug">{subject}</DialogTitle>
          <DialogDescription className="sr-only">The email as it was sent</DialogDescription>
        </DialogHeader>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-b pb-3 text-sm [&>dd]:break-all [&>dt]:text-muted-foreground">
          {sender && <><dt>From</dt><dd>{sender}</dd></>}
          {recipient && <><dt>To</dt><dd>{recipient}</dd></>}
          {sentAt && <><dt>Sent</dt><dd>{sentAt}</dd></>}
          {contactHref && <><dt>Contact</dt><dd><Link className="font-medium text-primary underline underline-offset-4" href={contactHref}>Open contact</Link></dd></>}
        </dl>
        {query.isPending ? <CrmDataState state="loading" message="Loading the sent email…" />
          : query.isError ? <CrmDataState state="unavailable" message="The sent email could not be loaded." onRetry={() => void query.refetch()} />
          : query.data.content ? <MessageContent content={query.data.content} />
          : <CrmDataState state="empty" message="No message body was saved for this send." />}
        {query.data?.smtpReceipt && (
          <details className="border-t text-sm">
            <summary className="min-h-11 cursor-pointer py-3 font-medium">Delivery details</summary>
            <dl className="space-y-1">
              <dt className="text-muted-foreground">Tracking number</dt>
              <dd className="break-all font-mono text-xs">{query.data.smtpReceipt.queueId ?? "Not recorded"}</dd>
              <dt className="pt-2 text-muted-foreground">Answer from the mail server</dt>
              <dd className="whitespace-pre-wrap break-all font-mono text-xs">{query.data.smtpReceipt.response}</dd>
            </dl>
          {user?.role==="admin" && <DeliveryTrace url={url}/>}
          </details>
        )}
      </DialogContent>
    </Dialog>
  );
}
