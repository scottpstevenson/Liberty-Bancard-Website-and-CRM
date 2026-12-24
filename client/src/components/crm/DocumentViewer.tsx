import { useState } from "react";
import { Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

type Link = { url: string; viewable: string | null };
const SERVE = "/api/merchant-documents/serve/";

/** Shows a stored PDF or picture on the page. The server checks access again and decides which types may be shown. */
export function DocumentViewButton({ id, fileName, className }: { id: number; fileName: string; className?: string }) {
  const [open, setOpen] = useState(false), [link, setLink] = useState<Link | null>(null), [failed, setFailed] = useState(false);
  async function load() {
    setOpen(true); setLink(null); setFailed(false);
    try {
      const res = await fetch(`/api/merchant-documents/${id}/access-token`, { credentials: "include" });
      const body = res.ok ? await res.json() : null;
      if (typeof body?.url !== "string" || !body.url.startsWith(SERVE)) throw new Error("no link");
      setLink({ url: body.url, viewable: body.viewable ?? null });
    } catch { setFailed(true); }
  }
  const view = link ? `${link.url}?view=1` : "";
  return <>
    <Button variant="ghost" size="icon" className={cn("h-11 w-11 md:h-8 md:w-8", className)} onClick={() => void load()}
      aria-label={`View ${fileName}`} data-testid={`button-view-doc-${id}`}><Eye className="h-3.5 w-3.5" /></Button>
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent size="workspace" className="flex h-[90dvh] flex-col gap-0 overflow-hidden p-0" data-testid="dialog-document-viewer">
        <DialogHeader className="shrink-0 border-b p-4 pr-14 text-left">
          <DialogTitle className="break-words text-base">{fileName}</DialogTitle>
          <DialogDescription className="sr-only">Document preview</DialogDescription>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/40">
          {failed ? <div role="alert" className="space-y-3 p-6 text-center text-sm"><p>This document could not be opened.</p><Button variant="outline" onClick={() => void load()}>Try again</Button></div>
            : !link ? <p role="status" className="p-6 text-sm text-muted-foreground">Opening document…</p>
            : link.viewable === "application/pdf" ? <iframe src={`${view}#navpanes=0&view=FitH`} title={fileName} className="h-full w-full border-0 bg-white" />
            : link.viewable ? <img src={view} alt={fileName} className="max-h-full max-w-full object-contain" onError={() => setFailed(true)} />
            : <p className="p-6 text-center text-sm">This file type cannot be shown here. Download it to open it.</p>}
        </div>
        {link && !failed && <DialogFooter className="shrink-0 gap-2 border-t p-3">
          {link.viewable && <Button asChild variant="outline"><a href={view} target="_blank" rel="noopener noreferrer">Open in a new tab</a></Button>}
          <Button asChild><a href={link.url} download>Download</a></Button>
        </DialogFooter>}
      </DialogContent>
    </Dialog>
  </>;
}
